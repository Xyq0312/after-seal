/*
 * 生态过程主循环
 * 单位：mgC/L（生物）、mg/L（溶解态）、小时（速率）
 */
(function (root) {
  'use strict';
  const ECO = root.ECO || (root.ECO = {});
  const { CONST, SPECIES, PATHOGENS, SUSCEPT } = ECO.params;
  const ch = ECO.chem;

  const EPS = 1e-9;
  const q10temp = T => Math.pow(CONST.Q10, (T - CONST.REF_T) / 10);

  /* ---------------- 取食辅助：从一个食物库中抽取 ---------------- */
  function consume(s, key, amt) {
    if (!isFinite(amt) || amt <= 0) return 0;
    const P = s.pools;
    if (key === 'algae' || key === 'plants') {
      const sub = key === 'algae' ? 'algae' : 'plant';
      let total = 0;
      for (const id in s.flora) {
        const sp = SPECIES[id];
        if (sp && sp.sub === sub && sp.edible !== false) total += s.flora[id];
      }
      if (!isFinite(total) || total <= EPS) return 0;
      // 保留 2% 作为"避难所种群"，否则一次吃干净就永远灭绝
      const take = Math.min(amt, Math.max(0, total - 0.02));
      if (take <= 0) return 0;
      for (const id in s.flora) {
        const sp = SPECIES[id];
        if (sp && sp.sub === sub && sp.edible !== false) {
          s.flora[id] -= take * (s.flora[id] / total);
          if (s.flora[id] < 1e-4) delete s.flora[id];
        }
      }
      return take;
    }
    if (key === 'shrimp') return 0;
    const pool = key === 'feed' ? P.feed : key === 'zoo' ? P.zoo : P[key];
    if (pool == null || !isFinite(pool) || pool <= EPS) return 0;
    const take = Math.min(amt, pool);
    if (key === 'feed') P.feed -= take;
    else if (key === 'zoo') P.zoo -= take;
    else if (key === 'biofilm') P.biofilm -= take;
    else if (key === 'detritus') P.detritus -= take;
    return take;
  }

  function addDetritus(s, c) {
    if (c > 0) s.pools.detritus += c;
  }

  /* 无机碳：优先用溶解 CO2，不足时动用碳酸氢盐（KH），KH 因此被消耗 */
  function takeCarbon(s, amount) {
    if (amount <= 0) return;
    const fromCO2 = Math.min(Math.max(0, s.water.co2 - 0.05), amount);
    s.water.co2 -= fromCO2;
    const rest = amount - fromCO2;
    if (rest > 0 && s.env.kh > 0.4) {
      const khUse = Math.min(s.env.kh - 0.4, rest / 11.6);
      s.env.kh -= khUse;
    }
  }

  // 只记模型实际扣除的健康项，不从结算时的水质反推个体死因。
  function stress(a,key,loss) {
    if(!(loss>0)) return;
    a.loss ||= {};
    a.loss[key]=(a.loss[key]||0)+loss;
  }
  function obituary(s,a,water,predator) {
    const sp=SPECIES[a.sp];
    s.stats.deaths++;
    if(s.stats.firstDeathDay==null) s.stats.firstDeathDay=s.t/86400;
    s._lastDeath={sp:sp.name,day:s.t/86400};
    const deaths=s.autopsies ||= [];
    deaths.push({t:s.t,uid:a.uid,sp:a.sp,nickname:a.nickname,age:a.age,energy:a.energy,
      ...water,loss:{...a.loss},predator,aged:a.age>sp.lifespan && a.health>0});
    if(deaths.length>24) deaths.shift();
  }

  /* ---------------- 主步进 ---------------- */
  function step(s, dt) {
    dt = dt || CONST.DT;
    const h = dt / 3600;
    const V = s.env.volume;
    const D = s._diag;
    const A = s._audit;
    const snap = tag => { if (A) A.push([tag, ECO.state.totalNitrogen(s)]); };
    snap('start');

    s.startedAt ??= s.t;
    s.t += dt;

    /* ========== 1. 光 ========== */
    const hour = (s.t / 3600) % 24;
    const day = s.env.alwaysOn ? 1 : ch.dayLight(hour, s.env.photoperiod);
    const surface = CONST.AMBIENT + CONST.LIGHT_MAX * s.env.lamp * day;
    const kd = ch.kdOf(s);

    let shade = 0;
    for (const id in s.flora) {
      const sp = SPECIES[id];
      if (sp && sp.shade) shade += s.flora[id] * sp.shade;
    }
    const subSurface = surface / (1 + shade * 0.10);
    const meanL = (kd * CONST.DEPTH > 1e-3)
      ? (1 - Math.exp(-kd * CONST.DEPTH)) / (kd * CONST.DEPTH) : 1;
    const waterLight = subSurface * meanL;
    const plantLight = ch.lightAt(subSurface, kd, 0.12);

    /* ========== 2. 温度 ========== */
    // 有加热棒时恒温器会抵消灯的余热；没有加热棒，灯就会把水烤热
    let tgt = s.env.heater != null ? s.env.heater : s.env.roomTemp;
    if (s.env.heater == null) tgt += CONST.LAMP_HEAT * s.env.lamp * day * 0.55;
    s.water.temp += (tgt - s.water.temp) * (1 - Math.exp(-0.8 * h));

    /* ========== 3. 浊度 ========== */
    let algaeC = 0;
    for (const id in s.flora) {
      const sp = SPECIES[id];
      if (sp && sp.sub === 'algae') algaeC += s.flora[id];
    }
    s.water.turb = algaeC * 0.9 + s.pools.detritus * 0.3 +
      s.pools.feed * 0.6 + s.env.stir * 1.5;
    s.stats.maxAlgaeC = Math.max(s.stats.maxAlgaeC, algaeC);
    s.stats.maxTurb = Math.max(s.stats.maxTurb, s.water.turb);

    /* ========== 4. 光合作用（两遍：先算需求，再按可得养分缩放） ========== */
    const availN = Math.max(0, s.water.nh4 + s.water.no3);
    const availP = Math.max(0, s.water.po4);
    const grossList = [];
    let demandN = 0, demandP = 0;

    for (const id in s.flora) {
      const C0 = s.flora[id];
      if (C0 <= EPS) continue;
      const sp = SPECIES[id];
      if (!sp) continue;
      const I = sp.sub === 'float' ? surface : (sp.sub === 'plant' ? plantLight : waterLight);
      const fI = I / (I + sp.kI);
      const carbon = s.water.co2 + s.env.kh * 1.6;
      const fC = carbon / (carbon + sp.kC);
      const fN = availN / (availN + sp.kN);
      const fP = availP / (availP + sp.kP);
      const fT = ch.tempFactor(s.water.temp, sp.temp, sp.tempOpt);
      const gross = sp.mu * C0 * fI * fC * Math.min(fN, fP) * fT;
      if (s._probe !== undefined && id === 'ceratophyllum') {
        s._probe = { I, fI, fC, fN, fP, fT, gross, C0, kd, surface, kC: sp.kC, mu: sp.mu };
      }
      grossList.push({ id, sp, C0, gross });
      demandN += gross / CONST.C_N;
      demandP += gross / CONST.C_P;
    }

    const scale = Math.min(1,
      demandN > EPS ? (availN * 0.95) / demandN : 1,
      demandP > EPS ? (availP * 0.95) / demandP : 1);

    let photoO2 = 0, respO2 = 0, photoCO2 = 0, respCO2 = 0;
    let usedN = 0, usedP = 0, respN = 0, respP = 0;

    for (const g of grossList) {
      const sp = g.sp;
      const gross = g.gross * scale;
      const resp = sp.resp * g.C0 * q10temp(s.water.temp);
      const mort = sp.mort * g.C0 * (1 + g.C0 / 28) * h * q10temp(s.water.temp);
      let C1 = g.C0 + (gross - resp) * h - mort;
      if (C1 < 0) {
        // 生物量被吃穿：剩下的氮磷必须回到水里，不能凭空消失
        s.water.nh4 += (-C1) / CONST.C_N;
        s.water.po4 += (-C1) / CONST.C_P;
        C1 = 0;
      }
      s.flora[g.id] = C1;
      if (C1 < 1e-4) delete s.flora[g.id];

      photoO2 += gross * CONST.O2_PER_C * h;
      respO2 += resp * CONST.O2_PER_C * h;
      photoCO2 += gross * CONST.CO2_PER_C * h;
      respCO2 += resp * CONST.CO2_PER_C * h;
      usedN += gross / CONST.C_N * h;
      usedP += gross / CONST.C_P * h;
      respN += resp / CONST.C_N * h;
      respP += resp / CONST.C_P * h;

      if (mort > 0) addDetritus(s, mort);
      if (sp.nfix && gross > 0) s.water.nh4 += sp.nfix * gross * h;
    }

    s.water.o2 += photoO2 - respO2;
    if (D) { D.photo += photoO2; D.resp += respO2; }
    s.water.co2 += respCO2;
    takeCarbon(s, photoCO2);
    // 呼吸消耗的是碳骨架，对应的氮磷必须归还（组织周转），否则碳氮比会漂
    // 吸收的氮优先来自氨氮，不足部分才来自硝酸盐（不能全记在氨氮账上）
    const useNh4 = Math.min(s.water.nh4, usedN);
    s.water.nh4 += respN - useNh4;
    s.water.no3 = Math.max(0, s.water.no3 - (usedN - useNh4));
    s.water.po4 = Math.max(0, s.water.po4 + respP - usedP);
    snap('flora');

    /* ========== 5. 附着膜生长（清洁工的食物来源） ========== */
    {
      const surfI = surface / (surface + 90);
      const bfN = s.water.nh4 / (s.water.nh4 + 0.03);
      const bfP = s.water.po4 / (s.water.po4 + 0.004);
      const bfCap = 1 - s.pools.biofilm / 3;
      if (bfCap > 0) {
        const g = 0.045 * Math.max(0.15, s.pools.biofilm) * bfCap *
          surfI * bfN * bfP * q10temp(s.water.temp) * h;
        s.pools.biofilm += g;
        s.water.nh4 -= g / CONST.C_N;
        s.water.po4 -= g / CONST.C_P;
      }
    }

    /* ========== 5b. 浮游动物 ========== */
    if (s.pools.zoo > EPS) {
      const fA = algaeC / (algaeC + 0.35);
      const growth = 0.055 * s.pools.zoo * fA * q10temp(s.water.temp);
      const mort = 0.014 * s.pools.zoo;
      s.pools.zoo += (growth - mort) * h;
      s.water.o2 -= growth * 0.6 * CONST.O2_PER_C * h;
      s.water.co2 += growth * 0.6 * CONST.CO2_PER_C * h;
      s.water.nh4 += mort / CONST.C_N * 0.6 * h;
      addDetritus(s, mort * 0.4);
      const grazed = consume(s, 'algae', Math.min(algaeC, 0.055 * s.pools.zoo * fA * h));
      if (grazed > 0) {
        s.pools.zoo += grazed * 0.15;
        addDetritus(s, grazed * 0.25);
        s.water.nh4 += grazed * 0.60 / CONST.C_N;
        s.water.co2 += grazed * 0.60 * CONST.CO2_PER_C;
        s.water.o2 -= grazed * 0.60 * CONST.O2_PER_C;
      }
      if (s.pools.zoo < 1e-3) s.pools.zoo = 0;
    }

    s.water.o2 = Math.max(0, s.water.o2);
    s.water.co2 = Math.max(0.02, s.water.co2);
    s.water.nh4 = Math.max(0, s.water.nh4);
    s.water.po4 = Math.max(0, s.water.po4);
    snap('zoo');

    /* ========== 6. 动物个体 ========== */
    const nh3 = ch.nh3Fraction(s.water.ph, s.water.temp) * s.water.nh4;
    s.stats.maxNH3 = Math.max(s.stats.maxNH3, nh3);
    const o2 = s.water.o2;
    const temp = s.water.temp;
    const dead = [];

    for (const a of s.animals) {
      const sp = SPECIES[a.sp];
      if (!sp) continue;
      const q = q10temp(temp);
      const mass = a.carb / 90;

      /* 6.1 呼吸：碳离开身体，氧离开水体，氮按 C:N 排回水里 */
      const need = sp.o2 * mass * q * h;
      const maxTake = o2 * V * 0.35;
      const take = Math.min(need, maxTake);
      const cResp = Math.min(a.carb, take / CONST.O2_PER_C);
      s.water.o2 -= take / V;
      if (D) D.animal += take / V;
      s.water.co2 += (cResp / V) * CONST.CO2_PER_C;
      s.water.nh4 += (cResp / CONST.C_N) / V;
      a.carb = Math.max(0, a.carb - cResp);
      a.mass = a.carb / 90;
      const hypoxia = need > 0 ? 1 - take / need : 0;

      /* 6.2 摄食 */
      const demandC = sp.intake * mass * (h / 24) * 90;
      let got = 0;
      const keys = sp.diet;
      let weights = sp.dietW;
      if (!weights || weights.length !== keys.length) {
        weights = keys.map(() => 1 / keys.length);
      }
      for (let i = 0; i < keys.length; i++) {
        const k = keys[i];
        if (k === 'shrimp') continue;
        const w = Number.isFinite(weights[i]) ? weights[i] : 0;
        got += consume(s, k, demandC * w / V) * V;
      }
      if (!isFinite(got)) got = 0;
        const satiety = demandC > EPS ? got / demandC : 0;
        a.carb += got;
        a.mass = a.carb / 90;

      /* 6.3 能量 */
      a.energy += (satiety - 0.72) * 0.5 * h;
      a.energy = ch.clamp(a.energy, 0, 1.35);
      a.age += h / 24;

      /* 6.4 健康：急性应激（缺氧/氨/温度）与慢性饥饿分开 */
      let acute = 0, chronic = 0;
      const oxygen=o2<sp.o2Min?(sp.o2Min-o2)/sp.o2Min*1.1:0;
      const ammonia=nh3>sp.nh3Max?(nh3-sp.nh3Max)/sp.nh3Max*.9:0;
      const temperature=Math.max(0,sp.temp[0]-temp,temp-sp.temp[1])*.06;
      acute=oxygen+ammonia+temperature;
      acute += hypoxia * 0.8;
      if (a.energy < 0.2) chronic += (0.2 - a.energy) * 1.2 * (sp.starve || 1);
      stress(a,'oxygen',(oxygen+hypoxia*.8)*18*h);
      stress(a,'ammonia',ammonia*18*h);
      stress(a,'temperature',temperature*18*h);
      stress(a,'food',chronic*.35*h);
      a.health -= (acute * 18 + chronic * 0.35) * h;
      if (acute < 0.01 && chronic < 0.01 && a.energy > 0.55) a.health += 0.55 * h;
      a.health = ch.clamp(a.health, 0, 100);
      if(a.health===100 && a.loss) delete a.loss;

      /* 6.5 繁殖：母体碳拨给幼体 */
      const babyCarb = sp.mass * 0.35 * 90;
      if (sp.repro > 0 && a.energy > 0.85 && a.age > sp.mature && a.carb > babyCarb * 3 &&
        s.animals.length < 70 && ch.nextRandom(s) < sp.repro * (h / 24)) {
        a.carb -= babyCarb;
        a.mass = a.carb / 90;
        s.animals.push({
          uid: (s._uid = (s._uid || 1000) + 1),
          sp: a.sp, carb: babyCarb, mass: babyCarb / 90, energy: 0.6, health: 90,
          age: 0, infected: {}, x: a.x, y: a.y,
          vx: 0, vy: 0, phase: ch.nextRandom(s) * 6.28, sick: 0
        });
        s.stats.births++;
      }

      /* 6.6 死亡 */
      if (a.health <= 0 || a.age > sp.lifespan) dead.push(a);
    }

    for (const a of dead) {
      addDetritus(s, a.carb / V);
      s.animals.splice(s.animals.indexOf(a), 1);
      obituary(s,a,{o2,nh3,temp,ph:s.water.ph});
    }
    snap('animals');

    /* ========== 7. 捕食 ========== */
    const shrimpList = s.animals.filter(a => a.sp === 'shrimp');
    for (const a of s.animals) {
      if (a.sp !== 'dragonfly' && a.sp !== 'fish') continue;
      const p = (a.sp === 'dragonfly' ? 0.010 : 0.0025) * h;
      if (shrimpList.length && ch.nextRandom(s) < p) {
        const prey = shrimpList.splice(Math.floor(ch.nextRandom(s) * shrimpList.length), 1)[0];
        const idx = s.animals.indexOf(prey);
        if (idx >= 0) {
          obituary(s,prey,{o2,nh3,temp,ph:s.water.ph},a.sp);
          s.animals.splice(idx, 1);
          a.carb += prey.carb * 0.6;
          a.mass = a.carb / 90;
          a.energy = Math.min(1.3, a.energy + 0.35);
          addDetritus(s, prey.carb * 0.4 / V);
        }
      }
    }

    /* ========== 8. 病原 ========== */
    stepDisease(s, h);
    snap('disease');

    /* ========== 9. 分解与细菌 ========== */
    const afterAnimals=s.water.o2;
    const det = s.pools.detritus;
    if (det > EPS) {
      const fO2 = s.water.o2 / (s.water.o2 + 1.0);
      let rate = 0.016 * det * fO2 * q10temp(temp) * (1 + s.pools.het * 0.4);
      if (s.water.o2 < 1.0) rate *= 0.3;
      rate = Math.min(rate, det / (h * 2));
      const yH = 0.25;                       // 分解者同化产率
      const dC = rate * h;
      s.pools.detritus -= dC;
      s.pools.het += dC * yH;
      s.water.o2 -= dC * (1 - yH) * CONST.O2_PER_C * 1.05;
      if (D) D.decomp += dC * (1 - yH) * CONST.O2_PER_C * 1.05;
      s.water.co2 += dC * (1 - yH) * CONST.CO2_PER_C;
      s.water.nh4 += dC * (1 - yH) / CONST.C_N;
      s.water.po4 += dC * (1 - yH) / CONST.C_P;
      if (s.water.o2 < 0.6) {
        s.water.h2s += rate * 0.02 * h;
        s.water.o2 = Math.max(0, s.water.o2);
      }
      if (s.pools.het > 4) { addDetritus(s, s.pools.het - 4); s.pools.het = 4; }
    }

    /* 硝化：NH4 -> NO2 -> NO3 */
    const afterDecay=s.water.o2;
    const fO2n = s.water.o2 / (s.water.o2 + 1.5);
    const qn = q10temp(temp);
    const yN = 0.10;
    if (s.pools.aob > EPS && s.water.nh4 > EPS) {
      let r1 = 0.26 * s.pools.aob * (s.water.nh4 / (s.water.nh4 + 0.5)) * fO2n * qn;
      r1 = Math.min(r1, s.water.nh4 / (h * 1.5));
      const dN = r1 * h;
      s.water.nh4 -= dN;
      s.water.no2 += dN * (1 - yN);
      s.water.o2 -= dN * CONST.NITRIF_O2;
      if (D) D.nitrif += r1 * CONST.NITRIF_O2 * h;
      s.pools.aob += dN * yN * CONST.C_N;
      if (s.pools.aob > 6) { addDetritus(s, s.pools.aob - 6); s.pools.aob = 6; }
    }
    if (s.pools.nob > EPS && s.water.no2 > EPS) {
      let r2 = 0.22 * s.pools.nob * (s.water.no2 / (s.water.no2 + 0.4)) * fO2n * qn;
      r2 = Math.min(r2, s.water.no2 / (h * 1.5));
      const dN2 = r2 * h;
      s.water.no2 -= dN2;
      s.water.no3 += dN2 * (1 - yN);
      s.water.o2 -= dN2 * CONST.NITRIF_O2;
      if (D) D.nitrif += r2 * CONST.NITRIF_O2 * h;
      s.pools.nob += dN2 * yN * CONST.C_N;
      if (s.pools.nob > 6) { addDetritus(s, s.pools.nob - 6); s.pools.nob = 6; }
    }
    for (const key of ['het', 'aob', 'nob']) {
      const decay = s.pools[key] * 0.004 * h;
      s.pools[key] -= decay;
      addDetritus(s, decay);
    }
    snap('decomp');

    /* ========== 10. 气体交换 ========== */
    const beforeGas=s.water.o2;
    const kla = (1 - s.env.lid) * CONST.KLA_OPEN + s.env.lid * CONST.KLA_SEALED;
    const sat = ch.o2sat(s.water.temp, s.env.salinity);
    const gasDelta = (sat - s.water.o2) * kla * h;
    s.water.o2 += gasDelta;
    if (D) D.gas += gasDelta;

    /* 过饱和的氧会以气泡逸出（水体不会无限积累） */
    const superSat = sat * 1.45;
    if (s.water.o2 > superSat) {
      const vent = (s.water.o2 - superSat) * 0.8 * h;
      s.water.o2 -= vent;
      if (D) D.gas -= vent;
    }
    s.water.co2 += (CONST.CO2_SAT - s.water.co2) * kla * 0.7 * h;

    if (s.env.stir > 0) {
      s.water.o2 += (sat - s.water.o2) * s.env.stir * 0.5 * h;
      s.env.stir = Math.max(0, s.env.stir - 0.35 * h);
    }

    /* ========== 11. 钳位与 pH ========== */
    s.water.o2 = ch.clamp(s.water.o2, 0, 20);
    s.water.co2 = ch.clamp(s.water.co2, 0.02, 80);
    s.water.nh4 = Math.max(0, s.water.nh4);
    s.water.no2 = Math.max(0, s.water.no2);
    s.water.no3 = Math.max(0, s.water.no3);
    s.water.po4 = Math.max(0, s.water.po4);
    s.water.h2s = Math.max(0, s.water.h2s);
    s.water.ph = ch.phFromCO2(s.water.co2, s.env.kh, s.water.temp);
    snap('gas');

    /* 底砂缓慢补充碳酸盐硬度（珊瑚砂更强） */
    const baseKH = s.env.substrate === 2 ? 5.0 : (s.env.substrate === 1 ? 3.0 : 3.4);
    s.env.kh += (baseKH - s.env.kh) * 0.004 * h;
    s.env.kh = ch.clamp(s.env.kh, 0.3, 12);

    /* 饲料沉底 */
    if (s.pools.feed > EPS) {
      const sink = Math.min(s.pools.feed, 0.012 * s.pools.feed * h + 0.0004 * h);
      s.pools.feed -= sink;
      addDetritus(s, sink * 0.9);
    }

    /* 微囊藻毒素 */
    let toxin = 0;
    for (const id in s.flora) {
      if (SPECIES[id] && SPECIES[id].toxic) toxin += s.flora[id] * SPECIES[id].toxic;
    }
    if (toxin > 0.004) {
      for (const a of s.animals) if (SUSCEPT[a.sp] != null) {
        stress(a,'toxin',toxin*6*h);
        a.health -= toxin * 6 * h;
      }
    }

    /* ========== 12. 事件与统计 ========== */
    updateFlags(s, algaeC, nh3);
    checkAlarms(s, nh3);
    if(s.alarmHit?.t===s.t) {
      const events=s.incidents ||= [];
      events.push({t:s.t,id:s.alarmHit.id,value:s.alarmHit.value,limit:s.alarmHit.limit,
        o2:s.water.o2,ph:s.water.ph,lid:s.env.lid,light:s.env.lamp*day,
        photo:photoO2,resp:respO2,animal:o2-afterAnimals,decay:afterAnimals-afterDecay,nitrify:afterDecay-beforeGas});
      if(events.length>16) events.shift();
    }
    s.stats.minO2 = Math.min(s.stats.minO2, s.water.o2);
    sanitize(s);
  }

  /* 数值兜底：任何一步跑飞都不让界面读到 NaN */
  function sanitize(s) {
    const w = s.water;
    if (!isFinite(w.o2)) w.o2 = 6;
    if (!isFinite(w.co2)) w.co2 = 5;
    if (!isFinite(w.temp)) w.temp = 24;
    if (!isFinite(w.nh4)) w.nh4 = 0;
    if (!isFinite(w.no2)) w.no2 = 0;
    if (!isFinite(w.no3)) w.no3 = 0;
    if (!isFinite(w.po4)) w.po4 = 0;
    if (!isFinite(w.h2s)) w.h2s = 0;
    if (!isFinite(w.turb)) w.turb = 0;
    if (!isFinite(w.ph)) w.ph = 7.4;
    for (const k in s.pools) if (!isFinite(s.pools[k])) s.pools[k] = 0;
    for (const id in s.flora) {
      if (!isFinite(s.flora[id])) { delete s.flora[id]; continue; }
      if (s.flora[id] < 0) s.flora[id] = 0;
    }
    if(s.scape) for(let i=s.scape.length-1;i>=0;i--) {
      const id=s.scape[i].id;
      if(SPECIES[id]?.sub==='plant' && !s.flora[id]) s.scape.splice(i,1);
    }
    for (const a of s.animals) {
      if (!isFinite(a.carb) || a.carb < 0) a.carb = (SPECIES[a.sp] ? SPECIES[a.sp].mass : 0.3) * 90;
      if (!isFinite(a.health)) a.health = 50;
      if (!isFinite(a.energy)) a.energy = 0.5;
      if (!isFinite(a.mass)) a.mass = a.carb / 90;
    }
    const e = s.env;
    if (!isFinite(e.lamp)) e.lamp = 0.7;
    if (!isFinite(e.photoperiod)) e.photoperiod = 12;
    if (!isFinite(e.roomTemp)) e.roomTemp = 23;
    if (e.heater != null && !isFinite(e.heater)) e.heater = null;
    if (!isFinite(e.kh)) e.kh = 4;
    if (!isFinite(e.salinity)) e.salinity = 0;
    if (!isFinite(e.volume)) e.volume = 5;
    if (!isFinite(e.lid)) e.lid = 0;
    if (!isFinite(e.stir)) e.stir = 0;
  }

  function stepDisease(s, h) {
    for (const pid in PATHOGENS) {
      const d = s.disease[pid];
      const P = PATHOGENS[pid];
      if (!d) continue;

      let cond = 0.15;
      if (P.id === 'vibrio') {
        cond = 0.15 + (s.water.o2 < 4 ? 0.9 : 0) + (s.water.temp > 26 ? 0.5 : 0);
      } else if (P.id === 'ich') {
        const n = s.animals.filter(a => a.sp === 'fish').length;
        cond = 0.2 + n * 0.12;
      } else if (P.id === 'sapro') {
        cond = 0.1;
      }
      d.env = d.env * Math.exp(-0.02 * h) +
        P.envGrowth * cond * d.env * 0.02 * h +
        (d.active ? 0.00015 * h : 0);
      if (d.env < 1e-5) d.env = 0;
      if (d.env > 3) d.env = 3;

      if (d.env <= 0) continue;

      for (const a of s.animals) {
        if (P.target !== 'all' && a.sp !== P.target) continue;
        const sus = SUSCEPT[a.sp] || 0.2;
        if (a.infected[pid]) {
          stress(a,'illness',P.vir*100*h*.6);
          a.health -= P.vir * 100 * h * 0.6;
          if (ch.nextRandom(s) < P.recover * h) delete a.infected[pid];
        } else {
          const density = Math.min(1, s.animals.length / 25);
          if (ch.nextRandom(s) < P.beta * d.env * sus * h * (0.4 + density)) {
            a.infected[pid] = 1;
          }
        }
        a.sick = Object.keys(a.infected).length;
      }
    }
  }

  function updateFlags(s, algaeC, nh3) {
    const st = s.stats, f = s.flags, day = s.t / 86400;

    if (s.water.o2 < 3.0 && !f.anoxic) {
      f.anoxic = true;
      st.anoxicDay = day;
      s._event = { type: 'anoxic', day, text: '溶氧跌破 3 mg/L' };
    }
    if (s.water.o2 > 4.5) f.anoxic = false;

    if (algaeC > 7 && !f.bloom) {
      f.bloom = true;
      st.bloomDay = day;
      s._event = { type: 'bloom', day, text: '藻类暴发，水体转绿' };
    }
    if (algaeC < 2.5) f.bloom = false;

    if (nh3 > 0.05 && !s._nh3Warned) {
      s._nh3Warned = true;
      s._event = { type: 'ammonia', day, text: '游离氨超过 0.05 mg/L' };
    }
    if (nh3 < 0.02) s._nh3Warned = false;

    if (s.animals.length === 0 && !f.crashed && (st.deaths > 0 || st.births > 0 || s._hadAnimals)) {
      f.crashed = true;
      s._event = { type: 'collapse', day, text: '瓶中没有活体了' };
    }
    if (s.animals.length > 0) s._hadAnimals = true;

    if (s.pools.aob > 0.012) { f.cycling = false; f.cycled = true; f.newTank = false; }
    else if (s.pools.aob < 0.004 && s.animals.length > 0) { f.newTank = true; }
  }

  const METRIC = {
    o2: s => s.water.o2,
    ph: s => s.water.ph,
    nh3: s => ch.nh3Fraction(s.water.ph, s.water.temp) * s.water.nh4,
    nh4: s => s.water.nh4,
    temp: s => s.water.temp,
    turb: s => s.water.turb
  };

  function checkAlarms(s, nh3) {
    if (s.alarmHit) return;
    for (const a of s.alarms) {
      if (!a.on) continue;
      const v = a.metric === 'nh3' ? nh3 : (METRIC[a.metric] ? METRIC[a.metric](s) : null);
      if (v == null) continue;
      const hit = a.op === '<' ? v < a.value : v > a.value;
      // 迟滞：只在"越线那一刻"报警一次；指标回到安全区才重新上膛
      if (a.latched) {
        if (!hit) a.latched = false;
        continue;
      }
      if (hit) {
        a.latched = true;
        s.alarmHit = { id: a.id, label: a.label, value: v, limit: a.value, op: a.op, t: s.t };
        return;
      }
    }
  }

  ECO.sim = { step, consume, METRIC };
})(typeof window !== 'undefined' ? window : globalThis);
