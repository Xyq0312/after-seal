/*
 * 应用入口：状态、循环、HUD、器械交互
 */
(function (root) {
  'use strict';
  const ECO = root.ECO;
  const S = ECO.state, E = ECO.engine, R = ECO.render, SP = ECO.params.SPECIES;
  const $ = id => document.getElementById(id);

  let state, engine, last = 0, hudAcc = 0, toastEl = null, shotFrames = -1;
  let instEl = null, alarmEl = null, alarmShown = null;
  let branch = null, trial = null, free = null;
  let dawnRun = null;
  const SHOT = /[?&]shot/.test(location.search);
  const APP = {
    tool: null, sealed: false, lens: false,
    pointer: { x: 0, y: 0 },
    review: null, wasPaused: false, scrubbing: false,
    panel: null, dataAcc: 0
  };

  function viewState() { return APP.review || free?.draft || state; }

  function applyScale() {
    const s = Math.max(0.62, Math.min(2.4, Math.min(window.innerWidth / 1600, window.innerHeight / 900)));
    document.documentElement.style.setProperty('--s', s.toFixed(3));
  }

  function crash(e) {
    console.error(e);
    const d = document.createElement('pre');
    d.id = 'errbox';
    d.style.cssText = 'position:fixed;z-index:9999;left:0;top:0;max-width:92vw;color:#ff8a70;background:rgba(0,0,0,.92);font:12px/1.6 monospace;padding:10px;white-space:pre-wrap;border:1px solid #a33';
    d.textContent = 'ERROR: ' + (e && e.message) + '\n' + (e && e.stack ? e.stack : '');
    document.body.appendChild(d);
  }

  /* ---------------- 初始瓶 ---------------- */
  /* 成名瓶：已经养了 8 天的状态，用于"回访"与演示 */
  function makeDemo() {
    const s = S.createState(20261211);
    s.env.lid = 0;
    s.env.lamp = 0.72;
    s.env.photoperiod = 12;
    s.env.heater = 24;
    S.addFlora(s, 'ceratophyllum', 26);
    S.addFlora(s, 'moss', 12);
    S.addFlora(s, 'chlorella', 0.9);
    S.addFlora(s, 'duckweed', 1.1);
    // 只复用新版布景的锚点，不改变示例原有的生物量和物种配比。
    s.scape = ECO.tides.layout('grove').filter(p=>ECO.tides.plant(p.id)||ECO.tides.decor(p.id));
    S.addAnimal(s, 'shrimp', 7);
    S.addAnimal(s, 'snail', 3);
    S.addAnimal(s, 'fish', 2);
    s.pools.aob = 0.03;
    s.pools.nob = 0.018;
    s.flags.newTank = false;
    s.flags.cycled = true;
    return s;
  }

  /* 空瓶：第一次打开时只有水与砂，什么都没有 */
  function makeEmpty() {
    const s = S.createState(20261211);
    s.t = 7.5 * 3600;
    s.env.lid = 0;
    s.env.lamp = 0;
    s.env.photoperiod = 12;
    s.env.heater = null;
    s.env.roomTemp = 22.5;
    s.env.kh = 3;
    s.water.o2 = 8.2;
    s.water.co2 = 4.5;
    s.water.nh4 = 0.01;
    s.water.no2 = 0;
    s.water.no3 = 0.2;
    s.water.po4 = 0.02;
    s.water.turb = 0;
    s.water.h2s = 0;
    s.pools.aob = 0.003;
    s.pools.nob = 0.001;
    s.pools.het = 0.02;
    s.pools.biofilm = 0;
    s.pools.detritus = 0;
    s.pools.zoo = 0;
    s.flags.newTank = true;
    s.flags.cycled = false;
    s.alarmHit = null;
    s.water.ph = ECO.chem.phFromCO2(s.water.co2, s.env.kh, s.water.temp);
    return s;
  }

  function boot() {
    const params = new URLSearchParams(location.search);
    const menuOnly=location.hash==='#menu';
    if(menuOnly) history.replaceState(null,'',location.href.split('#')[0]);
    if (params.has('reset')) {
      try {
        localStorage.removeItem('eco.tutorial.v1');
      } catch (e) { /* ignore */ }
    }

    applyScale();
    R.init($('scene'));
    window.addEventListener('resize', () => {
      applyScale();
      if (state) R.draw(viewState(), 0.016);
    });

    // 开场：寄生在现有渲染管线上的一层"导演层"，播完才进主界面
    if (ECO.intro && ECO.intro.shouldPlay()) {
      document.body.classList.add('intro');
      try {
        ECO.intro.play({
          menuOnly,
          state: makeEmpty(),
          onDone: (choice) => {
            document.body.classList.remove('intro');
            document.body.classList.add('intro-out');
            setTimeout(() => document.body.classList.remove('intro-out'), 560);
            startApp(choice);
          }
        });
        return;
      } catch (e) {
        document.body.classList.remove('intro');
        if (ECO.render.setCamera) ECO.render.setCamera(null);
      }
    }
    startApp();
  }

  /* 开场之后：原本的启动流程（顺序不变，测试钩子不受影响） */
  function enterFree() {
    const dawnButton=document.createElement('button');
    dawnButton.id='toDawn'; dawnButton.textContent='到清晨';dawnButton.title='加速到下一次 06:00，遇到告警会提前停止';
    document.querySelector('.tl-speed').append(dawnButton);
    dawnButton.onclick=()=>{
      if(free.draft||state.alarmHit) return;
      if(dawnRun) { engine.paused=true; endDawn(); return; }
      if(APP.review) clearReview();
      const target=(Math.floor((state.t-21600)/86400)+1)*86400+21600;
      dawnRun={target,previous:engine.speed||60};
      engine.speed=21600; engine.paused=false; dawnButton.textContent='停止';
    };
    APP.sealed = state.env.lid > .5;
    syncTools();
    $('sealBtn').classList.toggle('sealed', APP.sealed);
    $('sealBtn').querySelector('span').textContent = APP.sealed ? '开瓶' : '封口';
    $('sealBtn').querySelector('i').textContent = APP.sealed ? 'UNSEAL' : 'SEAL';
    free = ECO.free.mount(engine, APP, resetTool);
  }
  function endDawn() {
    if(!dawnRun) return;
    engine.speed=dawnRun.previous; dawnRun=null;
    $('toDawn').textContent='到清晨';
  }
  function startApp(choice) {
    const params = new URLSearchParams(location.search);
    const forceDemo = params.has('demo') || params.has('shot') || choice === 'demo';
    const playTides = choice === 'new';
    const sandbox = choice === 'free' || choice === 'resume';
    const forceTut = params.has('tut') || choice === 'tutorial' || playTides;
    let seen = false;
    try { seen = localStorage.getItem('eco.tutorial.v1') === '1'; } catch (e) { /* ignore */ }
    const startEmpty = sandbox || forceTut || (!forceDemo && !seen);

    state = startEmpty ? makeEmpty() : makeDemo();
    engine = E.create(state);
    engine.speed = startEmpty ? 60 : 600;
    engine.paused = startEmpty;

    if (sandbox) {
      const saved = choice === 'resume' && ECO.free.resume();
      engine = saved || ECO.tides.create(ECO.tides.layout('grove')).engine;
      state = engine.state;
      if (!saved) {
        engine.speed = 60; engine.paused = false;
        engine.logs.push({ t:state.t, type:'seed', text:'溪谷初醒。自由观察从这里开始。' });
      } else toast('已恢复主瓶，选择时间倍率继续');
    } else if (startEmpty) {
      state.scape=[];
      engine.logs.unshift({ t: state.t, type: 'seed', day: 0, text: '一只空的生态瓶：水、砂，什么都没有。' });
    } else {
      const was = engine.paused;
      engine.paused = true;
      const alarmState = state.alarms.map(a => a.on);
      state.alarms.forEach(a => { a.on = false; });
      E.advance(engine, 8 * 86400);
      state.alarms.forEach((a, i) => { a.on = alarmState[i]; });
      state.alarmHit = null;
      engine.paused = was;
      engine.logs.unshift({ t: 0, type: 'seed', day: 0, text: '铺下第一层砂，注水。瓶口还开着。' });
    }

    bindUI();
    if (!playTides) enterFree();
    if (playTides) {
      trial = ECO.tides.mount(next => {
        engine = next; state = next.state;
      }, () => {
        trial = null;
        enterFree();
        updateHUD();
        toast('已转入自由观察 · 选择下方倍率继续');
      });
    }
    updateHUD();
    R.draw(state, 0.016);
    document.body.dataset.booted = '1';

    if (startEmpty && !playTides && !sandbox) {
      try { ECO.tutorial.start(); } catch (e) { /* 教程失败不影响主流程 */ }
    }

    if (SHOT) shotFrames = 3;
    if (SHOT) {
      [60, 220, 600].forEach(ms => setTimeout(() => { try { R.draw(state, 0.05); } catch (e) { crash(e); } }, ms));
    }

    // 便于无头截图验证：?ui=lamp / ?ui=tweezer / ?ui=seal
    const ui = new URLSearchParams(location.search).get('ui');
    if (ui) {
      setTimeout(() => {
        if (ui === 'seal') { sealBottle(); }
        else if (ui === 'data') { $('tabData').click(); }
        else if (ui === 'chart') {
          setTimeout(() => { const b = $('chartBtn'); if (b) b.click(); }, 220);
        }
        else if (ui === 'lens') {
          const lb = document.querySelector('.tool[data-tool="lens"]');
          if (lb) lb.click();
          setTimeout(() => {
            ECO.app.pointer.x = window.innerWidth * 0.5;
            ECO.app.pointer.y = window.innerHeight * 0.46;
            R.draw(state, 0.016);
          }, 350);
        }
        else if (ui === 'tutstep') {
          setTimeout(() => { const b = document.querySelector('.tut-next'); if (b) b.click(); }, 400);
        }
        else if (ui === 'review') {
          setTimeout(() => {
            const tr = $('tlTrack');
            const r = tr.getBoundingClientRect();
            tr.dispatchEvent(new PointerEvent('pointerdown', {
              clientX: r.left + r.width * 0.42, clientY: r.top + 10, bubbles: true, pointerId: 3
            }));
          }, 350);
        }
        else if (ui === 'model') { $('tabModel').click(); }
        else if (ui === 'note') { $('tabNote').click(); }
        else {
          const b = document.querySelector('.tool[data-tool="' + ui + '"]');
          if (b) b.click();
        }
      }, 120);
    }
    requestAnimationFrame(loop);
  }

  function loop(ts) {
    try {
      const t = ts / 1000;
      let dt = last ? t - last : 0.016;
      last = t;
      if (dt > 0.1) dt = 0.1;

      if (trial) trial.tick(dt);
      else if (!free?.draft && engine.speed > 0 && !engine.paused) {
        const elapsed=dawnRun?Math.min(dt,(dawnRun.target-state.t-engine.acc+1e-6)/engine.speed):dt;
        const {births,deaths}=state.stats;
        E.tick(engine, elapsed);
        if (branch) {
          branch.engine.speed = engine.speed;
          branch.engine.state.alarmHit = null;
          E.tick(branch.engine, elapsed);
        }
        if(free) {
          const record=text=>engine.logs.push({type:'nature',t:state.t,text});
          if(state.stats.births>births) record(`新生命 · ${state.stats.births-births} 只幼体出生`);
          if(state.stats.deaths>deaths) record(`居民离去 · ${state.stats.deaths-deaths} 只动物死亡`);
          if(dawnRun && state.t>=dawnRun.target && !state.alarmHit) {
            engine.paused=true;
            const text=`晨间记录 · 溶氧 ${state.water.o2.toFixed(2)} mg/L，${state.animals.length} 只居民`;
            record(text);toast(text);
          }
          if(engine.paused) endDawn();
          if(engine.logs.length>400) engine.logs.splice(0,engine.logs.length-400);
        }
      }
      const vs = viewState();
      ECO.sound.update(vs, dt);
      R.draw(vs, dt);
      free?.tick(dt);

      hudAcc += dt;
      if (hudAcc > 0.14) {
        hudAcc = 0;
        updateHUD();
        instEl?.refresh();
    if(!free?.draft&&!APP.review) ECO.tutorial.tick(state,engine);
        if (!trial && !free?.draft && !APP.review) { checkAlarm(); checkPulse(); }
      }

      APP.dataAcc += dt;
      if (APP.panel === 'data' && APP.dataAcc > 0.55) { APP.dataAcc = 0; renderData(true); }
      if (APP.panel === 'journal' && APP.dataAcc > 1) { APP.dataAcc = 0; renderJournal(); }
      if (APP.panel === 'note' && APP.dataAcc > 0.45) {
        APP.dataAcc = 0;
        const cv = document.getElementById('nbChart');
        if (cv) { drawChart(cv); updateNote(); }
      }
      APP.floatAcc = (APP.floatAcc || 0) + dt;
      if (floatEl && floatEl.style.display === 'block' && APP.floatAcc > 0.5) {
        APP.floatAcc = 0;
        drawChart(floatEl.querySelector('.fc-canvas'));
      }
      APP.modalAcc = (APP.modalAcc || 0) + dt;
      if (APP.modalAcc > 0.5) {
        APP.modalAcc = 0;
        const mc = document.getElementById('chartModalCanvas');
        if (mc && document.getElementById('chartModal').classList.contains('show')) drawChart(mc);
      }

      if (shotFrames < 0 || shotFrames-- > 0) requestAnimationFrame(loop);
    } catch (e) {
      crash(e);
    }
  }

  /* ---------------- HUD ---------------- */
  const pad2 = n => String(Math.floor(n)).padStart(2, '0');

  function phaseName(h) {
    if (h < 5) return '深夜';
    if (h < 7) return '黎明';
    if (h < 10) return '清晨';
    if (h < 14) return '正午';
    if (h < 17) return '午后';
    if (h < 19.5) return '黄昏';
    if (h < 22) return '入夜';
    return '夜';
  }

  function algaeOf(st = viewState()) {
    let a = 0;
    for (const k in st.flora) {
      const sp = SP[k];
      if (sp && sp.sub === 'algae') a += st.flora[k];
    }
    return a;
  }

  /*
   * 临界慢化指标：系统越接近崩溃，受扰后回得越慢，
   * 表现为方差上升、滞后 1 自相关趋近 1。
   * 取最近 3 天的溶氧序列计算，映射成 0..1 的"韧性"。
   */
  function resilience() {
    // 昼夜节律本身自相关就高，直接算会误报。
    // 真正有意义的是"每晚最低溶氧"这条日序列：它在降，就是系统在失去缓冲。
    const byDay = new Map();
    for (const d of historyView()) {
      const k = Math.floor(d.t / 86400);
      const cur = byDay.get(k);
      if (cur == null || d.o2 < cur) byDay.set(k, d.o2);
    }
    const arr = [...byDay.values()].slice(-7);
    if (arr.length < 4) return { score: 0, pending:true, slope: 0, swing: 0 };
    const n = arr.length;
    const mx = (n - 1) / 2;
    const my = arr.reduce((a, b) => a + b, 0) / n;
    let num = 0, den = 0;
    arr.forEach((v, i) => { num += (i - mx) * (v - my); den += (i - mx) * (i - mx); });
    const slope = den > 0 ? num / den : 0;
    const swing = Math.max(...arr) - Math.min(...arr);
    const trendPenalty = Math.max(0, Math.min(1, -slope / 0.55));
    const swingPenalty = Math.max(0, Math.min(1, swing / 8));
    return {
      score: Math.max(0, Math.min(1, 1 - trendPenalty * 0.68 - swingPenalty * 0.22)),
      slope, swing
    };
  }

  function updateHUD() {
    const st = viewState();
    const day = Math.floor(st.t / 86400) + 1;
    const hour = (st.t / 3600) % 24;
    $('dayNum').textContent = '第 ' + pad2(day) + ' 天';
    $('clockTime').textContent = pad2(hour) + ':' + pad2((hour % 1) * 60);
    $('dayPhase').textContent = (APP.review ? '回放 · ' : '') + phaseName(hour) + (st.env.lid > 0.5 ? ' · 已封' : '');

    const o2 = st.water.o2, ph = st.water.ph, tm = st.water.temp;
    setReadout('ro-o2', o2.toFixed(1), o2 < 3);
    setReadout('ro-ph', ph.toFixed(2), ph < 6.4 || ph > 8.6);
    setReadout('ro-temp', tm.toFixed(1), tm < 18 || tm > 29);

    const vit = $('vitals');
    const res = resilience() || { score: 0.75 };
    if (APP.lastTau && !APP.review && !res.pending) {
      res.score = Math.max(0.18, res.score * (1 - Math.max(0, APP.lastTau - 1.2) / 9));
    }
    const bars = [
      ['溶氧', Math.min(1, o2 / 12), o2 < 3 ? '#b4472f' : '#c9a45c'],
      ['生机', Math.min(1, st.animals.length / 12), '#7fa650'],
      ['澄澈', Math.max(0, 1 - st.water.turb / 12), st.water.turb > 6 ? '#b4472f' : '#8fd0c0'],
      [res.pending?'待测': '韧性', res.score, res.score < 0.42 ? '#b4472f' : '#c9a45c']
    ];
    if (vit.childElementCount !== bars.length) {
      vit.innerHTML = bars.map(b =>
        `<div class="vital"><span>${b[0]}</span><div class="bar"><i></i></div></div>`).join('');
    }
    const fills = vit.querySelectorAll('.bar i');
    vit.lastElementChild.firstElementChild.textContent=bars[3][0];
    if(free) {
      const hint=$('waterHint'), info=condition(st);
      hint.textContent=info[0]+'  ·  '+st.animals.length+' 只居民';
      hint.classList.toggle('attention',info[2]===true);
      hint.title=info[1];
    }
    bars.forEach((b, i) => {
      fills[i].style.width = (b[1] * 100).toFixed(0) + '%';
      fills[i].style.background = b[2];
    });

    const [begin,end]=timelineRange();
    const progress=(st.t-begin)/(end-begin)*100+'%';
    $('tlFill').style.width = progress;
    $('tlHead').style.left = progress;
    if(free) {
      const b=document.querySelector('.spd[data-speed="0"]');
      if($('pace').value!==String(engine.speed)) $('pace').value=String(engine.speed);
      b.textContent=engine.paused?'继续':'暂停';
      $('tlTrack').title=`拖动回看 · ${stamp(begin)} 至 ${stamp(state.t)}`;
    }

    document.querySelectorAll('.spd').forEach(b => {
      b.classList.toggle('active', +b.dataset.speed === engine.speed && !engine.paused);
    });
  }

  function setReadout(id, val, warn) {
    const el = $(id);
    if (el.textContent !== val) el.textContent = val;
    el.parentElement.classList.toggle('warn', !!warn);
  }

  /* ---------------- 告警 ---------------- */
  function checkAlarm() {
    const hit = state.alarmHit;
    if (!hit) return;
    if (alarmShown === hit.t) return;
    alarmShown = hit.t;
    engine.paused = true;
    if (!alarmEl) {
      alarmEl = document.createElement('div');
      alarmEl.className = 'alarm';
      alarmEl.innerHTML = '<div class="a-t"></div><button>知道了</button>';
      document.body.appendChild(alarmEl);
      alarmEl.querySelector('button').addEventListener('click', () => {
        alarmEl.classList.remove('show');
        const wasO2 = state.alarmHit && state.alarmHit.id === 'o2';
        state.alarmHit = null;
        engine.paused = false;
        engine.speed = 1;
        updateHUD();
        toast('已切到 1× 倍率：先看它怎么缓过来');
        if (wasO2) { try { ECO.tutorial.recovery(); } catch (e) { /* ignore */ } }
      });
    }
    const label = hit.label, val = hit.value, lim = hit.limit;
    alarmEl.querySelector('.a-t').innerHTML =
      `${label} <b>${hit.op === '<' ? '跌破' : '超过'} ${lim}</b>　当前 ${val.toFixed(2)}　已自动暂停`;
    alarmEl.classList.add('show');
    ECO.sound.alarm();
  }

  /* ---------------- 器械面板 ---------------- */
  function closeInstrument() {
    if (!instEl) return;
    instEl.remove(); instEl=null;
    document.body.classList.remove('using-instrument');
    free?.instrument(false);
  }
  function resetTool() {
    document.querySelectorAll('.tool.active').forEach(b=>b.classList.remove('active'));
    APP.tool=null; APP.lens=false;
    document.body.classList.remove('lens-on');
    closeInstrument();
  }
  function openInstrument(tool) {
    closeInstrument();
    instEl=document.createElement('section');
    instEl.className='instrument';
    document.body.append(instEl);
    ECO.instruments.open(instEl,tool,engine,APP,startPulse,resetTool);
    document.body.classList.add('using-instrument');
    free?.instrument(true);
  }

  /* ---------------- 扰动探针 ---------------- */
  function startPulse() {
    if (APP.pulse && !APP.pulse.done) { toast('上一次脉冲还在恢复中'); return; }
    const base = state.water.o2;
    // 先估计基线本身的漂移速度（溶氧随昼夜在变），否则会把"正常上升"误判成"没恢复"
    const win = engine.hist.filter(d => d.t > state.t - 3600);
    let slope = 0;
    if (win.length >= 3) {
      const n = win.length;
      const mx = (n - 1) / 2;
      const my = win.reduce((a, b) => a + b.o2, 0) / n;
      let num = 0, den = 0;
      win.forEach((d, i) => { num += (i - mx) * (d.o2 - my); den += (i - mx) * (i - mx); });
      slope = den > 0 ? num / den * 6 : 0; // 每 10 分钟采样 → 每小时
    }
    E.apply(engine, { type: 'pulse', amount: 0.5 });
    APP.pulse = { t0: state.t, base, slope, done: false };
    toast('注入 0.5 mg/L 氧脉冲，盯住它多久缓过来');
  }

  function checkPulse() {
    const p = APP.pulse;
    if (!p || p.done) return;
    const dt = state.t - p.t0;
    if (dt < 600) return;
    const dtH = dt / 3600;
    const expected = p.base + p.slope * dtH;
    const excess = state.water.o2 - expected;
    if (excess < 0.25 || dt > 6 * 3600) {
      p.done = true;
      const ratio = Math.max(0.01, Math.min(0.49, excess / 0.5));
      APP.lastTau = Math.max(0.15, Math.min(12, dtH / Math.log(0.5 / ratio)));
      const slow = APP.lastTau > 3;
      toast('恢复时间 τ = ' + APP.lastTau.toFixed(1) + ' 小时' + (slow ? '（恢复偏慢）' : '（恢复很快）'));
      if (APP.tool === 'probe') instEl?.refresh();
    }
  }

  /* 点击瓶中投食 */
  function onCanvasPointer(e) {
    APP.pointer.x = e.clientX; APP.pointer.y = e.clientY;
    if (APP.review || free?.draft) return;
    if (APP.tool === 'feed') {
      if (state.env.lid > .5) return toast('先开瓶，再投食。');
      const L = R.layout, p = R.toScreen(L.cx,L.waterY), scale = R.scale*R.view.cam.z;
      const x = (e.clientX-p.x)/scale, y = (e.clientY-p.y)/scale;
      if (Math.abs(x)>L.halfW-9 || y<0 || y>L.subY-L.waterY || e.button!==0) return;
      const amount=APP.portion??.15;
      E.apply(engine,{type:'feed',amount});
      engine.logs.at(-1).text=`定点投食 · ${amount.toFixed(2)} mgC/L`;
      instEl?.refresh();
      ECO.life.feedAt(x); ECO.sound.drop();
      toast('投食 '+amount.toFixed(2)+' mgC/L');
    }
  }

  /* ---------------- 封口 ---------------- */
  function pinBranch() {
    const st = S.cloneState(state);
    st.alarms.forEach(a => { a.on = false; });
    st.alarmHit = null;
    branch = {
      engine: E.create(st),
      at: state.t,
      label: 'D' + Math.floor(state.t / 86400)
    };
    branch.engine.speed = engine.speed;
    branch.engine.paused = false;
    engine.logs.push({ t: state.t, type: 'act', day: state.t / 86400, text: '钉住此刻，另开一支平行瓶。' });
    toast('已从第 ' + Math.floor(state.t / 86400) + ' 天分叉');
    renderNotebook();
  }

  function dropBranch() {
    branch = null;
    toast('已收拢平行瓶');
    renderNotebook();
  }

  function syncTools() {
    const shut=state.env.lid>.5;
    for(const id of ['feed','scape','tweezer','drop']) {
      const el=document.querySelector(`[data-tool="${id}"]`);
      if(shut&&el.classList.contains('active')) el.click();
      el.setAttribute('aria-disabled',String(shut));
      el.title=shut?'开瓶后使用':'';
    }
  }
  function sealBottle() {
    if (APP.review || free?.draft) return;
    if (state.env.lid > 0.5) {
      E.apply(engine, { type: 'env', key: 'lid', value: 0 });
      $('sealBtn').classList.remove('sealed');
      $('sealBtn').querySelector('span').textContent = '封口';
      $('sealBtn').querySelector('i').textContent = 'SEAL';
      engine.logs.push({ t: state.t, type: 'act', day: state.t / 86400, text: '打开了瓶口。' });
      toast('瓶口已打开——外面的空气进来了');
      APP.sealed = false;
      if(free) syncTools();
      return;
    }
    state.env.lid = 1;
    APP.sealed = true;
    if(free) syncTools();
    ECO.sound.seal();
    $('sealBtn').classList.add('sealed');
    $('sealBtn').querySelector('span').textContent = '开瓶';
    $('sealBtn').querySelector('i').textContent = 'UNSEAL';
    $('sealStamp').classList.add('show');
    setTimeout(() => $('sealStamp').classList.remove('show'), 2400);
    engine.logs.push({ t: state.t, type: 'act', day: state.t / 86400, text: '封口。从这一刻起，瓶里只剩它自己。' });
    toast('密封完成：此后只能靠光与温度照顾它');
  }

  /* ---------------- 时间回看 ---------------- */
  let floatEl = null;

  function saveFloatState() {
    if (!floatEl) return;
    try {
      localStorage.setItem('eco.floatpos', JSON.stringify({
        x: floatEl.style.left,
        y: floatEl.style.top,
        w: floatEl.style.width,
        h: floatEl.querySelector('.fc-canvas').style.height
      }));
    } catch (err) { /* ignore */ }
  }

  function ensureFloatChart() {
    if (floatEl) return floatEl;
    floatEl = document.createElement('div');
    floatEl.className = 'float-chart';
    floatEl.innerHTML =
      '<div class="fc-head"><span>多指标曲线</span>' +
      '<button data-chart="live" title="跟随最新采样">跟随中</button>' +
      '<button class="fc-expand" title="放大到全屏">⤢</button>' +
      '<button class="fc-x" title="关闭">×</button></div>' +
      '<canvas class="fc-canvas"></canvas>' +
      '<div class="chart-legend fc-legend"></div>' +
      '<div class="fc-resize" title="拖动调整大小"></div>';
    document.body.appendChild(floatEl);

    floatEl.querySelector('.fc-x').addEventListener('click', () => toggleFloatChart(false));
    floatEl.querySelector('.fc-expand').addEventListener('click', () => openChartModal());

    const head = floatEl.querySelector('.fc-head');
    const cv = floatEl.querySelector('.fc-canvas');
    bindChartCanvas(cv);

    let drag = false, dx = 0, dy = 0;
    head.addEventListener('pointerdown', e => {
      if (e.target.closest('button')) return;
      drag = true;
      try { head.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      const r = floatEl.getBoundingClientRect();
      dx = e.clientX - r.left; dy = e.clientY - r.top;
      floatEl.style.left = r.left + 'px';
      floatEl.style.top = r.top + 'px';
      floatEl.style.right = 'auto';
      floatEl.style.bottom = 'auto';
      head.style.cursor = 'grabbing';
    });
    head.addEventListener('pointermove', e => {
      if (!drag) return;
      const w = floatEl.offsetWidth, h = floatEl.offsetHeight;
      floatEl.style.left = Math.max(6, Math.min(window.innerWidth - w - 6, e.clientX - dx)) + 'px';
      floatEl.style.top = Math.max(6, Math.min(window.innerHeight - h - 6, e.clientY - dy)) + 'px';
    });
    const endDrag = () => { if (!drag) return; drag = false; head.style.cursor = ''; saveFloatState(); };
    head.addEventListener('pointerup', endDrag);
    head.addEventListener('pointercancel', endDrag);

    /* 右下角缩放手柄 */
    const rz = floatEl.querySelector('.fc-resize');
    let resizing = false, rw = 0, rh = 0, px = 0, py = 0;
    rz.addEventListener('pointerdown', e => {
      e.stopPropagation();
      resizing = true;
      try { rz.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      const r = floatEl.getBoundingClientRect();
      px = e.clientX; py = e.clientY; rw = r.width; rh = cv.clientHeight;
      floatEl.style.left=r.left+'px';floatEl.style.right='auto';
    });
    rz.addEventListener('pointermove', e => {
      if (!resizing) return;
      const w = Math.max(260, Math.min(window.innerWidth - 16, rw + (e.clientX - px)));
      floatEl.style.width = w + 'px';
      cv.style.height = Math.max(138, Math.min(window.innerHeight-170,rh+e.clientY-py))+'px';
      fitFloatChart();
      drawChart(cv);
    });
    const endResize = () => {
      if (!resizing) return;
      resizing = false;
      saveFloatState();
    };
    rz.addEventListener('pointerup', endResize);
    rz.addEventListener('pointercancel', endResize);

    try {
      const st = JSON.parse(localStorage.getItem('eco.floatpos') || 'null');
      if (st) {
        if (st.x && st.y) {
          floatEl.style.left = st.x;
          floatEl.style.top = st.y;
          floatEl.style.right = 'auto';
          floatEl.style.bottom = 'auto';
        }
        if (st.w) floatEl.style.width = st.w;
        if (st.h) cv.style.height = st.h;
      }
    } catch (err) { /* ignore */ }

    window.addEventListener('resize',fitFloatChart);
    return floatEl;
  }

  function fitFloatChart() {
    if(!floatEl?.offsetWidth) return;
    const r=floatEl.getBoundingClientRect();
    floatEl.style.left=Math.max(6,Math.min(innerWidth-r.width-6,r.left))+'px';
    floatEl.style.top=Math.max(6,Math.min(innerHeight-r.height-6,r.top))+'px';
    floatEl.style.right='auto';
  }

  function toggleFloatChart(show) {
    const el = ensureFloatChart();
    const on = show == null ? el.style.display !== 'block' : !!show;
    el.style.display = on ? 'block' : 'none';
    try { localStorage.setItem('eco.floatchart', on ? '1' : '0'); } catch (err) { /* ignore */ }
    if (on) {
      requestAnimationFrame(() => {
        renderChartLegend(el.querySelector('.fc-legend'));
        drawChart(el.querySelector('.fc-canvas'));
        fitFloatChart();
      });
    }
  }

  function ensureReviewBadge() {
    let el = $('reviewBadge');
    if (!el) {
      el = document.createElement('div');
      el.id = 'reviewBadge';
      el.className = 'review-badge';
      el.innerHTML = '<span>回放 <b>—</b></span><button id="rvBack">回到现在</button>';
      document.body.appendChild(el);
      el.querySelector('#rvBack').addEventListener('click', clearReview);
    }
    return el;
  }

  function timelineRange() {
    if(!free) return [0,Math.max(86400*7,state.t*1.02)];
    const begin=engine.snaps[0]?.t??state.t;
    return [begin,Math.max(begin+60,state.t)];
  }
  function refreshReview() {
    CHART.drag=null;
    if(CHART.zoom) delete CHART.zoom.end;
    if(APP.panel==='note') renderNotebook();
    if(APP.panel==='data') renderData(true);
    if(APP.panel==='journal') renderJournal();
    redrawCharts();
    updateHUD();
  }
  function setReview(targetT) {
    if (free?.draft) return;
    endDawn();
    if (free && !APP.review) free.stopWatching();
    if (free && !APP.review && APP.tool) document.querySelector('.tool.active')?.click();
    const snaps = engine.snaps;
    if (!snaps || !snaps.length) { toast('还没有可以回看的快照'); return; }
    let best = snaps[0];
    for (const s of snaps) {
      if (Math.abs(s.t - targetT) < Math.abs(best.t - targetT)) best = s;
    }
    if(APP.review===best.state) return;
    if (!APP.review) APP.wasPaused = engine.paused;
    APP.review = best.state;
    engine.paused = true;
    const badge = ensureReviewBadge();
    const d = Math.floor(best.t / 86400) + 1;
    const h = (best.t / 3600) % 24;
    badge.querySelector('b').textContent = 'D' + d + ' ' + pad2(h) + ':' + pad2((h % 1) * 60);
    badge.classList.add('show');
    refreshReview();
  }

  function clearReview() {
    if (!APP.review) return;
    APP.review = null;
    engine.paused = APP.wasPaused;
    const badge = $('reviewBadge');
    if (badge) badge.classList.remove('show');
    refreshReview();
  }

  function bindTimeline() {
    const tr = $('tlTrack');
    const scrub = e => {
      const r = tr.getBoundingClientRect();
      const f = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
      const [begin,end]=timelineRange();
      const target = begin+f*(end-begin);
      if (target >= state.t - (free?Math.min(1800,(end-begin)*.035):1800)) { clearReview(); return; }
      setReview(target);
    };
    tr.addEventListener('pointerdown', e => {
      APP.scrubbing = true;
      try { tr.setPointerCapture(e.pointerId); } catch (err) { /* 合成事件可能没有有效 pointerId */ }
      scrub(e);
    });
    tr.addEventListener('pointermove', e => { if (APP.scrubbing) scrub(e); });
    tr.addEventListener('pointerup', () => { APP.scrubbing = false; });
    tr.addEventListener('pointercancel', () => { APP.scrubbing = false; });
  }

  /* ---------------- 数据面板 ---------------- */
  function renderData(keepScroll) {
    const body = $('nbBody');
    const sc = keepScroll ? body.scrollTop : 0;
    const s = viewState();
    const day = Math.floor(s.t / 86400) + 1;
    const nh3 = ECO.chem.nh3Fraction(s.water.ph, s.water.temp) * s.water.nh4;
    const sat = ECO.chem.o2sat(s.water.temp, s.env.salinity);
    const doPct = sat > 0 ? (s.water.o2 / sat * 100) : 0;
    const hour = (s.t / 3600) % 24;
    const dayLight = s.env.alwaysOn ? 1 : ECO.chem.dayLight(hour, s.env.photoperiod);
    const par = ECO.params.CONST.AMBIENT + ECO.params.CONST.LIGHT_MAX * s.env.lamp * dayLight;

    let algae = 0, plants = 0, float = 0;
    for (const k in s.flora) {
      const sp = SP[k];
      if (!sp) continue;
      if (sp.sub === 'algae') algae += s.flora[k];
      else if (sp.sub === 'plant') plants += s.flora[k];
      else float += s.flora[k];
    }
    const counts = {};
    for (const a of s.animals) (counts[a.sp] = counts[a.sp] || []).push(a);
    const res = resilience() || { score: 0.75 };

    const row = (k, v, warn) =>
      `<tr><td>${k}</td><td class="${warn ? 'warn' : ''}">${v}</td></tr>`;
    const sec = (title, rows) =>
      `<div class="data-sec"><table class="data-table"><tr><th colspan="2">${title}</th></tr>${rows}</table></div>`;

    const envRows =
      row('光照设定', Math.round(s.env.lamp * 100) + ' %') +
      row('表面 PAR', Math.round(par) + ' µmol/m²/s') +
      row('光周期', s.env.photoperiod.toFixed(1) + ' h') +
      row('室温', s.env.roomTemp.toFixed(1) + ' ℃') +
      row('水温', s.water.temp.toFixed(2) + ' ℃', s.water.temp < 18 || s.water.temp > 29) +
      row('体积', s.env.volume.toFixed(1) + ' L') +
      row('碳酸盐硬度', s.env.kh.toFixed(2) + ' dKH') +
      row('盐度', s.env.salinity.toFixed(0) + ' ‰') +
      row('底质', ['砂', '泥', '石'][s.env.substrate] || '—') +
      row('密封度', (s.env.lid > 0.5 ? '已封口' : '敞口'));

    const chemRows =
      row('溶氧 DO', s.water.o2.toFixed(2) + ' mg/L', s.water.o2 < 3) +
      row('氧饱和度', doPct.toFixed(0) + ' %', doPct < 40) +
      row('二氧化碳', s.water.co2.toFixed(2) + ' mg/L') +
      row('pH', s.water.ph.toFixed(2), s.water.ph < 6.4 || s.water.ph > 8.6) +
      row('氨氮 NH₄', s.water.nh4.toFixed(3) + ' mg/L') +
      row('游离氨 NH₃', nh3.toFixed(4) + ' mg/L', nh3 > 0.05) +
      row('亚硝酸盐 NO₂', s.water.no2.toFixed(3) + ' mg/L', s.water.no2 > 0.2) +
      row('硝酸盐 NO₃', s.water.no3.toFixed(2) + ' mg/L') +
      row('磷酸盐 PO₄', s.water.po4.toFixed(3) + ' mg/L') +
      row('浊度', s.water.turb.toFixed(1), s.water.turb > 7) +
      row('硫化氢 H₂S', s.water.h2s.toFixed(3) + ' mg/L', s.water.h2s > 0.05);

    const bioRows =
      row('悬浮藻', algae.toFixed(2) + ' mgC/L') +
      row('沉水植物', plants.toFixed(1) + ' mgC/L') +
      row('浮水植物', float.toFixed(1) + ' mgC/L') +
      row('附着膜', s.pools.biofilm.toFixed(2) + ' mgC/L') +
      row('水蚤', s.pools.zoo.toFixed(2) + ' mgC/L') +
      row('异养菌', s.pools.het.toFixed(2) + ' mgC/L') +
      row('硝化菌 AOB / NOB', s.pools.aob.toFixed(3) + ' / ' + s.pools.nob.toFixed(3)) +
      row('动物总数', s.animals.length + ' 只');

    const animalRows = Object.keys(counts).map(k => {
      const arr = counts[k];
      const avgH = arr.reduce((m, a) => m + a.health, 0) / arr.length;
      const sick = arr.filter(a => a.sick > 0).length;
      return row(SP[k] ? SP[k].name : k,
        arr.length + ' 只 · 健康 ' + avgH.toFixed(0) + (sick ? ' · 病 ' + sick : ''),
        avgH < 50 || sick > 0);
    }).join('') || row('动物', '无');

    const sysRows =
      row('运行', '第 ' + day + ' 天 ' + pad2(hour) + ':' + pad2((hour % 1) * 60)) +
      row('韧性', res.pending?'需 4 天记录':(res.score * 100).toFixed(0) + ' %', !res.pending&&res.score < 0.42) +
      row('恢复时间 τ', APP.review?'回看不提供':APP.lastTau ? APP.lastTau.toFixed(1) + ' h' : '未测', !APP.review&&APP.lastTau > 3) +
      row('时间倍率', APP.review?'回看':engine.paused ? '暂停' : engine.speed + '×') +
      row('事件数', engine.logs.filter(d=>d.t<=s.t).length + ' 条') +
      row('快照数', engine.snaps.filter(d=>d.t<=s.t).length + ' 份');

    body.innerHTML =
      `<div class="nb-day">${APP.review?'回看':'实时数据'} · ${stamp(s.t)}</div>` +
      (free?summaryHTML(s):'') +
      sec('化学', chemRows) +
      sec('环境', envRows) +
      sec('生物量', bioRows) +
      sec('动物', animalRows) +
      sec('系统', sysRows) +
      `<div class="data-note">拖动底部时间轴查看最近的 2 小时快照。</div>`;
    body.scrollTop = sc;
  }

  /* ---------------- 绑定 ---------------- */
  function bindUI() {
    document.querySelectorAll('.tool').forEach(btn => {
      btn.addEventListener('click', () => {
        ECO.sound.click();
        if (APP.review) { toast('回放中：先点下方「回到现在」'); return; }
        if (btn.getAttribute('aria-disabled')==='true') return toast('瓶子已密封，先开瓶再操作。');
        const tool = btn.dataset.tool;
        if (free?.draft) return;
        free?.stopWatching();
        if (tool === 'scape') { free?.edit(); return; }
        const was = btn.classList.contains('active');
        document.querySelectorAll('.tool').forEach(b => b.classList.remove('active'));
        APP.lens = false;
        document.body.classList.remove('lens-on');
        if (was) { APP.tool = null; closeInstrument(); return; }
        btn.classList.add('active');
        APP.tool = tool;
        if (tool === 'lens') {
          APP.lens = true;
          document.body.classList.add('lens-on');
        }
        openInstrument(tool);
      });
    });

    document.querySelectorAll('.spd').forEach(btn => {
      btn.addEventListener('click', () => {
        if (free?.draft) return;
        if (APP.review) clearReview();
        endDawn();
        const v = +btn.dataset.speed;
        if (v === 0) engine.paused = !engine.paused;
        else { engine.speed = v; engine.paused = false; }
        if (!engine.paused) state.alarmHit = null;
        updateHUD();
      });
    });

    const openPanel = kind => {
      if(free?.draft) return;
      if(kind==='report') return ECO.report.open(engine,viewState());
      $('notebook').classList.add('open');
      $('hud').classList.add('dim');
      if (APP.tool) resetTool();
      APP.panel = kind;
      if(free) {
        free.changeMode('study');
        document.querySelectorAll('[data-page]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.page===kind)));
        $('nbBody').scrollTop=0;
      }
      if (kind === 'note') renderNotebook();
      else if(kind==='journal') renderJournal();
      else if (kind === 'model') renderModel();
      else renderData();
    };
    const pages=document.createElement('nav');pages.className='research-pages';
    pages.innerHTML='<button data-page="note">趋势</button><button data-page="data">数据</button><button data-page="journal">自然日记</button><button data-page="model">模型</button><button data-page="report" aria-haspopup="dialog" title="阶段结算与尸检报告">结算</button>';
    pages.onclick=e=>{if(e.target.dataset.page)openPanel(e.target.dataset.page);};
    $('nbBody').before(pages);
    $('tabNote').addEventListener('click', () => openPanel('note'));
    $('tabData').addEventListener('click', () => openPanel('data'));
    $('tabModel').addEventListener('click', () => openPanel('model'));
    $('nbClose').addEventListener('click', () => {
      $('notebook').classList.remove('open');
      $('hud').classList.remove('dim');
      APP.panel = null;
      free?.changeMode('care');
    });
    bindTimeline();

    $('sealBtn').addEventListener('click', sealBottle);

    $('soundBtn').addEventListener('click', () => {
      const on = ECO.sound.toggle();
      $('soundBtn').classList.toggle('on', on);
      toast(on ? '声景已开启：气泡是光合，心跳是缺氧' : '声景已关闭');
    });

    const chartBtn = document.createElement('button');
    chartBtn.className = 'chart-btn';
    chartBtn.id = 'chartBtn';
    chartBtn.title = '浮动曲线';
    chartBtn.innerHTML = '<svg viewBox="0 0 24 24"><path d="M3 16.5l5-6 4 3 6-8"/><path d="M3 20.5h18"/></svg>';
    document.body.appendChild(chartBtn);
    chartBtn.addEventListener('click', () => toggleFloatChart());
    try { if (localStorage.getItem('eco.floatchart') === '1') toggleFloatChart(true); } catch (e) { /* ignore */ }

    const resetBtn = document.createElement('button');
    resetBtn.className = 'restart-home';
    resetBtn.id = 'resetBtn';
    resetBtn.title = '直接回到开始界面，未保存的进度将丢失';
    resetBtn.innerHTML = '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4.5 10a7.5 7.5 0 1 1 2 5.2"/><path d="M4.5 4.2V10h5.8"/></svg>重开';
    document.body.appendChild(resetBtn);
    resetBtn.addEventListener('click', () => {
      // 仅本次跳过开场，重载释放旧的动画循环和输入监听。
      if(location.search) location.replace(location.href.split('?')[0]+'#menu');
      else {
        history.replaceState(null,'','#menu');
        location.reload();
      }
    });

    document.addEventListener('click', e => {
      const b = e.target.closest('[data-chart]');
      if (!b) return;
      const act = b.dataset.chart;
      if (act === 'expand') { openChartModal(); return; }
      if (act==='reset') CHART.zoom=null;
      else if (act==='all') CHART.zoom={all:true};
      else if (act==='live') { if(CHART.zoom) delete CHART.zoom.end; }
      else return zoomChart(act==='zoomin'?.6:1.67);
      redrawCharts();
    });

    const cv = $('scene');
    cv.addEventListener('pointerdown', onCanvasPointer);
    cv.addEventListener('pointermove', e => {
      APP.pointer.x = e.clientX; APP.pointer.y = e.clientY;
    });

    window.addEventListener('keydown', e => {
      if(e.key==='Escape'&&$('chartModal')?.classList.contains('show')) { $('chartModal').classList.remove('show');e.stopImmediatePropagation();return; }
      if (trial || free?.draft || e.target.matches?.('input,textarea,select')) return;
      if(APP.review && (e.code==='Space'||/^[1-6]$/.test(e.key))) {e.preventDefault();clearReview();return;}
      if (e.code === 'Space' && e.target.closest?.('button')) return;
      if (e.code==='Space'||/^[1-6]$/.test(e.key)) endDawn();
      if (!free && e.key === 'Escape') resetTool();
      if (e.code === 'Space') { e.preventDefault(); engine.paused = !engine.paused; }
      if (e.key >= '1' && e.key <= '6') {
        const sp = E.SPEEDS[+e.key];
        if (sp != null) { engine.speed = sp; engine.paused = sp === 0; }
      }
    });
  }

  function toast(msg) {
    if (!toastEl) {
      toastEl = document.createElement('div');
      toastEl.className = 'toast';
      document.body.appendChild(toastEl);
    }
    toastEl.textContent = msg;
    toastEl.classList.add('show');
    clearTimeout(toastEl._t);
    toastEl._t = setTimeout(() => toastEl.classList.remove('show'), 2400);
  }

  /* ---------------- 笔记 ---------------- */
  function stamp(t) {
    return `第 ${Math.floor(t/86400)+1} 天 ${pad2(t/3600%24)}:${pad2(t/60%60)}`;
  }
  function reading(st) {
    const w=st.water;
    return {t:st.t,o2:w.o2,temp:w.temp,ph:w.ph,turb:w.turb,algae:algaeOf(st),animals:st.animals.length,
      nh3:ECO.chem.nh3Fraction(w.ph,w.temp)*w.nh4};
  }
  function historyView() {
    if(!APP.review) return engine.hist;
    const past=engine.hist.filter(d=>d.t<APP.review.t);
    past.push(reading(APP.review));
    return past;
  }
  function condition(st) {
    const r=reading(st);
    if(r.o2<3) return ['溶氧告警','氧气不足。先暂停投食，检查瓶口与光照。',true];
    if(r.nh3>.05) return ['游离氨告警','游离氨已超过 50 µg/L，先停止投食，观察水质。',true];
    if(r.ph<6.4||r.ph>8.6) return ['酸碱偏离','pH 超出 6.4 至 8.6 的参考范围，留意昼夜变化。',true];
    if(r.o2<5) return ['氧气偏低','溶氧不足 5 mg/L，留意下次天亮前的低点。',true];
    if(r.temp<18||r.temp>29) return ['水温偏离','检查室温和恒温设置。',true];
    if(r.turb>7) return ['水色渐浑','查看藻量和残饵的变化，先别继续加料。',true];
    return ['水质平稳','当前溶氧、游离氨、pH 与水温均在参考范围。'];
  }
  function summaryHTML(st) {
    const [title,tip,warn]=condition(st), r=reading(st), hist=historyView();
    const prev=hist.findLast(d=>d.t<=r.t-3600);
    const delta=prev&&r.t-prev.t<4500?r.o2-prev.o2:null;
    return `<div class="nb-summary ${warn?'warn':''}"><strong>${title}</strong>
      <span>${delta===null?'等待一小时记录':`溶氧较一小时前 ${delta>=0?'+':''}${delta.toFixed(2)} mg/L`}</span><p>${tip}</p></div>`;
  }
  function logLines(logs) {
    return logs.map(l=>`<div class="nb-item"><span class="nb-t">${stamp(l.t)}</span> ${String(l.text).replace(/&/g,'&amp;').replace(/</g,'&lt;')}</div>`).join('');
  }
  function renderJournal() {
    const st=viewState(), body=$('nbBody'), top=body.scrollTop;
    const days=new Map();
    for(const d of historyView()) {
      const day=Math.floor(d.t/86400);
      const row=days.get(day)||{low:d,high:d};
      if(d.o2<row.low.o2)row.low=d;
      if(d.o2>row.high.o2)row.high=d;
      days.set(day,row);
    }
    const species=new Set(st.animals.map(a=>a.sp)).size;
    const goals=[['三种共居',species>=3,`${species} 种居民`],['新生命',st.stats.births>0,`出生 ${st.stats.births} 只`],['一昼夜的呼吸', [...days.values()].some(r=>r.high.o2-r.low.o2>=2),'单日溶氧振幅达 2 mg/L']];
    const logs=engine.logs.filter(l=>l.t<=st.t).slice(-60).reverse();
    body.innerHTML=`<div class="nb-day">${APP.review?'回看 · ':''}${stamp(st.t)}</div>
      <h3>观察目标</h3>${goals.map(([title,yes,desc])=>`<div class="nb-goal ${yes?'met':''}"><b>${title}</b><span>${desc}</span><strong>${yes?'已达成':'观察中'}</strong></div>`).join('')}
      <h3>水下纪年</h3><p>累计出生 ${st.stats.births} 只，死亡 ${st.stats.deaths} 只。下方按保留的采样记录汇总。</p>
      ${[...days.entries()].reverse().slice(0,7).map(([day,row])=>`<section class="nb-entry"><h4>第 ${day+1} 天</h4><p>溶氧 ${row.low.o2.toFixed(2)} 至 ${row.high.o2.toFixed(2)} mg/L，低点在 ${stamp(row.low.t).slice(-5)}。</p>${logLines(logs.filter(l=>Math.floor(l.t/86400)===day))}</section>`).join('')}`;
    body.scrollTop=top;
  }
  function updateNote() {
    const st=viewState();
    if(!$('noteTop')) return;
    $('noteTop').textContent=`${APP.review?'回看 · ':''}${stamp(st.t)}　${st.env.lid>.5?'密封':'敞口'}`;
    if(free) $('noteSummary').innerHTML=summaryHTML(st);
    const counts={};
    for(const a of st.animals) counts[a.sp]=(counts[a.sp]||0)+1;
    $('noteAnimals').textContent=Object.keys(counts).map(k=>`${SP[k].name} ${counts[k]}`).join('　')||'暂无动物';
    $('noteChem').textContent=`藻 ${algaeOf(st).toFixed(2)} mgC/L　浊度 ${st.water.turb.toFixed(1)}　硝酸盐 ${st.water.no3.toFixed(2)} mg/L　氨氮 ${st.water.nh4.toFixed(3)} mg/L`;
    $('noteLog').innerHTML=logLines(engine.logs.filter(l=>l.t<=st.t).slice(-12).reverse());
  }
  function renderNotebook() {
    const body=$('nbBody');
    body.innerHTML=`<div class="nb-day" id="noteTop"></div><div id="noteSummary"></div>
      ${chartControls(true)}
      <canvas class="nb-chart" id="nbChart"></canvas>
      <div class="chart-legend" id="nbLegend"></div>
      <div class="chart-hint">缩放跟随最新 · 拖动回看 · 灰底为夜间（18–6 时）<br>溶氧低于 3 mg/L，游离氨高于 50 µg/L。辅助曲线单独缩放，只比较走势。</div>
      <p id="noteAnimals"></p><p id="noteChem"></p>
      <div style="display:flex;gap:8px;margin:14px 0" ${APP.review?'hidden':''}>
        ${APP.review?'回到现在后可建立分叉。':`<button class="ink-btn" id="pinBtn" style="flex:1">钉住此刻 · 分叉对照<small>${branch?'对照瓶溶氧见棕红虚线':'把现在复制成另一条历史，并排跑'}</small></button>
        ${branch?'<button class="ink-btn" id="dropBtn">收拢</button>':''}`}
      </div><div id="noteLog"></div>`;
    if($('pinBtn')) $('pinBtn').onclick=pinBranch;
    if($('dropBtn')) $('dropBtn').onclick=dropBranch;
    bindChartCanvas($('nbChart')); renderChartLegend($('nbLegend')); drawChart($('nbChart')); updateNote();
  }

  function renderModel() {
    const body = $('nbBody');
    body.innerHTML = `
      <div class="nb-day">模型说明</div>
      <div class="model-body">
        <p>这个瓶子不是一个"数值游戏"。它是一个定步长（60 秒）的确定性生态动力学模型：
        同一初始状态、同一串干预，永远得到同一条历史。这一点是"分叉对照"能成立的前提。</p>

        <h4>状态向量</h4>
        <p>物理：水温、光强、光周期、体积、盐度、碳酸盐硬度（KH）<br>
        化学：溶氧、CO₂、pH、氨氮、亚硝酸盐、硝酸盐、磷酸盐、硫化氢<br>
        生物：藻类与植物的碳量池、附着膜、异养菌、硝化菌；鱼虾螺按个体建模（碳量、能量、健康、病程）</p>

        <h4>核心方程</h4>
        <pre>光衰减  I(z) = I0 · exp(-(kw + ka·A + kd·D)·z)
光合    P = μ·C · I/(I+Ik) · C/(C+kC) · min(fN,fP) · Q10^((T-22)/10)
呼吸    R = r·C · Q10^((T-22)/10)
复氧    F = kLa·(Csat(T,S) − DO)
硝化    NH4 + 2O2 → NO3    耗氧 4.57 mgO2/mgN
分解    D + O2 → CO2 + NH4 + PO4
氨毒    NH3 = NH4 / (1 + 10^(pKa − pH))
酸碱    碳酸盐平衡：由 CO2、KH、温度解出 pH
个体    dC/dt = 摄食 − 呼吸；健康由缺氧、氨毒、温度、饥饿共同决定</pre>

        <h4>关键参数</h4>
        <table>
          <tr><td>生物量 C:N / C:P</td><td>10 : 1 / 300 : 1</td></tr>
          <tr><td>呼吸温度系数 Q10</td><td>2.0</td></tr>
          <tr><td>硝化耗氧</td><td>4.57 mgO₂ / mgN</td></tr>
          <tr><td>氧饱和（25℃ 淡水）</td><td>8.18 mg/L</td></tr>
          <tr><td>氨氮毒性阈值</td><td>NH₃ > 0.02 mg/L 开始应激</td></tr>
          <tr><td>水体体积 / 水深</td><td>5 L / 0.22 m</td></tr>
        </table>

        <h4>已验证的现象</h4>
        <p class="ok">✓ 昼夜溶氧振荡（藻类与植物的光合—呼吸节律）<br>
        ✓ 遮光后耗氧至厌氧、产生 H₂S<br>
        ✓ 营养脉冲引发藻华 → 浊度上升 → 底层缺氧<br>
        ✓ 新缸综合征：氨峰 → 亚硝酸峰 → 硝酸盐建立<br>
        ✓ 螺类过量 → 藻被吃尽 → 饿死 → 藻反弹<br>
        ✓ 密封瓶中鱼必死，而清洁工可以维持</p>

        <h4>韧性指标（临界预警）</h4>
        <p>系统跟踪每天夜里溶氧的最低点，看这条"日最低溶氧"序列在最近一周里是否持续下滑、
        夜间振幅是否越来越大。当系统逼近临界点，恢复变慢、波动放大——这就是生态学里的"临界慢化"。
        左上角的"韧性"条是它的可视化：条越短，说明它离翻车越近。</p>
        <p><b>扰动探针</b>是它的双手版：给水体打一个 0.5 mg/L 的氧脉冲，
        测它多久回到基线。恢复时间 τ 越长，系统越"迟钝"；这个 τ 会直接压低韧性条。</p>

        <h4>质量守恒</h4>
        <p>每一步的碳、氮、磷收支在结构上闭合：呼吸排出的氮按 C:N 归还水体，
        死亡个体转入底泥，细菌生长按产率扣除底物。六组验证场景的氮收支误差均为 0.00%。</p>

        <h4>时间</h4>
        <p>0.25× 到 21600×（1 天 / 4 秒）都使用同一个 60 秒步长，
        所以快进不会改变结果，只是把你看不见的那段时间跑完。</p>

        <h4>重开一瓶</h4>
        <p>想从一只空瓶重新开始，或把新手教程再走一遍：</p>
        <button class="model-reset" id="btnReset">倒空瓶子，重走教程</button>
      </div>`;
    const rb = body.querySelector('#btnReset');
    if (rb) {
      rb.addEventListener('click', confirmReset);
    }
  }

  /* ---------------- 多指标曲线图 ---------------- */
  const CHART_SERIES = [
    { id: 'o2', name: '溶氧', unit: 'mg/L', color: '#4f8f7d', axis: 'left', min: 0, max: 12, get: d => d.o2 },
    { id: 'nh3', name: '游离氨', unit: 'µg/L', color: '#b5673d', axis: 'right', min: 0, max: 150, get: d => d.nh3 * 1000 },
    { id: 'ph', name: 'pH', unit: 'pH', color: '#b08a3e', axis: 'aux', get: d => d.ph, fmt: v => v.toFixed(2) },
    { id: 'temp', name: '水温', unit: '℃', color: '#a8452f', axis: 'aux', get: d => d.temp, fmt: v => v.toFixed(1) },
    { id: 'turb', name: '浊度', unit: 'NTU', color: '#6d8f45', axis: 'aux', get: d => d.turb, fmt: v => v.toFixed(1) },
    { id: 'algae', name: '藻类', unit: 'mgC/L', color: '#3f7f74', axis: 'aux', get: d => d.algae, fmt: v => v.toFixed(2) },
    { id: 'animals', name: '动物数', unit: '只', color: '#8a6aa8', axis: 'aux', get: d => d.animals, fmt: v => v.toFixed(0) }
  ];

  const CHART = {
    visible: { o2: true, nh3: true, ph: false, temp: false, turb: false, algae: false, animals: false },
    zoom: null,
    drag: null
  };

  function chartControls(expand) {
    return `<div class="chart-bar">
      <button data-chart="live" title="跟随最新采样">跟随中</button>
      <button data-chart="zoomout" aria-label="缩小时间范围">−</button>
      <button data-chart="zoomin" aria-label="放大时间范围">＋</button>
      <button data-chart="reset" title="恢复最近三天">复位</button>
      <button data-chart="all">全部</button>
      ${expand?'<button data-chart="expand" title="放大到全屏">放大</button>':''}</div>`;
  }

  // 不把实时端点写入采样历史；同一模拟时刻的连续调节只画最后一个读数。
  function chartHistory() {
    const latest=reading(APP.review||state), rows=[];
    for(const d of engine.hist) {
      if(d.t>=latest.t) break;
      if(rows.at(-1)?.t===d.t) rows.pop();
      rows.push(d);
    }
    rows.push(latest);
    return rows;
  }

  // 只有明确向过去平移时才固定 end。缩放只记跨度，全部只记模式。
  function chartView(hist=chartHistory()) {
    if(hist.length<2) return null;
    const f0=hist[0].t,f1=hist.at(-1).t,full=f1-f0;
    const span=CHART.zoom?.all?full:Math.min(full,CHART.zoom?.span??259200);
    const end=Math.max(f0+span,Math.min(f1,CHART.zoom?.end??f1));
    return {t0:end-span,t1:end,f0,f1};
  }

  function zoomChart(factor,anchor=1) {
    const view=chartView();if(!view) return;
    const old=view.t1-view.t0, full=view.f1-view.f0;
    const span=Math.min(full,Math.max(1800,Math.round(old*factor)));
    if(span===old && !(span===full&&factor>1)) return;
    const end=view.t1+(span-old)*(1-anchor);
    const manual=CHART.zoom?.end!=null && end<view.f1;
    CHART.zoom=span===full?{all:true}:manual?{span,end}:{span};
    redrawCharts();
  }

  function redrawCharts() {
    for(const cv of document.querySelectorAll('#nbChart,.fc-canvas,#chartModalCanvas')) {
      cv.hoverFraction=null;
      if(!cv.closest('.chart-modal:not(.show)')) drawChart(cv);
    }
  }

  function syncChart(cv,point) {
    const host=cv.parentElement, live=host.querySelector('[data-chart=live]');
    const pinned=CHART.zoom?.end!=null;
    if(live) {
      const text=pinned?'回到最新':APP.review?'回看中':'跟随中';
      if(live.textContent!==text) live.textContent=text;
      live.classList.toggle('pinned',pinned);
      live.title=pinned?'正在查看 '+stamp(point.t)+'，点击恢复跟随':'跟随 '+stamp(point.t);
    }
    host.querySelector('[data-chart=all]')?.setAttribute('aria-pressed',String(!!CHART.zoom?.all));
    const buttons=host.querySelectorAll('.lg');
    buttons.forEach((b,i)=>{
      const series=CHART_SERIES[i],on=CHART.visible[series.id],val=chartValue(series,point);
      b.classList.toggle('on',on);b.setAttribute('aria-pressed',String(on));
      if(b.querySelector('b').textContent!==val)b.querySelector('b').textContent=val;
    });
  }

  function chartValue(s, d) {
    const v = s.get(d);
    return s.fmt ? s.fmt(v) : v.toFixed(2);
  }

  function drawChart(cv) {
    if (!cv) return;
    const hist=chartHistory(),view=chartView(hist);
    syncChart(cv,view&&CHART.zoom?.end!=null?hist.findLast(d=>d.t<=view.t1):hist.at(-1));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = cv.clientWidth, h = cv.clientHeight;
    if (!w || !h) return;
    if (cv.width !== Math.round(w * dpr)) cv.width = Math.round(w * dpr);
    if (cv.height !== Math.round(h * dpr)) cv.height = Math.round(h * dpr);
    const c = cv.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, h);

    if (!view) {
      c.fillStyle='#665336';c.font='13px sans-serif';c.textAlign='center';
      c.fillText('等待下一次采样 · 每 10 模拟分钟记录一次',w/2,h/2,w-15);return;
    }
    const first=hist.findIndex(d=>d.t>=view.t0);
    const after=hist.findLastIndex(d=>d.t<=view.t1)+1;
    const pts=hist.slice(first,after);
    // 多画两个邻点再裁切，平移到采样间隙时两端不留白。
    const segment=hist.slice(Math.max(0,first-1),after+1);
    const lines=CHART_SERIES.filter(s=>CHART.visible[s.id]);
    if(!lines.length) {
      c.fillStyle='#665336';c.font='13px sans-serif';c.textAlign='center';
      c.fillText('请在下方选择要查看的指标',w/2,h/2,w-12);return;
    }
    const bh=branch && CHART.visible.o2 ? branch.engine.hist.filter(d=>d.t>=view.t0&&d.t<=view.t1) : null;
    const oxygenMax=Math.ceil(Math.max(12,...segment.map(d=>d.o2),...(bh||[]).map(d=>d.o2))/4)*4;
    const ammoniaMax=Math.ceil(Math.max(150,...segment.map(d=>d.nh3*1000))/50)*50;
    const padL = 40, padR = 46, padT = 24, padB = 26;
    const pw = Math.max(10, w - padL - padR);
    const ph = Math.max(10, h - padT - padB);
    const X = t => padL + (t - view.t0) / (view.t1 - view.t0) * pw;

    c.font = w>620?'13px sans-serif':'11px sans-serif';
    c.lineWidth=1;
    c.textBaseline = 'middle';
    c.fillStyle='rgba(55,78,101,.085)';
    for(let start=Math.floor(view.t0/86400)*86400-21600;start<view.t1;start+=86400) {
      const a=Math.max(start,view.t0), b=Math.min(start+43200,view.t1);
      if(b>a)c.fillRect(X(a),padT,X(b)-X(a),ph);
    }
    for(const [visible,threshold,color] of [[CHART.visible.o2,3/oxygenMax,'#287567'],[CHART.visible.nh3,50/ammoniaMax,'#b46235']]) {
      if(!visible) continue;
      const y=padT+ph*(1-threshold);
      c.strokeStyle=color;c.setLineDash([2,4]);c.beginPath();c.moveTo(padL,y);c.lineTo(padL+pw,y);c.stroke();c.setLineDash([]);
    }

    c.textAlign = 'right';
    for (let i = 0; i <= 4; i++) {
      const y = padT + ph * i / 4;
      c.strokeStyle = i === 4 ? 'rgba(80,60,35,.26)' : 'rgba(80,60,35,.11)';
      c.beginPath(); c.moveTo(padL, y); c.lineTo(padL + pw, y); c.stroke();
      c.fillStyle = 'rgba(80,60,35,.62)';
      if(CHART.visible.o2)c.fillText(String(oxygenMax*(1-i/4)), padL - 5, y, padL-6);
    }
    c.textAlign = 'left';
    for (let i = 0; i <= 4; i++) {
      const y = padT + ph * i / 4;
      c.fillStyle = 'rgba(150,90,50,.66)';
      if(CHART.visible.nh3)c.fillText(String(ammoniaMax*(1-i/4)), padL + pw + 5, y,padR-6);
    }
    c.textAlign = 'left';
    c.fillStyle = 'rgba(63,107,92,.95)';
    if(CHART.visible.o2)c.fillText('溶氧 mg/L', padL, padT - 12);
    if(!CHART.visible.o2&&!CHART.visible.nh3&&lines.length>1)c.fillText('独立刻度 · 仅比较走势',padL,padT-12,pw);
    c.textAlign = 'right';
    c.fillStyle = 'rgba(168,100,46,.95)';
    if(CHART.visible.nh3)c.fillText('游离氨 µg/L', padL + pw, padT - 12);

    c.textAlign = 'center';
    c.fillStyle = 'rgba(80,60,35,.62)';
    const dated=Math.floor(view.t0/86400)!==Math.floor(view.t1/86400);
    const ticks=Math.max(1,Math.min(8,Math.floor(pw/(dated?71:48)),Math.floor((view.t1-view.t0)/60)));
    for (let i=0;i<=ticks;i++) {
      const t=view.t0+(view.t1-view.t0)*i/ticks;
      c.fillText((dated?'D'+(Math.floor(t/86400)+1)+' ':'')+stamp(t).slice(-5), X(t), padT + ph + 14, Math.min(pw/ticks-3,76));
    }

    const clipPlot = () => {
      c.save();
      c.beginPath();
      c.rect(padL, padT - 1, pw, ph + 2);
      c.clip();
    };

    c.lineJoin = 'round';
    for (const s of lines) {
      let lo = s.min, hi = s.id==='o2'?oxygenMax:ammoniaMax;
      if (s.axis === 'aux') {
        // 用整段历史定标：这样平移/缩放时纵向比例不变，曲线不会上下跳
        lo = Infinity; hi = -Infinity;
        for (const d of hist) {
          const v = s.get(d);
          if (v < lo) lo = v;
          if (v > hi) hi = v;
        }
        if (!isFinite(lo) || hi - lo < 1e-9) { lo -= 1; hi += 1; }
        const pad = (hi - lo) * 0.12;
        lo -= pad; hi += pad;
        if(lines.length===1) {
          if(s.id==='animals') {
            lo=0;hi=Math.max(4,Math.ceil(Math.max(...hist.map(d=>d.animals))/4)*4);
          }
          c.fillStyle=s.color;c.textAlign='left';c.fillText(s.name+(s.unit===s.name?'':' '+s.unit),padL,12,pw);
          c.textAlign='right';
          for(let i=0;i<=4;i++) c.fillText((hi-(hi-lo)*i/4).toFixed(s.id==='animals'?0:2),padL-5,padT+ph*i/4,padL-6);
        }
      }
      const Y = v => padT + ph - (Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo) * ph;
      clipPlot();
      c.beginPath();
      segment.forEach((d, i) => {
        const x = X(d.t), y = Y(s.get(d));
        if (i === 0) c.moveTo(x, y); else {
          if(s.id==='animals') c.lineTo(x,Y(s.get(segment[i-1])));
          c.lineTo(x, y);
        }
      });
      c.strokeStyle = s.color;
      c.lineWidth = s.axis === 'aux' ? 1.1 : 1.7;
      if (s.axis === 'aux') c.setLineDash([4, 3]);
      c.stroke();
      c.setLineDash([]);
      if (s.id === 'o2') {
        c.lineTo(X(segment.at(-1).t), padT + ph);
        c.lineTo(X(segment[0].t), padT + ph);
        c.closePath();
        c.fillStyle = 'rgba(79,143,125,.10)';
        c.fill();
      }
      c.restore();
    }

    if (bh && bh.length) {
      clipPlot();
      c.beginPath();
      let started = false;
      for (const d of bh) {
        if (d.t < view.t0 || d.t > view.t1) continue;
        const x = X(d.t), y = padT + ph - Math.max(0,d.o2)/oxygenMax * ph;
        if (started) c.lineTo(x, y); else c.moveTo(x, y);
        started = true;
      }
      c.strokeStyle = 'rgba(150,60,44,.72)';
      c.setLineDash([5, 4]);
      c.lineWidth = 1.3;
      c.stroke();
      c.setLineDash([]);
      c.restore();
    }

    if (cv.hoverFraction != null && pts.length) {
      const hoverTime=view.t0+cv.hoverFraction*(view.t1-view.t0);
      let best = pts[0];
      let bd = Infinity;
      for (const d of pts) {
        const dd = Math.abs(d.t - hoverTime);
        if (dd < bd) { bd = dd; best = d; }
      }
      const hx = X(best.t);
      c.strokeStyle = 'rgba(40,30,18,.42)';
      c.setLineDash([3, 3]);
      c.beginPath(); c.moveTo(hx, padT); c.lineTo(hx, padT + ph); c.stroke();
      c.setLineDash([]);

      const dd = Math.floor(best.t / 86400) + 1;
      const hh = Math.floor((best.t / 3600) % 24);
      const mm = Math.floor((best.t / 60) % 60);
      const rows = [['D' + dd + ' ' + String(hh).padStart(2, '0') + ':' + String(mm).padStart(2, '0'), '']];
      for (const s of CHART_SERIES) {
        if (!CHART.visible[s.id]) continue;
        rows.push([s.name, chartValue(s, best) + ' ' + s.unit]);
      }
      const bw = Math.min(164,w-4), bh2 = 12 + rows.length * 13;
      let bx = hx + 10;
      if (bx + bw > padL + pw) bx = hx - bw - 10;
      bx=Math.max(1,Math.min(w-bw-1,bx));
      const by = Math.max(1,Math.min(padT+4,h-bh2-2));
      c.fillStyle = 'rgba(248,242,228,.96)';
      c.strokeStyle = 'rgba(120,98,62,.42)';
      c.lineWidth = 1;
      c.beginPath();
      if (c.roundRect) c.roundRect(bx, by, bw, bh2, 3); else c.rect(bx, by, bw, bh2);
      c.fill();
      c.stroke();
      c.font = '11px Georgia, serif';
      rows.forEach((row, i) => {
        c.textAlign = 'left';
        c.fillStyle = i === 0 ? 'rgba(60,45,25,.72)' : 'rgba(60,45,25,.88)';
        c.fillText(row[0], bx + 7, by + 12 + i * 13);
        if (row[1]) {
          c.textAlign = 'right';
          c.fillText(row[1], bx + bw - 7, by + 12 + i * 13,bw-60);
        }
      });
      c.textAlign = 'left';
    }
  }

  function renderChartLegend(host) {
    const el = host || document.getElementById('nbLegend');
    if (!el) return;
    const last = reading(viewState());
    el.innerHTML = CHART_SERIES.map(s => {
      const on = CHART.visible[s.id];
      const v = last ? chartValue(s, last) : '—';
      return '<button class="lg' + (on ? ' on' : '') + '" data-series="' + s.id + '" title="' + s.name + '（' + s.unit + '）">' +
        '<i style="background:' + s.color + '"></i>' + s.name +
        '<b>' + v + '</b><em>' + s.unit + '</em></button>';
    }).join('');
    el.querySelectorAll('.lg').forEach(b => {
      b.addEventListener('click', () => {
        CHART.visible[b.dataset.series] = !CHART.visible[b.dataset.series];
        redrawCharts();
      });
    });
  }

  function bindChartCanvas(cv) {
    if(!cv||cv._cb) return;
    cv._cb=true;
    const fraction=e=>{
      const r=cv.getBoundingClientRect();
      return Math.max(0,Math.min(1,(e.clientX-r.left-40)/Math.max(1,r.width-86)));
    };
    cv.addEventListener('wheel',e=>{
      if(e.ctrlKey || !e.deltaY || !chartView()) return;
      e.preventDefault();
      zoomChart(e.deltaY>0?1.4:1/1.4,fraction(e));
    },{passive:false});
    cv.addEventListener('pointerdown',e=>{
      const view=chartView();
      if(!view||e.button!==0) return;
      CHART.drag={cv,id:e.pointerId,x:e.clientX,end:view.t1,span:view.t1-view.t0,live:CHART.zoom?.end==null};
      cv.hoverFraction=fraction(e);
      drawChart(cv);
      if(e.isTrusted) cv.setPointerCapture(e.pointerId);
    });
    cv.addEventListener('pointermove',e=>{
      const view=chartView();if(!view) return;
      const d=CHART.drag;
      if(d) {
        if(d.cv!==cv||d.id!==e.pointerId) return;
        const dx=e.clientX-d.x;
        if(!d.panned&&Math.abs(dx)<5) return;
        if(view.t1-view.t0>=view.f1-view.f0) return;
        d.panned=true;
        const per=d.span/Math.max(1,cv.clientWidth-86);
        const end=Math.max(view.f0+d.span,d.end-dx*per);
        const atEdge=end>=view.f1-per*4 || (d.live&&dx<=4);
        CHART.zoom=atEdge?{span:d.span}:{span:d.span,end};
        redrawCharts();
      } else {
        cv.hoverFraction=fraction(e);
        drawChart(cv);
      }
    });
    const stop=e=>{if(CHART.drag?.cv===cv && CHART.drag.id===e.pointerId) CHART.drag=null;};
    for(const event of ['pointerup','pointercancel','lostpointercapture']) cv.addEventListener(event,stop);
    cv.addEventListener('pointerleave',()=>{ cv.hoverFraction=null;drawChart(cv); });
    cv.addEventListener('dblclick',()=>{CHART.zoom=null; redrawCharts();});
  }

  function openChartModal() {
    let m = document.getElementById('chartModal');
    if (!m) {
      m = document.createElement('div');
      m.id = 'chartModal';
      m.className = 'chart-modal';
      m.innerHTML = '<div class="cm-head"><span>多指标趋势</span><button class="cm-x" title="关闭">×</button></div>' +
        chartControls(false) + '<canvas id="chartModalCanvas"></canvas>' +
        '<div class="chart-legend" id="chartModalLegend"></div>' +
        '<div class="cm-note">滚轮缩放 · 拖动回看 · 双击复位 · 点图例切换指标</div>';
      document.body.appendChild(m);
      m.querySelector('.cm-x').addEventListener('click', () => m.classList.remove('show'));
      bindChartCanvas(m.querySelector('canvas'));
    }
    m.classList.add('show');
    const cv = m.querySelector('canvas');
    requestAnimationFrame(() => {
      renderChartLegend(document.getElementById('chartModalLegend'));
      drawChart(cv);
    });
  }

  function confirmReset() {
    if (document.getElementById('resetConfirm')) return;
    const m = document.createElement('div');
    m.id = 'resetConfirm';
    m.className = 'confirm-modal';
    m.innerHTML = '<div class="cm-card"><h3>倒空这瓶？</h3>' +
      '<p>当前瓶子里的一切都会消失，回到新手教程第 1 步。这个操作不可撤销。</p>' +
      '<div class="cm-actions"><button class="cm-cancel">取消</button><button class="cm-ok">确定倒空</button></div></div>';
    document.body.appendChild(m);
    requestAnimationFrame(() => m.classList.add('show'));
    m.querySelector('.cm-cancel').addEventListener('click', () => m.remove());
    m.querySelector('.cm-ok').addEventListener('click', () => {
      try {
        localStorage.removeItem('eco.tutorial.v1');
        localStorage.removeItem('eco.recovery.v1');
        localStorage.removeItem('eco.floatpos');
        localStorage.removeItem('eco.floatchart');
      } catch (e) { /* ignore */ }
      location.href = location.pathname + '?reset=1&no-intro&tut';
    });
    m.addEventListener('click', e => { if (e.target === m) m.remove(); });
  }

  ECO.app = {
    toast, sealBottle,
    get state() { return state; },
    get engine() { return engine; },
    get tool() { return APP.tool; },
    get lens() { return APP.lens; },
    get lensZoom() { return APP.lensZoom ?? 2.2; },
    get branch() { return branch; },
    get lastTau() { return APP.lastTau; },
    get pulse() { return APP.pulse; },
    get review() { return APP.review; },
    get chartZoom() { return CHART.zoom; },
    get chartVisible() { return CHART.visible; },
    get chartView() { return chartView(); },
    pointer: APP.pointer
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => { try { boot(); } catch (e) { crash(e); } });
  } else {
    try { boot(); } catch (e) { crash(e); }
  }
})(typeof window !== 'undefined' ? window : globalThis);
