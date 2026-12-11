const path=require('path'); const base=path.join(__dirname,'..','src','core');
['params','chem','state'].forEach(f=>require(path.join(base,f+'.js')));
const ECO=globalThis.ECO;
console.log('chem keys:', Object.keys(ECO.chem).slice(0,14));
console.log('phFromCO2(4.5,3)=', ECO.chem.phFromCO2(4.5,3));
const s=ECO.state.createState(1);
console.log('created ph', s.water.ph, 'kh', s.env.kh, 'co2', s.water.co2);
