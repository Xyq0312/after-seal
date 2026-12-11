'use strict';
const path = require('path');
const base = path.join(__dirname, '..', 'src', 'core');
['params', 'chem', 'state', 'step', 'engine'].forEach(f => require(path.join(base, f + '.js')));
const ECO = globalThis.ECO, S = ECO.state, ch = ECO.chem, C = ECO.params.CONST;

const s = S.createState(1);
s.env.lid = 1; s.env.lamp = 0.8; s.env.photoperiod = 12; s.env.heater = 24;
S.addFlora(s, 'chlorella', 1.2);
S.addFlora(s, 'ceratophyllum', 30);
S.addAnimal(s, 'snail', 2);

console.log('init flora', s.flora, 'o2', s.water.o2);
for (let step = 0; step < 12 * 60; step++) {
  ECO.sim.step(s, 60);
  if (step % 60 === 0) {
    const hour = (s.t / 3600) % 24;
    const day = ch.dayLight(hour, s.env.photoperiod);
    const kd = ch.kdOf(s);
    const surface = C.AMBIENT + C.LIGHT_MAX * s.env.lamp * day;
    const meanL = (kd * C.DEPTH > 1e-3) ? (1 - Math.exp(-kd * C.DEPTH)) / (kd * C.DEPTH) : 1;
    console.log(
      `h=${hour.toFixed(1).padStart(4)} day=${day.toFixed(2)} surf=${surface.toFixed(0)} kd=${kd.toFixed(2)}` +
      ` light=${(surface * meanL).toFixed(0)} o2=${s.water.o2.toFixed(2)} co2=${s.water.co2.toFixed(1)}` +
      ` ph=${s.water.ph.toFixed(2)} nh4=${s.water.nh4.toFixed(3)} po4=${s.water.po4.toFixed(3)}` +
      ` chl=${(s.flora.chlorella || 0).toFixed(2)} cer=${(s.flora.ceratophyllum || 0).toFixed(1)}` +
      ` det=${s.pools.detritus.toFixed(2)} n=${s.animals.length}`
    );
  }
}
