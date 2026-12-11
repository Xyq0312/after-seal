const fs = require('fs');
const p = 'src/core/step.js';
let src = fs.readFileSync(p, 'utf8');
src = src.replace(/\n\s*if \(s\._trace && !isFinite\(a\.carb\)\) \{\n\s*s\._trace = false;\n\s*console\.log\('TRACE 进入循环时 carb 已 NaN ' \+ a\.sp \+ ' carb=' \+ a\.carb \+ ' health=' \+ a\.health \+ ' energy=' \+ a\.energy\);\n\s*\}/, '');
src = src.replace(/\n\s*if \(s\._trace && !isFinite\(a\.carb\)\) \{\n\s*s\._trace = false;\n\s*console\.log\('TRACE 摄食后 NaN ' \+ JSON\.stringify\(\{[\s\S]*?\}\)\);\n\s*\}/, '');
fs.writeFileSync(p, src, 'utf8');
console.log('trace removed:', !/TRACE/.test(src));
