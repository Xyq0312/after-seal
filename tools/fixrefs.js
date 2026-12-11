const fs=require('fs');
const p='src/ui/tutorial.js';
let s=fs.readFileSync(p,'utf8');
s=s.replace(/if \(STEPS\[idx\] && STEPS\[idx\]\.manual\) next\(\);/, 'if (steps[idx] && steps[idx].manual) next();');
s=s.replace(/const st = STEPS\[idx\];/g, 'const st = steps[idx];');
s=s.replace(/\(idx \+ 1\) \+ ' \/ ' \+ STEPS\.length/, "(idx + 1) + ' / ' + steps.length");
s=s.replace(/if \(idx >= STEPS\.length\) \{ finish\(false\); return; \}/, 'if (idx >= steps.length) { finish(false); return; }');
fs.writeFileSync(p,s,'utf8');
console.log('STEPS refs left:', (s.match(/STEPS\[/g)||[]).length, (s.match(/STEPS\.length/g)||[]).length);
