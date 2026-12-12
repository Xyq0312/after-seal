/*
 * 打包：把 index.html + CSS + 全部脚本内联成一个可直接双击的 HTML
 * 用法：node build.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const root = __dirname;

let html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');

let cssCount = 0;
html = html.replace(/<link rel="stylesheet" href="([^"]+)">/g, (m, href) => {
  const p = path.join(root, href);
  if (!fs.existsSync(p)) throw new Error('missing ' + href);
  const css = fs.readFileSync(p, 'utf8');
  if (css.includes('</style')) throw new Error('css contains </style: ' + href);
  cssCount++;
  return '<style>\n/* ==== ' + href + ' ==== */\n' + css + '\n</style>';
});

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

// 图片素材（intro 里用到的剪影等）：任何 src/assets/xxx.png 引用都内联成 data URI
let assetCount = 0;
html = html.replace(/src\/assets\/([A-Za-z0-9._-]+\.(png|webp))/g, (m, file, type) => {
  const p = path.join(root, 'src', 'assets', file);
  if (!fs.existsSync(p)) throw new Error('missing asset ' + file);
  assetCount++;
  return `data:image/${type};base64,` + fs.readFileSync(p).toString('base64');
});
if (html.includes('src/assets/')) throw new Error('还有未内联的图片素材');

fs.mkdirSync(path.join(root, 'dist'), { recursive: true });
const out1 = path.join(root, 'dist', 'index.html');
const out2 = path.join(root, 'dist', '密封之后.html');
fs.writeFileSync(out1, html, 'utf8');
fs.writeFileSync(out2, html, 'utf8');

const kb = (Buffer.byteLength(html, 'utf8') / 1024).toFixed(1);
console.log('内联样式 ' + cssCount + ' 个、脚本 ' + count + ' 个、图片 ' + assetCount + ' 张，共 ' + kb + ' KB');
console.log('输出：dist/index.html');
console.log('输出：dist/密封之后.html（内容相同）');
