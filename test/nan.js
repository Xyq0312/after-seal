'use strict';
const path = require('path');
const base = path.join(__dirname, '..', 'src', 'core');
['params', 'chem', 'state', 'step', 'engine'].forEach(f => require(path.join(base, f + '.js')));
const ECO = globalThis.ECO, S = ECO.state, SP = ECO.params.SPECIES;

function initial() {
  const s = S.createState(20261211);
  s.env.lid = 0;
  s.env.lamp = 0.72;
  s.env.photoperiod = 12;
  s.env.heater = 24;
  S.addFlora(s, 'ceratophyllum', 26);
  S.addFlora(s, 'moss', 12);
  S.addFlora(s, 'chlorella', 0.9);
  S.addFlora(s, 'duckweed', 1.1);
  S.addAnimal(s, 'shrimp', 7);
  S.addAnimal(s, 'snail', 3);
  S.addAnimal(s, 'fish', 2);
  s.pools.aob = 0.03;
  s.pools.nob = 0.018;
  s.flags.newTank = false;
  s.flags.cycled = true;
  return s;
}

const s = initial();
let prev = JSON.parse(JSON.stringify(s.water));
let prevEnv = JSON.parse(JSON.stringify(s.env));

// 预跑 8 天（与 app 一致）
for (let i = 0; i < 8 * 1440; i++) ECO.sim.step(s, 60);
s.env.lid = 1;   // 封口

const keys = ['o2', 'co2', 'ph', 'nh4', 'no2', 'no3', 'po4', 'temp', 'h2s', 'turb'];
function bad(st) {
  for (const k of keys) if (!isFinite(st.water[k])) return k;
  if (!isFinite(st.env.lamp)) return 'lamp';
  if (!isFinite(st.env.kh)) return 'kh';
  if (!isFinite(st.env.temp || 0)) return 'env.temp';
  let algae = 0;
  for (const id in st.flora) if (!isFinite(st.flora[id])) return 'flora:' + id;
  for (const a of st.animals) {
    if (!isFinite(a.carb) || !isFinite(a.health) || !isFinite(a.energy)) return 'animal:' + a.sp;
  }
  return null;
}

for (let step = 0; step < 20 * 1440; step++) {
  ECO.sim.step(s, 60);
  const b = bad(s);
  if (b) {
    console.log('NaN 出现在第', (step / 1440).toFixed(3), '天（封口后），字段:', b);
    console.log('上一步 water:', prev);
    console.log('上一步 env:', prevEnv);
    console.log('当前 water:', s.water);
    console.log('当前 env:', s.env);
    console.log('flora:', s.flora);
    console.log('pools:', s.pools);
    console.log('animals:', s.animals.map(a => ({ sp: a.sp, carb: a.carb, h: a.health, e: a.energy })));
    process.exit(1);
  }
  prev = JSON.parse(JSON.stringify(s.water));
  prevEnv = JSON.parse(JSON.stringify(s.env));
}
console.log('20 天无 NaN；最终', s.water.o2.toFixed(2), s.water.ph.toFixed(2), 'kh', s.env.kh.toFixed(2));
