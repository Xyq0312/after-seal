/*
 * 打包：把 index.html + CSS + 全部脚本内联成一个可直接双击的 HTML
 * 用法：node build.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const root = __dirname;

let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

const cssPath = path.join(root, 'src', 'ui', 'style.css');
const css = fs.readFileSync(cssPath, 'utf8');
html = html.replace(
  '<link rel="stylesheet" href="src/ui/style.css">',
  '<style>\n' + css + '\n</style>'
);

let count = 0;
html = html.replace(/<script src="([^"]+)"><\/script>/g, (m, src) => {
  const p = path.join(root, src);
  if (!fs.existsSync(p)) throw new Error('missing ' + src);
  const js = fs.readFileSync(p, 'utf8');
  if (js.includes('</script')) throw new Error('script contains </script: ' + src);
  count++;
  return '<script>\n/* ==== ' + src + ' ==== */\n' + js + '\n</script>';
});

if (html.includes('src="src/') || html.includes('href="src/')) {
  throw new Error('还有未内联的本地资源');
}

fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
const out1 = path.join(root, 'dist', 'index.html');
const out2 = path.join(root, 'dist', '密封之后.html');
fs.writeFileSync(out1, html, 'utf8');
fs.writeFileSync(out2, html, 'utf8');

const kb = (Buffer.byteLength(html, 'utf8') / 1024).toFixed(1);
console.log('内联脚本 ' + count + ' 个，共 ' + kb + ' KB');
console.log('输出：dist/index.html');
console.log('输出：dist/密封之后.html（内容相同）');
