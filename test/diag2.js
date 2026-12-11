'use strict';
const path = require('path');
const base = path.join(__dirname, '..', 'src', 'core');
['params', 'chem', 'state', 'step', 'engine'].forEach(f => require(path.join(base, f + '.js')));
const ECO = globalThis.ECO, S = ECO.state, C = ECO.params.CONST, SP = ECO.params.SPECIES;

function mk() {
  const s = S.createState(6);
  s.env.lid = 1; s.env.lamp = 0.9; s.env.photoperiod = 13; s.env.heater = 24;
  S.addFlora(s, 'ceratophyllum', 18);
  S.addFlora(s, 'moss', 8);
  S.addFlora(s, 'chlorella', 0.4);
  S.addAnimal(s, 'shrimp', 3);
  S.addAnimal(s, 'snail', 2);
  s.pools.aob = 0.03; s.pools.nob = 0.018;
  s.flags.newTank = false;
  return s;
}

const s = mk();
s._diag = { photo: 0, resp: 0, animal: 0, decomp: 0, nitrif: 0, gas: 0 };
for (let day = 1; day <= 4; day++) {
  const o2start = s.water.o2;
  const d = s._diag;
  d.photo = d.resp = d.animal = d.decomp = d.nitrif = d.gas = 0;
  let minO2 = 99, maxO2 = -1;
  for (let i = 0; i < 1440; i++) {
    ECO.sim.step(s, 60);
    minO2 = Math.min(minO2, s.water.o2);
    maxO2 = Math.max(maxO2, s.water.o2);
  }
  const net = s.water.o2 - o2start;
  console.log(`D${day} O2 ${o2start.toFixed(2)} -> ${s.water.o2.toFixed(2)} (min ${minO2.toFixed(2)} max ${maxO2.toFixed(2)})`);
  console.log(`   photo +${d.photo.toFixed(2)}  resp -${d.resp.toFixed(2)}  animal -${d.animal.toFixed(2)}  decomp -${d.decomp.toFixed(2)}  nitrif -${d.nitrif.toFixed(2)}  gas ${d.gas.toFixed(2)}  net ${net.toFixed(2)}`);
  let alg = 0, pl = 0;
  for (const id in s.flora) { const sp = SP[id]; if (!sp) continue; if (sp.sub === 'algae') alg += s.flora[id]; else pl += s.flora[id]; }
  console.log(`   plants ${pl.toFixed(1)} algae ${alg.toFixed(2)} pH ${s.water.ph.toFixed(2)} CO2 ${s.water.co2.toFixed(1)} PO4 ${s.water.po4.toFixed(3)} NH4 ${s.water.nh4.toFixed(2)} turb ${s.water.turb.toFixed(1)} animals ${s.animals.length}`);
}
