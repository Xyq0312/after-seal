/*
 * 开场截图工具：用无头 Edge 抓指定时间点的冻结帧，供视觉校准
 * 用法：node tools/intro-shot.js [帧1 帧2 ...]
 *   例：node tools/intro-shot.js 0.6 1.9 2.6 3.2
 * 输出：shots/stage1-<帧>.png；另外抓一张 ?no-intro 的主界面对照图
 */
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9400 + Math.floor(Math.random() * 40);
const PROFILE = path.join(os.tmpdir(), 'eco-intro-' + Date.now());
const ROOT = path.join(__dirname, '..');
const INDEX = encodeURI('file:///' + path.join(ROOT, process.env.ECO_INDEX || 'index.html').replace(/\\/g, '/'));
const SHOTS = path.join(ROOT, 'shots');

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function launch() {
  const args = [
    '--headless=new', '--disable-gpu', '--no-first-run', '--hide-scrollbars',
    '--window-size=1600,900', '--force-device-scale-factor=1',
    '--remote-debugging-port=' + PORT,
    '--user-data-dir=' + PROFILE,
    'about:blank'
  ];
  const proc = spawn(EDGE, args, { stdio: 'ignore', detached: false });
  for (let i = 0; i < 80; i++) {
    await sleep(250);
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      const list = await r.json();
      const page = list.find(t => t.type === 'page');
      if (page) return { proc, wsUrl: page.webSocketDebuggerUrl };
    } catch (e) { /* not up yet */ }
  }
  throw new Error('Edge did not start');
}

function connect(wsUrl) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl);
    let seq = 0;
    const pending = new Map();
    ws.addEventListener('open', () => resolve({
      send(method, params) {
        const id = ++seq;
        ws.send(JSON.stringify({ id, method, params: params || {} }));
        return new Promise((res, rej) => pending.set(id, { res, rej }));
      },
      close() { ws.close(); }
    }));
    ws.addEventListener('error', reject);
    ws.addEventListener('message', ev => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch (e) { return; }
      if (msg.id && pending.has(msg.id)) {
        const p = pending.get(msg.id);
        pending.delete(msg.id);
        if (msg.error) p.rej(new Error(msg.error.message));
        else p.res(msg.result);
      }
    });
  });
}

async function main() {
  const frames = process.argv.slice(2);
  if (!frames.length) frames.push('0.6', '1.9', '2.6', '3.2');
  fs.mkdirSync(SHOTS, { recursive: true });

  const { proc, wsUrl } = await launch();
  const c = await connect(wsUrl);
  await c.send('Page.enable');
  await c.send('Runtime.enable');
  // 锁定 1600×900 视口，保证截图可对比
  const VW = +(process.env.ECO_W || 1600), VH = +(process.env.ECO_H || 900);
  await c.send('Emulation.setDeviceMetricsOverride', {
    width: VW, height: VH, deviceScaleFactor: 1, mobile: false
  });

  const evalJS = async expr => {
    const r = await c.send('Runtime.evaluate', { expression: expr, returnByValue: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text);
    return r.result.value;
  };

  const grab = async (url, out) => {
    await c.send('Page.navigate', { url });
    await sleep(1300);
    const bad = await evalJS("!!document.getElementById('errbox')");
    const buf = await c.send('Page.captureScreenshot', { format: 'png' });
    fs.writeFileSync(path.join(SHOTS, out), Buffer.from(buf.data, 'base64'));
    console.log('  ' + out + (bad ? '  [页面报错]' : ''));
  };

  for (const f of frames) {
    await grab(INDEX + '?intro=' + f, 'stage1-' + f + '.png');
  }
  await grab(INDEX + '?no-intro', 'stage1-no-intro.png');

  c.close();
  try { proc.kill(); } catch (e) { /* ignore */ }
  console.log('完成：' + (frames.length + 1) + ' 张');
  process.exit(0);
}

main().catch(e => { console.error(e); process.exit(2); });
