/*
 * 引擎：时间推进、历史采样、干预、分支
 */
(function (root) {
  'use strict';
  const ECO = root.ECO || (root.ECO = {});
  const { CONST, SPECIES, PATHOGENS } = ECO.params;

  const SPEEDS = [0, 0.25, 1, 60, 600, 3600, 21600];
  const SAMPLE_EVERY = 600;      // 模拟秒
  const HIST_MAX = 9000;

  function create(state) {
    const e = {
      state,
      paused: true,
      speed: 60,
      acc: 0,
      hist: [],
      snaps: [],
      lastSnap: -1e9,
      lastSample: -1e9,
      logs: [],
      branchOf: null,
      branchLabel: null,
      lastEvent: null
    };
    sample(e, true);
    return e;
  }

  function sample(e, force) {
    const s = e.state;
    if (!force && s.t - e.lastSample < SAMPLE_EVERY) return;
    e.lastSample = s.t;
    let algae = 0;
    for (const id in s.flora) {
      const sp = SPECIES[id];
      if (sp && sp.sub === 'algae') algae += s.flora[id];
    }
    e.hist.push({
      t: s.t,
      o2: s.water.o2,
      co2: s.water.co2,
      ph: s.water.ph,
      nh4: s.water.nh4,
      no3: s.water.no3,
      nh3: ECO.chem.nh3Fraction(s.water.ph, s.water.temp) * s.water.nh4,
      turb: s.water.turb,
      temp: s.water.temp,
      algae,
      animals: s.animals.length
    });
    if (e.hist.length > HIST_MAX) e.hist.splice(0, e.hist.length - HIST_MAX);

    // 每 2 个模拟小时存一份完整快照，供时间轴回看
    if (s.t - e.lastSnap >= 7200) {
      e.lastSnap = s.t;
      try {
        e.snaps.push({ t: s.t, state: ECO.state.cloneState(s) });
        if (e.snaps.length > 420) e.snaps.shift();
      } catch (err) { /* 克隆失败不影响主循环 */ }
    }
  }

  function advance(e, simSeconds) {
    const s = e.state;
    let n = 0;
    const target = simSeconds;
    let done = 0;
    while (done + CONST.DT <= target + 1e-6 && n < 20000) {
      ECO.sim.step(s, CONST.DT);
      done += CONST.DT;
      n++;
      if (s._event) {
        e.logs.push({ t: s.t, ...s._event });
        if (e.logs.length > 400) e.logs.shift();
        e.lastEvent = s._event;
        s._event = null;
      }
      if (s.alarmHit) { e.paused = true; break; }
      sample(e);
    }
    return n;
  }

  function tick(e, realSeconds) {
    if (e.paused || e.speed <= 0) return 0;
    const s = e.state;
    e.acc += realSeconds * e.speed;
    let n = 0;
    while (e.acc >= CONST.DT && n < 900) {
      e.acc -= CONST.DT;
      ECO.sim.step(s, CONST.DT);
      n++;
      if (s._event) {
        e.logs.push({ t: s.t, ...s._event });
        if (e.logs.length > 400) e.logs.shift();
        e.lastEvent = s._event;
        s._event = null;
      }
      sample(e);
      if (s.alarmHit) { e.paused = true; e.acc = 0; break; }
    }
    return n;
  }

  function fastForward(e, days) {
    const wasPaused = e.paused;
    e.paused = true;
    advance(e, days * 86400);
    e.paused = wasPaused;
    sample(e, true);
  }

  function stepHours(e, hours) {
    const was = e.paused;
    e.paused = true;
    advance(e, hours * 3600);
    e.paused = was;
    sample(e, true);
  }

  /* ---------------- 干预 ---------------- */
  function apply(e, act) {
    const s = e.state;
    const S = ECO.state;
    s.stats.interventions++;
    let note = null;

    switch (act.type) {
      case 'env': {
        const v = act.value;
        switch (act.key) {
          case 'lamp': s.env.lamp = Math.max(0, Math.min(1, v)); break;
          case 'photoperiod': s.env.photoperiod = Math.max(0, Math.min(24, v)); break;
          case 'alwaysOn': s.env.alwaysOn = !!v; break;
          case 'roomTemp': s.env.roomTemp = Math.max(8, Math.min(38, v)); break;
          case 'heater': s.env.heater = v == null ? null : Math.max(10, Math.min(36, v)); break;
          case 'lid': s.env.lid = Math.max(0, Math.min(1, v)); break;
          case 'volume': s.env.volume = Math.max(1, Math.min(10, v)); break;
          case 'kh': s.env.kh = Math.max(0, Math.min(12, v)); break;
          case 'salinity': s.env.salinity = Math.max(0, Math.min(35, v)); break;
          case 'substrate': s.env.substrate = Math.max(0,Math.min(2,Math.round(v))); break;
          case 'stir': s.env.stir = 1; note = '搅动水体'; break;
        }
        break;
      }
      case 'flora': {
        S.addFlora(s, act.id, act.amount);
        note = '放入 ' + (SPECIES[act.id] ? SPECIES[act.id].name : act.id);
        break;
      }
      case 'prune': {
        const left=(s.flora[act.id]||0)-act.amount;
        if(left>1e-8) {
          s.flora[act.id]=left;
          const items=s.scape||[];
          const last=items.findLastIndex(p=>p.id===act.id&&p.auto);
          if(last>=0 && items.filter(p=>p.id===act.id).length>Math.ceil(left/(SPECIES[act.id].seedC/2))) items.splice(last,1);
        }
        else {
          delete s.flora[act.id];
          if(s.scape) s.scape=s.scape.filter(p=>p.id!==act.id);
        }
        note='移出 '+SPECIES[act.id].name;
        break;
      }
      case 'animal': {
        S.addAnimal(s, act.id, act.n || 1);
        note = '放入 ' + (SPECIES[act.id] ? SPECIES[act.id].name : act.id) + ' ×' + (act.n || 1);
        break;
      }
      case 'remove': {
        const a = S.removeAnimal(s, act.uid);
        if (a) note = '捞出 1 只 ' + SPECIES[a.sp].name;
        break;
      }
      case 'cull': {
        let n = 0;
        for (let i = s.animals.length - 1; i >= 0; i--) {
          if (s.animals[i].sp === act.id) { s.animals.splice(i, 1); n++; }
        }
        note = '清除 ' + n + ' 只 ' + SPECIES[act.id].name;
        break;
      }
      case 'feed': {
        s.pools.feed += act.amount || 0.5;
        note = '投入饲料';
        break;
      }
      case 'nutrient': {
        s.water.nh4 += act.n || 0;
        s.water.po4 += act.p || 0;
        note = '滴入营养液';
        break;
      }
      case 'pathogen': {
        const d = s.disease[act.id];
        if (d) { d.env = 0.75; d.active = true; }
        note = '引入病原：' + PATHOGENS[act.id].name;
        break;
      }
      case 'med': {
        for (const pid in s.disease) {
          s.disease[pid].env *= 0.35;
          if (s.disease[pid].env < 1e-3) s.disease[pid].env = 0;
        }
        s.pools.aob *= 0.45;
        s.pools.nob *= 0.45;
        s.pools.het *= 0.6;
        note = '投放药剂（硝化菌也一起被杀）';
        break;
      }
      case 'waterChange': {
        const f = Math.max(0.05, Math.min(0.9, act.fraction || 0.3));
        const sat = ECO.chem.o2sat(s.water.temp, s.env.salinity);
        s.water.o2 = s.water.o2 * (1 - f) + sat * f;
        s.water.nh4 *= (1 - f);
        s.water.no2 *= (1 - f);
        s.water.no3 *= (1 - f);
        s.water.po4 *= (1 - f);
        s.water.turb *= (1 - f);
        s.pools.detritus *= (1 - f * 0.5);
        note = '换水 ' + Math.round(f * 100) + '%';
        break;
      }
      case 'scrape': {
        const moved = s.pools.biofilm * 0.45;
        s.pools.biofilm -= moved;
        s.pools.detritus += moved * 0.7;
        note = '刮除缸壁藻膜';
        break;
      }
      case 'removeDetritus': {
        const moved = s.pools.detritus * 0.7;
        s.pools.detritus -= moved;
        note = '吸走底部沉积物';
        break;
      }
      case 'velocity':
        s.env.stir = Math.max(s.env.stir, act.value || 0.6);
        note = '搅动';
        break;
      case 'pulse': {
        const d = act.amount == null ? 0.5 : act.amount;
        s.water.o2 = Math.min(20, s.water.o2 + d);
        note = '向水中注入一个氧脉冲';
        break;
      }
      case 'alarm': {
        const a = s.alarms.find(x => x.id === act.id);
        if (a) { a.on = !!act.on; if (act.value != null) a.value = act.value; }
        break;
      }
      case 'clearAlarm':
        s.alarmHit = null;
        break;
      default:
        break;
    }

    if (note) e.logs.push({ t: s.t, type: 'act', day: s.t / 86400, text: note });
    sample(e, true);
    return note;
  }

  /* ---------------- 分支 ---------------- */
  function branch(e, label) {
    const ns = ECO.state.cloneState(e.state);
    const ne = create(ns);
    ne.hist = e.hist.slice();
    ne.snaps = e.snaps.slice();
    ne.logs = e.logs.slice();
    ne.branchOf = e.branchOf || 'main';
    ne.branchLabel = label || ('分支 ' + (e.branchOf ? e.branchOf : ''));
    ne.speed = e.speed;
    return ne;
  }

  function summary(s) {
    let algae = 0, plants = 0, float = 0;
    for (const id in s.flora) {
      const sp = SPECIES[id];
      if (!sp) continue;
      if (sp.sub === 'algae') algae += s.flora[id];
      else if (sp.sub === 'plant') plants += s.flora[id];
      else float += s.flora[id];
    }
    return {
      day: s.t / 86400,
      hour: (s.t / 3600) % 24,
      algae, plants, float,
      nh3: ECO.chem.nh3Fraction(s.water.ph, s.water.temp) * s.water.nh4,
      animals: s.animals.length,
      counts: s.animals.reduce((m, a) => (m[a.sp] = (m[a.sp] || 0) + 1, m), {})
    };
  }

  ECO.engine = {
    SPEEDS, create, tick, advance, fastForward, stepHours, apply,
    branch, summary, sample
  };
})(typeof window !== 'undefined' ? window : globalThis);
