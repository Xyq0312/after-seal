'use strict';
const path = require('path');
const base = path.join(__dirname, '..', 'src', 'core');
['params', 'chem', 'state', 'step', 'engine'].forEach(f => require(path.join(base, f + '.js')));
const ECO = globalThis.ECO, S = ECO.state, E = ECO.engine, SP = ECO.params.SPECIES;

function initial() {
  const s = S.createState(20261211);
  s.env.lid = 0; s.env.lamp = 0.72; s.env.photoperiod = 12; s.env.heater = 24;
  S.addFlora(s, 'ceratophyllum', 26); S.addFlora(s, 'moss', 12);
  S.addFlora(s, 'chlorella', 0.9); S.addFlora(s, 'duckweed', 1.1);
  S.addAnimal(s, 'shrimp', 7); S.addAnimal(s, 'snail', 3); S.addAnimal(s, 'fish', 2);
  s.pools.aob = 0.03; s.pools.nob = 0.018;
  s.flags.newTank = false; s.flags.cycled = true;
  return s;
}

const keys = ['o2', 'co2', 'ph', 'nh4', 'no2', 'no3', 'po4', 'temp', 'h2s', 'turb'];
function bad(st) {
  for (const k of keys) if (!isFinite(st.water[k])) return 'water.' + k;
  for (const k of ['lamp', 'kh', 'salinity', 'volume', 'roomTemp', 'photoperiod', 'lid']) {
    if (!isFinite(st.env[k])) return 'env.' + k;
  }
  for (const id in st.flora) if (!isFinite(st.flora[id])) return 'flora.' + id;
  for (const k in st.pools) if (!isFinite(st.pools[k])) return 'pools.' + k;
  for (const a of st.animals) if (!isFinite(a.carb) || !isFinite(a.health) || !isFinite(a.energy)) return 'animal.' + a.sp;
  return null;
}

const actions = [
  s => E.apply(s, { type: 'env', key: 'lamp', value: Math.random() }),
  s => E.apply(s, { type: 'env', key: 'heater', value: 16 + Math.random() * 16 }),
  s => E.apply(s, { type: 'env', key: 'heater', value: null }),
  s => E.apply(s, { type: 'env', key: 'kh', value: Math.random() * 12 }),
  s => E.apply(s, { type: 'env', key: 'volume', value: 1 + Math.random() * 9 }),
  s => E.apply(s, { type: 'env', key: 'salinity', value: Math.random() * 35 }),
  s => E.apply(s, { type: 'env', key: 'roomTemp', value: 14 + Math.random() * 20 }),
  s => E.apply(s, { type: 'env', key: 'photoperiod', value: Math.random() * 24 }),
  s => E.apply(s, { type: 'env', key: 'lid', value: Math.random() < 0.5 ? 0 : 1 }),
  s => E.apply(s, { type: 'flora', id: 'chlorella', amount: Math.random() * 4 }),
  s => E.apply(s, { type: 'flora', id: 'duckweed', amount: Math.random() * 4 }),
  s => E.apply(s, { type: 'animal', id: 'shrimp', n: 1 }),
  s => E.apply(s, { type: 'animal', id: 'fish', n: 1 }),
  s => { const a = s.animals[0]; if (a) E.apply(s, { type: 'remove', uid: a.uid }); },
  s => E.apply(s, { type: 'feed', amount: Math.random() }),
  s => E.apply(s, { type: 'nutrient', n: Math.random() * 0.5, p: Math.random() * 0.05 }),
  s => E.apply(s, { type: 'pathogen', id: 'vibrio' }),
  s => E.apply(s, { type: 'med' }),
  s => E.apply(s, { type: 'pulse', amount: 0.5 }),
  s => E.apply(s, { type: 'waterChange', fraction: Math.random() * 0.8 }),
  s => E.apply(s, { type: 'scrape' }),
  s => E.apply(s, { type: 'cull', id: 'shrimp' })
];

let worst = null;
for (let run = 0; run < 40 && !worst; run++) {
  const s = initial();
  const e = E.create(s);
  let lastAction = 'none';
  for (let i = 0; i < 8 * 1440; i++) ECO.sim.step(s, 60);
  s._trace = true;
  for (let i = 0; i < 20 * 1440; i++) {
    if (i % 137 === 0) {
      const idx = (Math.random() * actions.length) | 0;
      const act = actions[idx];
      lastAction = String(act);
      try { act(e); } catch (err) { /* ignore */ }
    }
    ECO.sim.step(s, 60);
    const b = bad(s);
    if (b) {
      worst = {
        run, day: (i / 1440).toFixed(2), field: b, lastAction,
        water: JSON.parse(JSON.stringify(s.water)),
        env: JSON.parse(JSON.stringify(s.env)),
        flora: JSON.parse(JSON.stringify(s.flora)),
        pools: JSON.parse(JSON.stringify(s.pools)),
        animals: s.animals.map(a => ({ sp: a.sp, carb: a.carb, health: a.health, energy: a.energy }))
      };
      break;
    }
  }
}
if (worst) {
  console.log('复现 NaN：', worst.field, 'run', worst.run, 'day', worst.day, '\n最后动作:', worst.lastAction);
  console.log('water', worst.water);
  console.log('env', worst.env);
  console.log('flora', worst.flora);
  console.log('pools', worst.pools);
  console.log('animals', worst.animals);
} else {
  console.log('40 轮随机干预，未复现 NaN');
}
