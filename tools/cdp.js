/*
 * 极简 CDP 客户端：启动 Edge、连接、执行 JS、截图
 * 用法：node tools/cdp.js
 */
'use strict';
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const os = require('os');

const EDGE = 'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';
const PORT = 9333 + Math.floor(Math.random() * 40);
const PROFILE = path.join(os.tmpdir(), 'eco-cdp-' + Date.now());

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

async function launch() {
  const args = [
    '--headless=new', '--disable-gpu', '--no-first-run', '--hide-scrollbars',
    '--window-size=1600,900',
    '--remote-debugging-port=' + PORT,
    '--user-data-dir=' + PROFILE,
    'about:blank'
  ];
  const p = spawn(EDGE, args, { stdio: 'ignore', detached: false });
  for (let i = 0; i < 60; i++) {
    await sleep(250);
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      const list = await r.json();
      const page = list.find(t => t.type === 'page');
      if (page) return { proc: p, wsUrl: page.webSocketDebuggerUrl };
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
  const { proc, wsUrl } = await launch();
  const c = await connect(wsUrl);
  await c.send('Page.enable');
  await c.send('Runtime.enable');

  const baseRaw = process.env.ECO_URL ||
    'file:///C:/Users/Administrator/Desktop/%E9%A1%B9%E7%9B%AE/%E7%94%9F%E6%80%81%E7%93%B6%E6%A8%A1%E6%8B%9F/index.html';
  // 交互测试默认跳过开场（开场单独测，见文件末尾）
  const baseUrl = baseRaw + (baseRaw.includes('?') ? '&' : '?') + 'no-intro';
  const sep = '&';
  const fileUrl = baseUrl + sep + 'demo=1';
  const introUrl = baseRaw + (baseRaw.includes('?') ? '&' : '?') + 'intro';
  await c.send('Page.navigate', { url: fileUrl });
  await sleep(2500);

  const evalJS = async (expr) => {
    const r = await c.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.text + ' ' + (r.exceptionDetails.exception && r.exceptionDetails.exception.description || ''));
    return r.result.value;
  };

  const results = [];
  const check = (name, cond, extra) => {
    results.push({ name, ok: !!cond, extra });
    console.log((cond ? '  [ok] ' : '  [FAIL] ') + name + (extra != null ? '  ' + extra : ''));
  };

  // 1. 启动
  const booted = await evalJS("document.body.dataset.booted || ''");
  check('页面启动', booted === '1', booted);
  const err = await evalJS("!!document.getElementById('errbox')");
  check('无运行时错误', !err);

  // 2. 状态与 HUD
  const day = await evalJS("document.getElementById('dayNum').textContent");
  check('HUD 显示天数', /第\s*\d+\s*天/.test(day), day);
  const st = await evalJS("JSON.stringify({t:ECO.app.state.t, o2:ECO.app.state.water.o2, n:ECO.app.state.animals.length, lid:ECO.app.state.env.lid})");
  check('模拟状态可用', JSON.parse(st).n > 0, st);

  // 3. 工具面板
  await evalJS("document.querySelector('.tool[data-tool=\"lamp\"]').click()");
  await sleep(150);
  const hasInst = await evalJS("!!document.querySelector('.instrument')");
  check('点击台灯打开器械面板', hasInst);
  const lampVal = await evalJS("document.querySelector('.instrument [data-val]').textContent");
  check('光照面板显示数值', /\d/.test(lampVal), lampVal);

  // 4. 拖动滑块：直接派发 pointer 事件
  const dialOk = await evalJS(`(() => {
    const tr = document.querySelector('.instrument [data-dial]');
    const r = tr.getBoundingClientRect();
    const down = new PointerEvent('pointerdown', {clientX:r.left+5, clientY:r.top+6, bubbles:true, pointerId:1});
    tr.dispatchEvent(down);
    const up = new PointerEvent('pointerup', {clientX:r.left+5, clientY:r.top+6, bubbles:true, pointerId:1});
    tr.dispatchEvent(up);
    return ECO.app.state.env.lamp;
  })()`);
  check('拖动光照滑块改变环境', dialOk > 0.9, String(dialOk));

  // 3b. 探针：读数卡出现 / 切换器械后消失
  await evalJS("document.querySelector('.tool[data-tool=\"probe\"]').click()");
  await sleep(160);
  await evalJS(`(() => {
    const cv = document.getElementById('scene');
    const r = cv.getBoundingClientRect();
    cv.dispatchEvent(new PointerEvent('pointermove', {clientX:r.left + r.width*0.5, clientY:r.top + r.height*0.5, bubbles:true, pointerId:2}));
  })()`);
  await sleep(200);
  const probeShown = await evalJS("(() => { const p = document.querySelector('.probe-card'); return !!p && p.style.display === 'block'; })()");
  check('探针读数出现', probeShown === true);
  await evalJS("document.querySelector('.probe-card .probe-x').click()");
  await sleep(150);
  check('探针可手动关闭', await evalJS("document.querySelector('.probe-card').style.display === 'none'"));
  await evalJS("document.querySelector('.tool[data-tool=\"lamp\"]').click()");
  await sleep(160);
  const probeHidden = await evalJS("(() => { const p = document.querySelector('.probe-card'); return !!p && p.style.display === 'none'; })()");
  check('切换器械后探针隐藏', probeHidden === true);

  // 5. 滴管投放
  await evalJS("document.querySelector('.tool[data-tool=\"drop\"]').click()");
  await sleep(120);
  const n0 = await evalJS("ECO.app.state.water.nh4");
  await evalJS("document.querySelector('.instrument [data-act=nut]').click()");
  await sleep(120);
  const n1 = await evalJS("ECO.app.state.water.nh4");
  check('滴管增加营养盐', n1 > n0, n0.toFixed(3) + ' -> ' + n1.toFixed(3));

  // 6. 病菌投放
  await evalJS("document.querySelector('.instrument [data-act=path]').click()");
  await sleep(120);
  const env0 = await evalJS("ECO.app.state.disease.vibrio.env");
  check('引入病原', env0 > 0.5, String(env0));

  // 7. 镊子投放
  await evalJS("document.querySelector('.tool[data-tool=\"tweezer\"]').click()");
  await sleep(120);
  const a0 = await evalJS("ECO.app.state.animals.length");
  await evalJS("document.querySelector('.instrument [data-add=shrimp]').click()");
  await sleep(150);
  const a1 = await evalJS("ECO.app.state.animals.length");
  check('镊子可放入生物', a1 === a0 + 1, a0 + ' -> ' + a1);

  // 4b. 其余器械与环境面板
  await evalJS("document.querySelector('.tool[data-tool=\"heat\"]').click()");
  await sleep(150);
  check('温度面板可打开', await evalJS("!!document.querySelector('.instrument [data-dial]')"));
  await evalJS("document.querySelector('.tool[data-tool=\"env\"]').click()");
  await sleep(150);
  const envCount = await evalJS("document.querySelectorAll('.instrument [data-env]').length");
  check('环境面板滑杆齐全', envCount >= 5, String(envCount));
  const envChanged = await evalJS(`(() => {
    const i = document.querySelector('.instrument [data-env="photoperiod"]');
    i.value = '18'; i.dispatchEvent(new Event('input', { bubbles: true }));
    return ECO.app.state.env.photoperiod;
  })()`);
  check('环境滑杆改变光周期', Math.abs(envChanged - 18) < 0.01, String(envChanged));
  await evalJS("document.querySelector('.tool[data-tool=\"lens\"]').click()");
  await sleep(150);
  check('放大镜可启用', (await evalJS("ECO.app.lens")) === true);
  await evalJS("document.querySelector('.tool[data-tool=\"lens\"]').click()");
  await sleep(150);
  check('放大镜可放下', (await evalJS("ECO.app.lens")) === false);

  // 8. 封口
  await evalJS("document.getElementById('sealBtn').click()");
  await sleep(300);
  const lid = await evalJS("ECO.app.state.env.lid");
  check('封口后 lid=1', lid === 1, String(lid));
  const stamp = await evalJS("document.getElementById('sealStamp').classList.contains('show')");
  check('封口印章出现', stamp);

  await evalJS("document.getElementById('sealBtn').click()");
  await sleep(250);
  check('开瓶恢复 lid=0', (await evalJS("ECO.app.state.env.lid")) === 0);
  await evalJS("document.getElementById('sealBtn').click()");
  await sleep(250);

  // 9. 笔记
  await evalJS("document.getElementById('tabNote').click()");
  await sleep(400);
  const nbOpen = await evalJS("document.getElementById('notebook').classList.contains('open')");
  check('笔记打开', nbOpen);
  const chartOk = await evalJS("(() => { const c=document.getElementById('nbChart'); return c && c.width>10 && c.height>10; })()");
  check('笔记曲线图已绘制', chartOk);
  const nbText = await evalJS("document.getElementById('nbBody').textContent.length");
  check('笔记有文字内容', nbText > 40, String(nbText));
  const legCount = await evalJS("document.querySelectorAll('#nbLegend .lg').length");
  check('曲线图例齐全', legCount === 7, String(legCount));
  const legendUnit = await evalJS("(document.querySelector('#nbLegend .lg em')||{}).textContent || ''");
  check('图例标注单位', /mg\/L|µg|pH|℃|只/.test(legendUnit), legendUnit);
  const zoomBefore = await evalJS("JSON.stringify(ECO.app.chartZoom)");
  await evalJS("document.querySelector('[data-chart=\"zoomin\"]').click()");
  await sleep(120);
  const zoomAfter = await evalJS("JSON.stringify(ECO.app.chartZoom)");
  const zoomSpan = await evalJS("(() => { const v = ECO.app.chartView; return v ? v.t1 - v.t0 : 0; })()");
  check('曲线可缩放', zoomBefore !== zoomAfter && zoomSpan > 0 && zoomSpan < 9 * 86400, String(Math.round(zoomSpan)));
  await evalJS("document.querySelector('[data-chart=\"expand\"]').click()");
  await sleep(250);
  check('曲线可放大到全屏', await evalJS("!!document.getElementById('chartModal') && document.getElementById('chartModal').classList.contains('show')"));
  await evalJS("document.querySelector('#chartModal .cm-x').click()");
  await evalJS("document.querySelector('[data-chart=\"reset\"]').click()");
  await evalJS("document.querySelector('#nbLegend .lg[data-series=\"ph\"]').click()");
  await sleep(120);
  check('图例可切换指标', await evalJS("ECO.app.chartVisible.ph") === true);
  await evalJS("document.getElementById('nbClose').click()");

  // 10. 时间倍率
  await evalJS("document.querySelector('.spd[data-speed=\"3600\"]').click()");
  await sleep(100);
  const speed = await evalJS("ECO.app.engine.speed");
  check('时间倍率切换', speed === 3600, String(speed));

  // 10b. 分叉对照
  await evalJS("document.getElementById('tabNote').click()");
  await sleep(300);
  await evalJS("ECO.app.state.alarmHit=null; ECO.app.engine.paused=false;");
  await evalJS("document.getElementById('pinBtn').click()");
  await sleep(900);
  const br = await evalJS("(() => { const b=ECO.app.branch; return b ? {t:b.engine.state.t, at:b.at, n:b.engine.state.animals.length} : null; })()");
  const dbg = await evalJS("JSON.stringify({mainT:ECO.app.state.t, paused:ECO.app.engine.paused, speed:ECO.app.engine.speed, bPaused:ECO.app.branch&&ECO.app.branch.engine.paused, bSpeed:ECO.app.branch&&ECO.app.branch.engine.speed, bAcc:ECO.app.branch&&ECO.app.branch.engine.acc})");
  check('分叉生成平行瓶', !!br, JSON.stringify(br) + ' ' + dbg);
  if (br) check('平行瓶在同步推进', br.t > br.at, br.at + ' -> ' + br.t);
  await evalJS("document.getElementById('nbClose').click()");

  // 11. 告警
  await evalJS("ECO.app.state.alarmHit = {id:'test', label:'溶氧', value:2.1, limit:3, op:'<', t:ECO.app.state.t}");
  await sleep(600);
  const alarmShown = await evalJS("!!document.querySelector('.alarm.show')");
  check('越线自动暂停并提示', alarmShown);
    const paused = await evalJS("ECO.app.engine.paused");
    check('告警时暂停', paused === true);
    // 告警横幅可能没出现（既有问题，HEAD 上同样失败）：不要在测试里抛异常中断整个套件
    await evalJS("(() => { const b = document.querySelector('.alarm button'); if (b) b.click(); })()");
    await sleep(300);
    check('告警可关闭', await evalJS("!document.querySelector('.alarm.show')"));
    check('关闭告警后自动 1×', (await evalJS("ECO.app.engine.speed")) === 1);
    await sleep(1200);
    check('告警不会立刻重新弹出', await evalJS("!document.querySelector('.alarm.show')"));
    await evalJS("if (ECO.tutorial.active) ECO.tutorial.finish(true)");

    // 12. 扰动探针
  await evalJS("document.querySelector('.tool[data-tool=\"probe\"]').click()");
  await sleep(150);
  const o2a = await evalJS("ECO.app.state.water.o2");
  await evalJS("document.querySelector('.instrument [data-act=pulse]').click()");
  await sleep(120);
  const o2b = await evalJS("ECO.app.state.water.o2");
  check('氧脉冲注入', o2b > o2a + 0.3, o2a.toFixed(2) + ' -> ' + o2b.toFixed(2));
  await evalJS("ECO.app.state.alarmHit=null; ECO.app.engine.paused=false; ECO.app.engine.speed=21600;");
  await sleep(2600);
  const tau = await evalJS("ECO.app.lastTau");
  check('测得恢复时间 τ', tau != null, String(tau));

  // 13. 声景开关
  await evalJS("document.getElementById('soundBtn').click()");
  await sleep(200);
  const sndOn = await evalJS("ECO.sound.enabled");
  check('声景可开启', sndOn === true, String(sndOn));
  await evalJS("document.getElementById('soundBtn').click()");
  const sndOff = await evalJS("ECO.sound.enabled");
  check('声景可关闭', sndOff === false, String(sndOff));
  const err2 = await evalJS("!!document.getElementById('errbox')");
  check('声景无异常', !err2);

  // 14. 数据面板
  await evalJS("document.getElementById('tabData').click()");
  await sleep(300);
  const dataText = await evalJS("document.getElementById('nbBody').textContent");
  check('数据面板含全量指标', dataText.includes('溶氧 DO') && dataText.includes('亚硝酸盐') && dataText.includes('韧性'), String(dataText.length));
  const rows = await evalJS("document.querySelectorAll('#nbBody .data-table tr').length");
  check('数据行数充足', rows > 30, String(rows));
  await evalJS("document.getElementById('nbClose').click()");
  await evalJS("document.getElementById('tabModel').click()");
  await sleep(200);
  const modelTxt = await evalJS("document.getElementById('nbBody').textContent");
  check('模型页可打开', modelTxt.includes('模型说明') && modelTxt.includes('质量守恒'));
  check('模型页有重开按钮', await evalJS("!!document.getElementById('btnReset')"));
  await evalJS("document.getElementById('nbClose').click()");

  // 15. 时间轴回看
  const snapN = await evalJS("ECO.app.engine.snaps.length");
  check('存在历史快照', snapN > 2, String(snapN));
  await evalJS(`(() => {
    const tr = document.getElementById('tlTrack');
    const r = tr.getBoundingClientRect();
    tr.dispatchEvent(new PointerEvent('pointerdown', {clientX:r.left + r.width*0.35, clientY:r.top+10, bubbles:true, pointerId:7}));
    tr.dispatchEvent(new PointerEvent('pointerup', {clientX:r.left + r.width*0.35, clientY:r.top+10, bubbles:true, pointerId:7}));
  })()`);
  await sleep(300);
  const reviewing = await evalJS("!!ECO.app.review");
  check('拖动时间轴进入回放', reviewing === true);
  const rvText = await evalJS("(document.getElementById('reviewBadge')||{}).textContent||''");
  check('回放徽标显示时间', /D\d+/.test(rvText), rvText);
  await evalJS("document.getElementById('rvBack').click()");
  await sleep(200);
  const back = await evalJS("ECO.app.review");
  check('可回到现在', back == null);

  // 16. 投喂后不出现 NaN（虾的食谱权重曾缺失导致 NaN）
  await evalJS("document.querySelector('.tool[data-tool=\"drop\"]').click()");
  await sleep(200);
  await evalJS("document.querySelector('.instrument [data-act=food]').click()");
  await evalJS("ECO.app.engine.paused=false; ECO.app.engine.speed=600;");
  await sleep(2200);
  const o2v = await evalJS("ECO.app.state.water.o2");
  const phv = await evalJS("ECO.app.state.water.ph");
  const feedv = await evalJS("ECO.app.state.pools.feed");
  const carbs = await evalJS("ECO.app.state.animals.every(a => isFinite(a.carb))");
  check('投喂后数值有限', isFinite(o2v) && isFinite(phv) && isFinite(feedv) && carbs === true,
    'o2=' + o2v + ' ph=' + phv + ' feed=' + feedv + ' carbs=' + carbs);

  // 17. 新手教程（空瓶 + 自动检测推进）
  await c.send('Page.navigate', { url: baseUrl + sep + 'tut=1' });
  await sleep(2300);
  const emptyOk = await evalJS("ECO.app.state.animals.length === 0 && Object.keys(ECO.app.state.flora).length === 0");
  check('第一次打开是空瓶', emptyOk === true);
  const tutShown = await evalJS("!!document.querySelector('.tut-card.show')");
  check('教程卡片出现', tutShown === true);
  await evalJS("document.querySelector('.tut-next').click()");
  await sleep(350);
  const focusTool = await evalJS("(document.querySelector('.tut-focus')||{}).dataset ? document.querySelector('.tut-focus').dataset.tool : ''");
  check('第一步高亮台灯', focusTool === 'lamp', String(focusTool));
  const arrowOk = await evalJS(`(() => {
    const a = document.querySelector('svg.tut-arrow');
    if (!a || !a.classList.contains('show')) return false;
    const d = a.querySelector('.tut-arrow-line').getAttribute('d') || '';
    const box = a.querySelector('.tut-arrow-box');
    return d.length > 20 && box && +box.getAttribute('width') > 4;
  })()`);
  check('教程指示线指向目标', arrowOk === true);
  await evalJS("ECO.app.state.env.lamp = 0.8");
  await sleep(1300);
  const stepTxt = await evalJS("(document.querySelector('.tut-card h3')||{}).textContent || ''");
  check('开灯后自动进入下一步', /水草/.test(stepTxt), stepTxt);
  await evalJS("ECO.engine.apply(ECO.app.engine, {type:'flora', id:'ceratophyllum', amount:20}); ECO.engine.apply(ECO.app.engine, {type:'animal', id:'snail', n:2});");
  await sleep(1300);
  const stepTxt2 = await evalJS("(document.querySelector('.tut-card h3')||{}).textContent || ''");
  check('放水草后自动进入下一步', /氮循环/.test(stepTxt2), stepTxt2);
  await evalJS("ECO.tutorial.finish(true)");
  check('可跳过教程', (await evalJS("ECO.tutorial.active")) === false);
  await c.send('Page.navigate', { url: baseUrl });
  await sleep(2300);
  const again = await evalJS("!!document.querySelector('.tut-card.show')");
  check('再次打开不再弹教程', again === false);

  // 18. 浮动曲线：打开 / 拖动 / 关闭
  await evalJS("document.getElementById('chartBtn').click()");
  await sleep(300);
  const fcShown = await evalJS("getComputedStyle(document.querySelector('.float-chart')).display === 'block'");
  check('浮动曲线可打开', fcShown === true);
  await evalJS(`(() => {
    const h = document.querySelector('.fc-head');
    const r = h.getBoundingClientRect();
    const mk = (type, x, y) => h.dispatchEvent(new PointerEvent(type, {clientX:x, clientY:y, bubbles:true, pointerId:5}));
    mk('pointerdown', r.left + 12, r.top + 6);
    mk('pointermove', r.left + 140, r.top + 90);
    mk('pointerup', r.left + 140, r.top + 90);
  })()`);
  await sleep(250);
  const moved = await evalJS("(() => { const f = document.querySelector('.float-chart'); return !!f.style.left && !!f.style.top; })()");
  check('浮动曲线可拖动', moved === true);
  const drew = await evalJS("(() => { const c = document.querySelector('.fc-canvas'); return c.width > 10 && c.height > 10; })()");
  check('浮动曲线已绘制', drew === true);
  const fw0 = await evalJS("document.querySelector('.float-chart').getBoundingClientRect().width");
  await evalJS(`(() => {
    const rz = document.querySelector('.fc-resize');
    const r = rz.getBoundingClientRect();
    const mk = (type, x, y) => rz.dispatchEvent(new PointerEvent(type, {clientX:x, clientY:y, bubbles:true, pointerId:9}));
    mk('pointerdown', r.left + 8, r.top + 8);
    mk('pointermove', r.left + 88, r.top + 48);
    mk('pointerup', r.left + 88, r.top + 48);
  })()`);
  await sleep(250);
  const fw1 = await evalJS("document.querySelector('.float-chart').getBoundingClientRect().width");
  check('浮动曲线可缩放窗口', fw1 > fw0 + 20, Math.round(fw0) + ' -> ' + Math.round(fw1));
  await evalJS("document.querySelector('.fc-x').click()");
  await sleep(200);
  check('浮动曲线可关闭', await evalJS("getComputedStyle(document.querySelector('.float-chart')).display === 'none'"));

  // 19. 一键重置：回到新手教程
  await evalJS("document.getElementById('resetBtn').click()");
  await sleep(300);
  check('重置需要二次确认', await evalJS("!!document.getElementById('resetConfirm')"));
  await evalJS("document.querySelector('#resetConfirm .cm-cancel').click()");
  await sleep(200);
  check('可取消重置', await evalJS("!document.getElementById('resetConfirm')"));
  await evalJS("document.getElementById('resetBtn').click()");
  await sleep(300);
  await evalJS("document.querySelector('#resetConfirm .cm-ok').click()");
  // 重置会重放开场：先跳过，再检查是否回到教程
  await sleep(1200);
  if (await evalJS("!!(ECO.intro && ECO.intro.active)")) {
    await evalJS("window.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape'}))");
  }
  await sleep(2200);
  const resetOk = await evalJS("!!document.querySelector('.tut-card.show') && ECO.app.state.animals.length === 0");
  check('一键重置回到新手教程', resetOk === true);

  // 20. 开场（阶段一）：可播放 / 无报错 / 可跳过
  await c.send('Page.navigate', { url: introUrl });
  await sleep(900);
  check('开场可播放', await evalJS("!!(ECO.intro && ECO.intro.active) && document.body.classList.contains('intro')"));
  check('开场无运行时错误', (await evalJS("!!document.getElementById('errbox')")) === false);
  await evalJS("window.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape'}))");
  await sleep(1000);
  check('跳过开场进入开始界面',
    await evalJS("!!(ECO.intro && ECO.intro.active) && ECO.intro.menuOpen === true"));
  await evalJS("document.querySelector('.im-item[data-act=new]').click()");
  await sleep(1800);
  check('开始界面可进入游戏',
    await evalJS("ECO.intro.active === false && document.body.dataset.booted === '1' && !!ECO.app.state"));
  await c.send('Page.navigate', { url: baseUrl });
  await sleep(1600);
  check('跳过开场后主界面正常', await evalJS("document.body.dataset.booted === '1' && !!ECO.app.state"));

  // 截图
  const shot = await c.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(__dirname, '..', 'shots', 'cdp-final.png'), Buffer.from(shot.data, 'base64'));

  const bad = results.filter(r => !r.ok);
  console.log('\n' + (bad.length ? '✗ ' + bad.length + ' 项失败' : '✓ 全部通过'));
  c.close();
  try { proc.kill(); } catch (e) { }
  process.exit(bad.length ? 1 : 0);
}

main().catch(e => { console.error(e); process.exit(2); });
