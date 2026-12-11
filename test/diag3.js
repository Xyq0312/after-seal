'use strict';
const path = require('path');
const base = path.join(__dirname, '..', 'src', 'core');
['params', 'chem', 'state', 'step', 'engine'].forEach(f => require(path.join(base, f + '.js')));
const ECO = globalThis.ECO, S = ECO.state, C = ECO.params.CONST;

const s = S.createState(4);
s.env.lid = 0; s.env.lamp = 0.7; s.env.heater = 26;
S.addAnimal(s, 'fish', 3);
S.addFlora(s, 'ceratophyllum', 12);
s.pools.aob = 0.0008; s.pools.nob = 0.0004;

function comp(st) {
  let anim = 0;
  for (const a of st.animals) anim += (a.mass * 90) / st.env.volume;
  const pools = st.pools.biofilm + st.pools.detritus + st.pools.zoo + st.pools.feed + st.pools.het + st.pools.aob + st.pools.nob;
  let flora = 0;
  for (const k in st.flora) flora += st.flora[k];
  return {
    water: st.water.nh4 + st.water.no2 + st.water.no3,
    detN: st.pools.detritus / C.C_N, hetN: st.pools.het / C.C_N,
    bactN: (st.pools.aob + st.pools.nob) / C.C_N,
    animN: anim / C.C_N, floraN: flora / C.C_N,
    total: S.totalNitrogen(st)
  };
}

let last = comp(s);
console.log('day   total   water   detN    hetN   bactN   animN   floraN   n');
console.log(`  0  ${last.total.toFixed(3)}  ${last.water.toFixed(3)}  ${last.detN.toFixed(3)}  ${last.hetN.toFixed(3)}  ${last.bactN.toFixed(3)}  ${last.animN.toFixed(3)}  ${last.floraN.toFixed(3)}  ${s.animals.length}`);
for (let day = 1; day <= 45; day++) {
  for (let i = 0; i < 1440; i++) ECO.sim.step(s, 60);
  const c = comp(s);
  const d = c.total - last.total;
  if (Math.abs(d) > 0.0004 || day % 10 === 0) {
    console.log(
      `${String(day).padStart(3)}  ${c.total.toFixed(3)}  ${c.water.toFixed(3)}  ${c.detN.toFixed(3)}  ${c.hetN.toFixed(3)}  ${c.bactN.toFixed(3)}  ${c.animN.toFixed(3)}  ${c.floraN.toFixed(3)}  ${s.animals.length}   d=${d >= 0 ? '+' : ''}${d.toFixed(4)}`
    );
  }
  last = c;
}
