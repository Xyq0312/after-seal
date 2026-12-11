/*
 * 生态内核验证 —— 直接 node test/sim.test.js
 * 六种真实水族/生态学现象必须自发涌现
 */
'use strict';
const path = require('path');
const base = path.join(__dirname, '..', 'src', 'core');
require(path.join(base, 'params.js'));
require(path.join(base, 'chem.js'));
require(path.join(base, 'state.js'));
require(path.join(base, 'step.js'));
require(path.join(base, 'engine.js'));

const ECO = globalThis.ECO;
const { CONST, SPECIES } = ECO.params;
const S = ECO.state;

const pad = (v, n, d = 1) => String(v.toFixed(d)).padStart(n);
let failures = [];

function run(name, state, days, opts = {}) {
  const rows = [];
  let day = 0;
  const totalSteps = Math.round((days * 86400) / CONST.DT);
  let dayMinO2 = 99, dayMaxO2 = -1, dayMaxNH4 = 0, dayMaxAlgae = 0;
  const n0 = S.totalNitrogen(state);
  for (let i = 1; i <= totalSteps; i++) {
    ECO.sim.step(state, CONST.DT);
    dayMinO2 = Math.min(dayMinO2, state.water.o2);
    dayMaxO2 = Math.max(dayMaxO2, state.water.o2);
    dayMaxNH4 = Math.max(dayMaxNH4, state.water.nh4);
    let alg = 0;
    for (const id in state.flora) if (SPECIES[id] && SPECIES[id].sub === 'algae') alg += state.flora[id];
    dayMaxAlgae = Math.max(dayMaxAlgae, alg);
    if (i % Math.round(86400 / CONST.DT) === 0) {
      day++;
      rows.push({
        day,
        o2min: dayMinO2, o2max: dayMaxO2,
        ph: state.water.ph, nh4: state.water.nh4, no2: state.water.no2,
        no3: state.water.no3, po4: state.water.po4, algae: alg, turb: state.water.turb,
        h2s: state.water.h2s, animals: state.animals.length,
        temp: state.water.temp
      });
      dayMinO2 = 99; dayMaxO2 = -1; dayMaxNH4 = 0;
    }
  }
  const n1 = S.totalNitrogen(state);
  const drift = Math.abs(n1 - n0) / Math.max(1e-6, n0) * 100;

  console.log('\n=== ' + name + ' ===');
  console.log(' day  O2lo  O2hi    pH    NH4    NO2    NO3   PO4   algae  turb  H2S  n');
  for (const r of rows) {
    if (opts.every && r.day % opts.every !== 0) continue;
    console.log(
      pad(r.day, 4, 0), pad(r.o2min, 5), pad(r.o2max, 5), pad(r.ph, 6, 2),
      pad(r.nh4, 6, 2), pad(r.no2, 6, 2), pad(r.no3, 6, 2), pad(r.po4, 6, 3),
      pad(r.algae, 6, 2), pad(r.turb, 5, 1), pad(r.h2s, 5, 2), pad(r.animals, 3, 0)
    );
  }
  console.log(' N 收支：' + n0.toFixed(3) + ' -> ' + n1.toFixed(3) +
    '  (' + (n1 - n0 >= 0 ? '+' : '') + (n1 - n0).toFixed(3) + ', ' + drift.toFixed(2) + '%)  水温 ' +
    state.water.temp.toFixed(1) + '℃');
  return { rows, drift, state };
}

function assert(cond, msg) {
  if (!cond) { failures.push(msg); console.log('  [FAIL] ' + msg); }
  else console.log('  [ ok ] ' + msg);
}

/* ---------------- 场景 1：密封 + 藻 + 光，应有昼夜振荡 ---------------- */
{
  const s = S.createState(1);
  s.env.lid = 1;
  s.env.lamp = 0.8;
  s.env.photoperiod = 12;
  s.env.heater = 24;
  S.addFlora(s, 'chlorella', 1.2);
  S.addFlora(s, 'ceratophyllum', 18);
  S.addAnimal(s, 'snail', 2);
  const r = run('S1 密封瓶：藻 + 草 + 2 螺', s, 10, { every: 1 });
  const osc = r.rows.slice(2).every(x => x.o2max - x.o2min > 0.3);
  assert(osc, 'S1 溶氧存在昼夜振荡（振幅 > 0.3）');
  assert(r.rows[r.rows.length - 1].o2min > 1, 'S1 夜间未完全缺氧');
  assert(r.drift < 2, 'S1 氮收支漂移 < 2%');
}

/* ---------------- 场景 2：遮光 → 厌氧 ---------------- */
{
  const s = S.createState(2);
  s.env.lid = 1;
  s.env.lamp = 0;
  s.env.photoperiod = 0;
  s.env.heater = 24;
  S.addFlora(s, 'chlorella', 2);
  S.addAnimal(s, 'shrimp', 4);
  const r = run('S2 遮光瓶：藻 + 4 虾', s, 8, { every: 1 });
  const end = r.rows[r.rows.length - 1];
  assert(end.o2min < 0.8, 'S2 溶氧跌破 0.8');
  assert(end.h2s > 0.0005 || end.o2min < 0.1, 'S2 转入厌氧（出现 H2S 或彻底无氧）');
  assert(end.animals === 0 || end.o2min < 2, 'S2 虾因缺氧死亡或被压制');
}

