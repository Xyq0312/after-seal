'use strict';
const assert = require('node:assert/strict');
for (const name of ['params','chem','state','step','engine']) require('../src/core/'+name+'.js');
require('../src/ui/tides.js');
const T=ECO.tides;
assert.ok(T,'缺少三夜挑战');
const plan=[{id:'wood',x:-67},{id:'ceratophyllum',x:80},{id:'ceratophyllum',x:-100},{id:'ceratophyllum',x:0},{id:'shrimp',x:0},{id:'snail',x:88},{id:'fish',x:50}];
const run=T.create(plan);
assert.equal(run.engine.state.flora.ceratophyllum,24);
assert.equal(run.engine.state.animals.length,3);
assert.equal(run.engine.state.scape.length,4);
assert.equal(T.create([]).start(2),false);
assert.equal(run.start(2),true);
assert.equal(run.start(2),false);
assert.equal(run.energy,4);
run.tick(.1); assert.ok(run.engine.state.t>27000);
function advance(r) { for(let i=0;i<120 && r.phase==='running';i++)r.tick(.09); }
advance(run);
assert.equal(run.phase,'dawn');
assert.equal(run.engine.state.t,27000+86400);
assert.ok(run.start(3)); assert.equal(run.engine.state.env.lamp,.5);
advance(run); assert.equal(run.start(2),false); assert.ok(run.start(1)); advance(run);
assert.equal(run.phase,'won'); assert.equal(run.engine.state.t,27000+3*86400);
assert.equal(run.energy,0); assert.equal(run.days.length,3);
const risk=T.create([plan[1],...Array(8).fill(plan[6])]);
risk.start(1); advance(risk);assert.equal(risk.phase,'lost');
assert.ok(risk.reason); assert.ok(risk.engine.paused);
function playReef(costs) {
  const r=T.create(T.layout('reef'));
  for(const n of costs) { if(!r.start(n)) break; advance(r); }
  return r.phase;
}
assert.equal(playReef([2,2,2]),'won');
assert.equal(playReef([1,1,1]),'lost');
console.log('三夜挑战通过：造景、预算、逐日结算、三夜过关与失稳、险礁不同灯力结局');
