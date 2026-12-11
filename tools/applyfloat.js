const fs = require('fs');
const p = 'src/app.js';
let src = fs.readFileSync(p, 'utf8');
const startMark = '  let floatEl = null;';
const endMark = '  function ensureReviewBadge() {';
const i = src.indexOf(startMark);
const j = src.indexOf(endMark);
if (i < 0 || j < 0 || j < i) { console.error('anchors not found', i, j); process.exit(1); }
const block = fs.readFileSync('tools/float_block.js', 'utf8');
src = src.slice(0, i) + block + '\n' + src.slice(j);
fs.writeFileSync(p, src, 'utf8');
console.log('float block replaced; size', src.length);
