const fs=require('fs');
const html=fs.readFileSync('dist/index.html','utf8');
const marker='/* ==== src/app.js ==== */';
const i=html.indexOf(marker);
if(i<0){console.error('marker not found');process.exit(1);}
const start=i+marker.length;
const end=html.indexOf('</script>',start);
let src=html.slice(start,end);
src=src.replace(/^\s*\n/,'');
fs.writeFileSync('src/app.js',src,'utf8');
console.log('restored bytes',Buffer.byteLength(src,'utf8'));
console.log('head:',src.slice(0,60).replace(/\n/g,' | '));
