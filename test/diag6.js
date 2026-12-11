'use strict';
const path = require('path');
const base = path.join(__dirname, '..', 'src', 'core');
['params', 'chem', 'state', 'step', 'engine'].forEach(f => require(path.join(base, f + '.js')));
const ECO = globalThis.ECO, S = ECO.state;

const s = S.createState(5);
s.env.lid = 1; s.env.lamp = 0.7; s.env.heater = 24;
S.addFlora(s, 'chlorella', 4.5);
S.addAnimal(s, 'snail', 3);
s.pools.aob = 0.02; s.pools.nob = 0.01;

// 先跑半天让系统进入"有取食"的状态
for (let i = 0; i < 720; i++) ECO.sim.step(s, 60);

for (let k = 0; k < 6; k++) {
  s._audit = [];
  ECO.sim.step(s, 60);
  const A = s._audit;
  let prev = A[0][1];
  const rows = [];
  for (const [tag, v] of A) {
    const d = v - prev;
    if (Math.abs(d) > 1e-9) rows.push(`${tag}:${d >= 0 ? '+' : ''}${d.toFixed(7)}`);
    prev = v;
  }
  console.log(`step ${k}: total ${A[0][1].toFixed(5)} -> ${A[A.length - 1][1].toFixed(5)}   ` + (rows.join('  ') || 'no change'));
  s._audit = null;
}
