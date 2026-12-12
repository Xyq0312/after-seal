/*
 * 状态构造 / 快照 / 质量核算
 */
(function (root) {
  'use strict';
  const ECO = root.ECO || (root.ECO = {});
  const { CONST, SPECIES } = ECO.params;

  let UID = 1;

  function makeAnimal(spId, rnd) {
    const sp = SPECIES[spId];
    const carb = sp.mass * (0.85 + rnd() * 0.3) * 90;
    return {
      uid: UID++,
      sp: spId,
      carb,                       // mgC / 只
      mass: carb / 90,            // 湿重 g / 只（派生）
      energy: 0.62 + rnd() * 0.2,
      health: sp.health,
      age: sp.mature * rnd(),
      infected: {},
      x: 0.25 + rnd() * 0.5,
      y: 0.2 + rnd() * 0.6,
      vx: (rnd() - 0.5) * 0.02,
      vy: (rnd() - 0.5) * 0.01,
      phase: rnd() * Math.PI * 2,
      sick: 0
    };
  }

  function createState(seed) {
    const s = {
      version: 4,
      t: 0,                       // 模拟秒
      rng: (seed || 20261211) >>> 0,
      env: {
        lamp: 0.55,               // 0..1
        photoperiod: 12,          // h
        alwaysOn: false,
        roomTemp: 23,             // ℃
        heater: null,             // 目标水温，null 表示关闭
        lid: 1,                   // 0 开盖 .. 1 密封
        volume: CONST.VOL_DEFAULT,
        kh: 4,
        salinity: 0,
        substrate: 0,             // 0 砂 1 泥 2 石
        stir: 0,
        nutrients: 0              // 未投加的储备（μL 概念，不参与）
      },
      water: {
        temp: 23.5,
        o2: 8.2,
        co2: 6.0,
        ph: 7.4,
        nh4: 0.02,
        no2: 0.0,
        no3: 5.0,
        po4: 0.30,
        h2s: 0,
        turb: 0
      },
      flora: {},                  // id -> mgC/L
      pools: {
        biofilm: 0.6,
        detritus: 0.20,
        zoo: 0,
        feed: 0,
        het: 0.15,
        aob: 0.006,
        nob: 0.004
      },
      animals: [],
      disease: {
        vibrio: { env: 0, active: false },
        ich: { env: 0, active: false },
        sapro: { env: 0, active: false }
      },
      stats: {
        deaths: 0, births: 0, firstDeathDay: null,
        minO2: 99, maxNH3: 0, maxAlgaeC: 0, maxTurb: 0,
        bloomDay: null, anoxicDay: null,
        interventions: 0
      },
      flags: {
        bloom: false, anoxic: false, crashed: false,
        newTank: true, cycling: false, cycled: false
      },
      alarms: [
        { id: 'o2', label: '溶氧', metric: 'o2', op: '<', value: 3.0, on: true, latched: false },
        { id: 'nh3', label: '游离氨', metric: 'nh3', op: '>', value: 0.05, on: true, latched: false },
        { id: 'ph', label: 'pH', metric: 'ph', op: '<', value: 6.4, on: true, latched: false }
      ],
      alarmHit: null
    };
    return s;
  }

  // 镊子不指定落点。优先留出中间的游动空间，不消耗仿真的随机数。
  const roots = {
    ceratophyllum: [-106,93,-61,55,-24,127],
    moss: [18,-48,68,-121,116,-8]
  };
  function anchor(s,id,x) {
    const sites=roots[id];
    if(!sites) return;
    const items=s.scape ||= [];
    if(x!=null) { items.push({id,x}); return; }
    const n=items.filter(p=>p.id===id).length;
    if(n>=sites.length || (items.length>=24 && n)) return;
    const distance=v=>Math.min(...items.map(p=>Math.abs(p.x-v)));
    const spot=sites.find(v=>distance(v)>=33) ?? sites.reduce((a,b)=>distance(a)>=distance(b)?a:b);
    items.push({id,x:spot,auto:true});
  }

  function restorePlants(s) {
    for(const id of Object.keys(roots)) {
      if(!(s.flora[id]>0) || s.scape?.some(p=>p.id===id)) continue;
      const n=Math.min(roots[id].length,Math.ceil(s.flora[id]/(SPECIES[id].seedC/2)));
      for(let i=0;i<n;i++) anchor(s,id);
    }
  }

  function addFlora(s, id, amount, x) {
    const sp = SPECIES[id];
    if (!sp) return;
    const add = amount == null ? sp.seedC : amount;
    s.flora[id] = (s.flora[id] || 0) + add;
    if(add>0) anchor(s,id,x);
  }

  function addAnimal(s, id, n) {
    const sp = SPECIES[id];
    if (!sp) return;
    for (let i = 0; i < (n == null ? 1 : n); i++) {
      // 重新打开本地瓶子后，模块计数从头开始，不能复用已有居民的编号。
      while (s.animals.some(a => a.uid === UID)) UID++;
      s.animals.push(makeAnimal(id, () => ECO.chem.nextRandom(s)));
      if (UID > 1000) s._uid = Math.max(s._uid || 1000, UID - 1);
    }
  }

  function removeAnimal(s, uid) {
    const i = s.animals.findIndex(a => a.uid === uid);
    if (i >= 0) return s.animals.splice(i, 1)[0];
    return null;
  }

  function countSpecies(s, spId) {
    let n = 0;
    for (const a of s.animals) if (a.sp === spId) n++;
    return n;
  }

  function totalCarbon(s) {
    // 只统计生物量与有机库（mgC/L）
    let c = s.pools.biofilm + s.pools.detritus + s.pools.zoo + s.pools.feed +
      s.pools.het + s.pools.aob + s.pools.nob;
    for (const k in s.flora) c += s.flora[k];
    for (const a of s.animals) c += (a.mass * 90) / s.env.volume;
    return c;
  }

  function totalNitrogen(s) {
    let n = s.water.nh4 + s.water.no2 + s.water.no3;
    n += (s.pools.biofilm + s.pools.detritus + s.pools.zoo + s.pools.feed +
      s.pools.het + s.pools.aob + s.pools.nob) / CONST.C_N;
    for (const k in s.flora) n += s.flora[k] / CONST.C_N;
    for (const a of s.animals) n += ((a.mass * 90) / s.env.volume) / CONST.C_N;
    return n;
  }

  function totalPhosphorus(s) {
    let p = s.water.po4;
    p += (s.pools.biofilm + s.pools.detritus + s.pools.zoo + s.pools.feed +
      s.pools.het + s.pools.aob + s.pools.nob) / CONST.C_P;
    for (const k in s.flora) p += s.flora[k] / CONST.C_P;
    for (const a of s.animals) p += ((a.mass * 90) / s.env.volume) / CONST.C_P;
    return p;
  }

  function cloneState(s) {
    if (typeof structuredClone === 'function') return structuredClone(s);
    return JSON.parse(JSON.stringify(s));
  }

  /* 常用初始瓶（用于测试与预设） */
  function preset(kind) {
    const s = createState();
    if (kind === 'green') {
      addFlora(s, 'chlorella', 1.4);
      addFlora(s, 'ceratophyllum', 18);
      addAnimal(s, 'shrimp', 6);
      addAnimal(s, 'snail', 2);
      s.pools.aob = 0.02; s.pools.nob = 0.012;
      s.flags.newTank = false; s.flags.cycled = true;
    } else if (kind === 'newtank') {
      addFlora(s, 'ceratophyllum', 16);
      addAnimal(s, 'fish', 2);
      s.pools.aob = 0.0008; s.pools.nob = 0.0004;
    } else if (kind === 'bloom') {
      addFlora(s, 'chlorella', 3);
      addAnimal(s, 'snail', 3);
      s.water.no3 = 14; s.water.po4 = 0.4;
      s.flags.newTank = false; s.flags.cycled = true;
    }
    return s;
  }

  ECO.state = {
    createState, addFlora, restorePlants, addAnimal, removeAnimal, countSpecies,
    totalCarbon, totalNitrogen, totalPhosphorus, cloneState, preset
  };
})(typeof window !== 'undefined' ? window : globalThis);
