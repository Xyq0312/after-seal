'use strict';
const path = require('path');
const base = path.join(__dirname, '..', 'src', 'core');
['params', 'chem', 'state', 'step', 'engine'].forEach(f => require(path.join(base, f + '.js')));
const ECO = globalThis.ECO, S = ECO.state, C = ECO.params.CONST;

function comp(st) {
  let anim = 0;
  for (const a of st.animals) anim += a.carb / st.env.volume;
  let flora = 0;
  for (const k in st.flora) flora += st.flora[k];
  return {
    water: st.water.nh4 + st.water.no2 + st.water.no3,
    det: st.pools.detritus / C.C_N,
    bio: st.pools.biofilm / C.C_N,
    zoo: st.pools.zoo / C.C_N,
    het: st.pools.het / C.C_N,
    bact: (st.pools.aob + st.pools.nob) / C.C_N,
    anim: anim / C.C_N,
    flora: flora / C.C_N,
    total: S.totalNitrogen(st)
  };
}

const s = S.createState(5);
s.env.lid = 1; s.env.lamp = 0.7; s.env.heater = 24;
S.addFlora(s, 'chlorella', 4.5);
S.addAnimal(s, 'snail', 3);
s.pools.aob = 0.02; s.pools.nob = 0.01;

let last = comp(s);
console.log('day  total   water   flora   anim    det     bio     births deaths');
console.log(`  0 ${last.total.toFixed(3)}  ${last.water.toFixed(3)}  ${last.flora.toFixed(3)}  ${last.anim.toFixed(3)}  ${last.det.toFixed(3)}  ${last.bio.toFixed(3)}`);
for (let day = 1; day <= 12; day++) {
  let minO2 = 99;
  for (let i = 0; i < 1440; i++) { ECO.sim.step(s, 60); minO2 = Math.min(minO2, s.water.o2); }
  const c = comp(s);
  const d = c.total - last.total;
  if (Math.abs(d) > 1e-5 || day % 3 === 0) {
    console.log(`${String(day).padStart(3)} ${c.total.toFixed(3)}  ${c.water.toFixed(3)}  ${c.flora.toFixed(3)}  ${c.anim.toFixed(3)}  ${c.det.toFixed(3)}  ${c.bio.toFixed(3)}   ${s.stats.births} ${s.stats.deaths}  d=${d.toFixed(5)}  n=${s.animals.length} o2min=${minO2.toFixed(2)}`);
  }
  last = c;
}
