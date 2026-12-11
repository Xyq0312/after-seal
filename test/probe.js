'use strict';
const path = require('path');
const base = path.join(__dirname, '..', 'src', 'core');
['params', 'chem', 'state', 'step', 'engine'].forEach(f => require(path.join(base, f + '.js')));
const ECO = globalThis.ECO, S = ECO.state;

const s = S.createState(6);
s.env.lid = 1; s.env.lamp = 0.9; s.env.photoperiod = 13; s.env.heater = 24;
S.addFlora(s, 'ceratophyllum', 18);
S.addFlora(s, 'moss', 8);
S.addFlora(s, 'chlorella', 0.4);
S.addAnimal(s, 'shrimp', 3);
S.addAnimal(s, 'snail', 2);
s.pools.aob = 0.03; s.pools.nob = 0.018; s.flags.newTank = false;
s._probe = {};

for (let day = 1; day <= 4; day++) {
  while (true) {
    ECO.sim.step(s, 60);
    const h = (s.t / 3600) % 24;
    if (h >= 12.95 && h <= 13.05) break;
    if (h > 13.05) break;
  }
  const p = s._probe;
  const out = {};
  for (const k in p) out[k] = typeof p[k] === 'number' ? +p[k].toFixed(4) : p[k];
  console.log('day', day, JSON.stringify(out));
}
