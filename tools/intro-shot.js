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
const INDEX = encodeURI('file:///' + path.join(ROOT, process.env.ECO_INDEX || (process.argv.some(a=>['--check','--free','--camera'].includes(a)) ? 'dist/index.html' : 'index.html')).replace(/\\/g, '/'));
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
    if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };

  if (frames[0] === '--camera') {
    const assert=require('node:assert/strict');
    try {
      await c.send('Page.navigate',{url:INDEX+'?intro=16'});
      await sleep(850);
      const obscured=selector=>evalJS(`Array.from(document.querySelectorAll('${selector}')).filter(el=>{
        const r=el.getBoundingClientRect();return !r.width||!el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
       }).map(el=>{const r=el.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);return [el.dataset.act||el.dataset.tool||el.id||el.textContent,r.x,r.y,r.width,hit?.id||hit?.className]})`);
      const sizes=[[1600,900,1],[1280,800,1.25],[2100,900,1],[390,844,2]];
      for(const [width,height] of sizes) {
        await c.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
        await sleep(160);
        assert.deepEqual(await obscured('.intro-menu button'),[],`菜单被遮挡 ${width}`);
      }
      await evalJS(`document.querySelector('[data-act=free]').click()`);
      await sleep(650);
      for(const [width,height] of sizes) {
        await c.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});
        await sleep(150);
        assert.deepEqual(await obscured('#tools>button,#pace,#toDawn,#waterHint,[data-view],[data-mode]'),[],`操作栏被遮挡 ${width}`);
      }
      await evalJS(`document.querySelector('[data-tool=scape]').click()`);
      const checks=[];
      for(const [width,height,dpr] of sizes) {
        await c.send('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:dpr,mobile:false});
        await sleep(350);
        const result=await evalJS(`(()=>{
          const R=ECO.render,ctx=R.ctx,s=ECO.app.state,cam=R.view.cam,cv=ctx.canvas;
          let matrix;const draw=ECO.life.draw;
          ECO.life.draw=(c,...args)=>{matrix=c.getTransform();draw(c,...args)};
          R.draw(s,.016); ECO.life.draw=draw;
          const drift=s.scape.map(({x},i)=>{
            const r=document.querySelectorAll('#roots button')[i].getBoundingClientRect();
            const y=R.layout.subY+11+4*Math.sin(x*.045)+6*Math.sin(x*.013+1);
            const p=new DOMPoint(R.layout.cx+x,y).matrixTransform(matrix);
            return Math.hypot(p.x/R.view.dpr-r.x-r.width/2,p.y/R.view.dpr-r.y-r.height/2);
          });
          let trails=0;
          for(const y of [210,725]) {
            ctx.resetTransform();ctx.fillStyle='#ff00ff';ctx.fillRect(0,0,cv.width,cv.height);
            R.setCamera({z:1.17,x:640,y}); R.draw(s,.016);
            for(const row of [2,cv.height-3]) {
              const p=ctx.getImageData(0,row,cv.width,1).data;
              for(let i=0;i<p.length;i+=4) if(p[i+3]!==255||(p[i]>235&&p[i+1]<15&&p[i+2]>230)) trails++;
            }
          }
          R.setCamera(cam);R.draw(s,.016);return {drift:Math.max(...drift),trails};
        })()`);
        console.log(width,height,dpr,result);checks.push(result);
      }
      assert.ok(checks.every(r=>r.drift<.6&&r.trails===0),'锚点偏移或镜头边缘留下上一帧');
      const pt=await evalJS(`(()=>{const r=document.querySelector('[data-root="0"]').getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
      await c.send('Input.dispatchMouseEvent',{type:'mousePressed',...pt,button:'left',clickCount:1});
      await c.send('Input.dispatchMouseEvent',{type:'mouseMoved',x:pt.x+90,y:pt.y,buttons:1});
      await c.send('Input.dispatchMouseEvent',{type:'mouseReleased',x:pt.x+90,y:pt.y,button:'left'});
      await evalJS(`document.querySelector('[data-edit=apply]').click()`);
      assert.ok(await evalJS('ECO.app.state.scape[0].x>0 && ECO.app.state.scape[0].initialX===-86'));
    } finally {c.close();proc.kill();}
    return;
  }
  if (frames[0] === '--free') {
    const assert=require('node:assert/strict');
    const click=sel=>evalJS(`document.querySelector('${sel}').click()`);
    try {
      await c.send('Page.navigate',{url:INDEX+'?intro=16'});
      await sleep(850);
      assert.equal(await evalJS(`document.querySelector('.im-item').dataset.act`),'free');
      assert.ok(await evalJS(`document.querySelector('.im-item.sel svg') && document.querySelector('.im-caption').textContent`),'菜单需要图标和当前玩法预览');
      await click('[data-act=free]'); await sleep(400);
      assert.ok(await evalJS(`!document.querySelector('#tides') && ECO.app.state.animals.length>0`));
      assert.ok(await evalJS(`document.querySelector('#tools #sealBtn') && document.querySelector('#pace')`),'封口与工具同托盘，倍率使用单一控件');
      await evalJS(`ECO.app.engine.paused=true;ECO.engine.stepHours(ECO.app.engine,3);window.before=JSON.stringify(ECO.app.state)`);
      await click('[data-tool=scape]');
      await click('[data-material=rock]');
      const place=()=>evalJS(`(()=>{const p=ECO.render.toScreen(799,488);document.querySelector('#scene').dispatchEvent(new PointerEvent('pointerdown',{clientX:p.x,clientY:p.y}));})()`);
      await place(); await click('[data-edit=cancel]');
      assert.ok(await evalJS(`JSON.stringify(ECO.app.state)===before && ECO.app.engine.paused`));
      await click('[data-tool=scape]');await click('[data-material=rock]');await place();await click('[data-edit=apply]');
      assert.equal(await evalJS(`ECO.app.state.scape.at(-1).x`),17);
      assert.ok(await evalJS(`ECO.app.state.t===JSON.parse(before).t && JSON.stringify(ECO.app.state.animals)===JSON.stringify(JSON.parse(before).animals) && ECO.app.engine.hist.length>5`));
      await click('[data-view=plus]');assert.ok(await evalJS('ECO.render.view.cam.z>1.3'));
      await click('[data-view=home]');
      await sleep(300);
      const pos=await evalJS('ECO.life.position(ECO.app.state.animals[0].uid)');
      for(const type of ['mousePressed','mouseReleased']) await c.send('Input.dispatchMouseEvent',{type,...pos,button:'left',clickCount:1});
      assert.ok(await evalJS(`!!document.querySelector('#resident:not([hidden])')`));
      await click('[data-watch=follow]'); await sleep(350);
      assert.ok(await evalJS(`ECO.render.view.cam.z>1.3 && !document.querySelector('#errbox')`));
      await evalJS(`document.querySelector('.fv-name input').value='小满'`);
      await click('[data-watch=name]');
      assert.ok(await evalJS(`!!document.querySelector('[data-view=save]')`),'自由观察需要保留当前瓶子');
      await click('[data-view=save]');
      await c.send('Page.reload');await sleep(950);
      await click('[data-act=resume]');await sleep(350);
      assert.ok(await evalJS(`ECO.app.engine.paused && ECO.app.state.animals.some(a=>a.nickname==='小满') && ECO.app.state.t===37800 && ECO.app.state.scape.at(-1).x===17`));
      await evalJS(`ECO.engine.apply(ECO.app.engine,{type:'animal',id:'snail',n:1})`);
      assert.ok(await evalJS(`new Set(ECO.app.state.animals.map(a=>a.uid)).size===ECO.app.state.animals.length`));
      assert.ok(await evalJS(`!!document.querySelector('[data-tool=feed]')`),'自由投喂工具');
      await click('[data-tool=feed]');
      await evalJS('window.feedBefore=ECO.app.state.pools.feed');
      await place();
      assert.ok(await evalJS('ECO.app.state.pools.feed>feedBefore'));
      await click('#sealBtn');
      await evalJS('window.feedBefore=ECO.app.state.pools.feed');
      await place();
      assert.ok(await evalJS('ECO.app.state.pools.feed===feedBefore && !document.querySelector("#errbox")'));
      assert.equal(await evalJS(`document.querySelectorAll('[data-mode]').length`),3,'三种视角');
      await click('[data-mode=watch]');
      assert.ok(await evalJS(`document.body.classList.contains('quiet') && !ECO.app.tool`));
      await click('[data-tour]'); await sleep(350);
      assert.ok(await evalJS(`ECO.render.view.cam.z>1.4`));
      await click('[data-mode=study]');
      assert.ok(await evalJS(`document.querySelector('#notebook.open #nbChart') && !document.body.classList.contains('quiet')`));
      await click('[data-page=data]');
      await evalJS(`(()=>{const el=document.getElementById('tlTrack'),r=el.getBoundingClientRect();el.dispatchEvent(new PointerEvent('pointerdown',{clientX:r.left+2,bubbles:true}));el.dispatchEvent(new PointerEvent('pointerup',{bubbles:true}));})()`);
      await sleep(700);
      assert.ok(await evalJS(`ECO.app.review && document.querySelector('#nbBody').textContent.includes('回看') && document.querySelector('#nbBody').textContent.includes(ECO.app.review.water.o2.toFixed(2)+' mg/L') && !document.querySelector('#nbBody').textContent.includes('已封口')`));
      await click('[data-page=note]');
      assert.ok(await evalJS(`!ECO.app.chartView || ECO.app.chartView.t1<=ECO.app.review.t`));
      await click('#rvBack'); await click('[data-page=journal]');
      assert.ok(await evalJS(`document.querySelector('#nbBody').textContent.includes('投食') && !document.querySelector('#errbox')`));
      await click('[data-mode=care]');
      assert.ok(await evalJS(`!document.querySelector('#notebook.open') && !ECO.app.review && ECO.app.engine.paused`));
      assert.ok(await evalJS(`!!document.querySelector('#toDawn')`),'照料模式应支持快进到下个清晨');
      await click('#toDawn');
      const limit=Date.now()+13000;
      while(await evalJS('!ECO.app.engine.paused')&&Date.now()<limit) await sleep(250);
      assert.ok(await evalJS(`ECO.app.engine.paused && ECO.app.state.t===108000 && !document.querySelector('#errbox')`));
      await click('[data-mode=study]');await click('[data-page=journal]');
      assert.ok(await evalJS(`document.querySelector('#nbBody').textContent.includes('晨间记录')`));
      await sleep(550);
      console.log('交互区校验', await evalJS(`Array.from(document.querySelectorAll('[data-mode],[data-page],#nbClose,#toDawn')).filter(el=>{const r=el.getBoundingClientRect();return !el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))}).map(el=>el.textContent)`));
      console.log('自由模式 OK',VW,VH);
    } finally { c.close();proc.kill(); }
    return;
  }
  if (frames[0] === '--check') {
    const assert = require('node:assert/strict');
    try {
      for (const t of [1, 3.9, 5, 7.4, 9, 10, 16]) {
        await c.send('Page.navigate', { url: INDEX + '?intro=' + t });
        await sleep(900);
        const light = await evalJS(`(() => {
          const a=document.createElement('canvas'); a.width=80; a.height=45;
          const g=a.getContext('2d'); g.drawImage(document.querySelector('#scene'),0,0,80,45);
          const p=g.getImageData(0,0,80,45).data;
          return p.reduce((n,v,i)=>n+(i%4===3?0:v),0)/10800;
        })()`);
        console.log(t, light);
        assert.ok(light > 22, '开场暗部失去层次：' + t);
        assert.equal(await evalJS('ECO.intro.menuOpen'), t>=10, '菜单应在第 10 秒可用');
      }
      await c.send('Page.navigate',{url:INDEX+'?intro'});
      await sleep(800);
      await evalJS(`window.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter'}))`);
      await sleep(600);
      assert.ok(await evalJS('ECO.intro.menuOpen && document.querySelectorAll(".im-item").length===4'));
      await evalJS(`document.querySelector('[data-act=replay]').click()`);
      await sleep(300);
      assert.ok(await evalJS('!ECO.intro.menuOpen && ECO.intro.t>0 && ECO.intro.t<1'));
      await evalJS(`window.dispatchEvent(new PointerEvent('pointerdown'))`);
      assert.ok(await evalJS('ECO.intro.menuOpen'));
      await evalJS(`document.querySelector('[data-act=demo]').click()`);
      await sleep(400);
      assert.ok(await evalJS('!ECO.intro.active && ECO.app.state.t >= 8*86400'));
      await c.send('Page.navigate',{url:INDEX+'?intro'});
      await sleep(850);
      await evalJS(`window.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter'}));document.querySelector('[data-act=new]').click()`);
      await sleep(400);
      assert.ok(await evalJS(`!!document.querySelector('#tides [data-plan=grove]')`),'开始游戏应进入布景台');
      await evalJS(`document.querySelector('[data-plan=grove]').click()`);
      assert.equal(await evalJS('ECO.app.state.animals.length'),4);
      await evalJS(`document.querySelector('[data-piece=rock]').click();
        const pt=ECO.render.toScreen(795,520);
        document.querySelector('#scene').dispatchEvent(new PointerEvent('pointerdown',{clientX:pt.x,clientY:pt.y}));`);
      assert.equal(await evalJS('ECO.app.state.scape.at(-1).x'),13);
      await evalJS(`document.querySelector('[data-do=undo]').click();document.querySelector('[data-do=start]').click()`);
      assert.ok(await evalJS('ECO.app.state.env.lid===1 && !ECO.app.engine.paused'));
      await evalJS(`document.querySelector('[data-do=pause]').click()`);
      assert.ok(await evalJS('ECO.app.engine.paused'));
      await evalJS(`document.querySelector('[data-do=pause]').click()`);
      for (const outcome of ['dawn','dawn','won']) {
        const until=Date.now()+18000;
        while (Date.now()<until && await evalJS(`document.querySelector('#tides').dataset.phase==='running' && !document.getElementById('errbox')`)) await sleep(300);
        assert.equal(await evalJS(`document.querySelector('#tides').dataset.phase`),outcome);
        console.log(outcome,await evalJS('ECO.app.state.t'));
        if(outcome==='dawn') await evalJS(`document.querySelector('[data-do=start]').click()`);
      }
      await evalJS(`document.querySelector('[data-do=retry]').click()`);
      assert.ok(await evalJS('ECO.app.state.t===27000 && ECO.app.state.animals.length===4 && ECO.app.state.env.lid===0'));
      await evalJS(`document.querySelector('[data-do=start]').click()`);
      await evalJS(`document.querySelector('[data-do=free]').click()`);
      assert.ok(await evalJS(`!document.getElementById('tides') && ECO.app.state.env.lid===1 && document.querySelector('#freeView') && !document.getElementById('errbox')`));
      console.log('intro OK');
    } finally { c.close(); proc.kill(); }
    return;
  }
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