/* ---------------- 场景 3：营养脉冲 → 藻华 → 浑浊 → 缺氧 ---------------- */
{
  const s = S.createState(3);
  s.env.lid = 1;
  s.env.lamp = 0.85;
  s.env.heater = 25;
  S.addFlora(s, 'chlorella', 2.0);
  S.addFlora(s, 'ceratophyllum', 16);
  S.addAnimal(s, 'shrimp', 2);
  s.pools.aob = 0.03; s.pools.nob = 0.02;
  s.water.nh4 = 0.5; s.water.no3 = 8; s.water.po4 = 0.5;
  const r = run('S3 富营养化：营养脉冲', s, 20, { every: 2 });
  const peak = Math.max(...r.rows.map(x => x.algae));
  assert(peak > 6, 'S3 藻类峰值 > 6 mgC/L（发生藻华）');
  assert(r.rows.some(x => x.turb > 6), 'S3 浊度显著上升');
  assert(r.rows.some(x => x.o2min < 3), 'S3 出现夜间/底层缺氧');
}

/* ---------------- 场景 4：新缸综合征 ---------------- */
{
  const s = S.createState(4);
  s.env.lid = 0;
  s.env.lamp = 0.7;
  s.env.heater = 26;
  S.addAnimal(s, 'fish', 3);
  S.addFlora(s, 'ceratophyllum', 12);
  s.pools.aob = 0.0008; s.pools.nob = 0.0004;
  const r = run('S4 新缸：无菌环境 + 3 鱼', s, 45, { every: 3 });
  const maxNH4 = Math.max(...r.rows.map(x => x.nh4));
  const maxNO2 = Math.max(...r.rows.map(x => x.no2));
  const maxNO3 = Math.max(...r.rows.map(x => x.no3));
  assert(maxNH4 > 0.5, 'S4 出现氨峰 > 0.5 mg/L');
  assert(maxNO2 > 0.2, 'S4 出现亚硝酸峰 > 0.2 mg/L');
  assert(maxNO3 > maxNO2, 'S4 硝酸盐最终高于亚硝酸盐（硝化建立）');
  assert(r.rows[r.rows.length - 1].animals < 3, 'S4 有鱼死亡');
}

/* ---------------- 场景 5：螺过量 → 藻尽 → 螺饿死 → 藻反弹 ---------------- */
{
  const s = S.createState(5);
  s.env.lid = 1;
  s.env.lamp = 0.7;
  s.env.heater = 24;
  S.addFlora(s, 'chlorella', 4.5);
  S.addAnimal(s, 'snail', 8);
  s.pools.aob = 0.02; s.pools.nob = 0.01;
  const r = run('S5 螺过量：8 螺 + 藻', s, 30, { every: 2 });
  const minAlgae = Math.min(...r.rows.map(x => x.algae));
  const endAlgae = r.rows[r.rows.length - 1].algae;
  assert(minAlgae < 0.5, 'S5 藻被吃到接近零');
  assert(endAlgae > minAlgae * 1.5, 'S5 藻类随后反弹（振荡）');
}

/* ---------------- 场景 6：密封 30 天，有鱼 / 无鱼 对照 ---------------- */
{
  // 6a：没有鱼，清洁工应该撑得住
  const a = S.createState(6);
  a.env.lid = 1; a.env.lamp = 0.9; a.env.photoperiod = 13; a.env.heater = 24;
  S.addFlora(a, 'ceratophyllum', 18);
  S.addFlora(a, 'moss', 8);
  S.addFlora(a, 'chlorella', 0.4);
  S.addAnimal(a, 'shrimp', 3);
  S.addAnimal(a, 'snail', 2);
  a.pools.aob = 0.03; a.pools.nob = 0.018;
  a.flags.newTank = false;
  const ra = run('S6a 密封 30 天：草 + 虾 + 螺（无鱼）', a, 30, { every: 5 });
  const endA = ra.rows[ra.rows.length - 1];
  assert(endA.animals >= 3, 'S6a 密封瓶里清洁工活下来了');
  assert(endA.o2min > 2, 'S6a 溶氧没有跌破 2');
  assert(ra.drift < 1, 'S6a 氮收支漂移 < 1%');

  // 6b：同样的瓶，多一条鱼
  const b = S.createState(6);
  b.env.lid = 1; b.env.lamp = 0.9; b.env.photoperiod = 13; b.env.heater = 24;
  S.addFlora(b, 'ceratophyllum', 18);
  S.addFlora(b, 'moss', 8);
  S.addFlora(b, 'chlorella', 0.4);
  S.addAnimal(b, 'shrimp', 3);
  S.addAnimal(b, 'snail', 2);
  S.addAnimal(b, 'fish', 1);
  b.pools.aob = 0.03; b.pools.nob = 0.018;
  b.flags.newTank = false;
  const rb = run('S6b 密封 30 天：同样的瓶 + 1 条鱼', b, 30, { every: 5 });
  const fishAlive = b.animals.filter(x => x.sp === 'fish').length;
  assert(fishAlive === 0, 'S6b 密封瓶里鱼没有活下来');
  assert(rb.drift < 1, 'S6b 氮收支漂移 < 1%');
}

console.log('\n' + (failures.length ? '✗ ' + failures.length + ' 项未通过' : '✓ 全部通过'));
process.exit(failures.length ? 1 : 0);
