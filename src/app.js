/*
 * 应用入口：状态、循环、HUD、器械交互
 */
(function (root) {
  'use strict';
  const ECO = root.ECO;
  const S = ECO.state, E = ECO.engine, R = ECO.render, SP = ECO.params.SPECIES;
  const $ = id => document.getElementById(id);

  let state, engine, last = 0, hudAcc = 0, toastEl = null, shotFrames = -1;
  let instEl = null, probeEl = null, alarmEl = null, alarmShown = null;
  let probeHideTimer = null, probeMoveAcc = 0;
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
    if (params.has('reset')) {
      try {
        localStorage.removeItem('eco.tutorial.v1');
        localStorage.removeItem('eco.intro.v1');
      } catch (e) { /* ignore */ }
    }

    applyScale();
    R.init($('scene'));
    window.addEventListener('resize', () => {
      applyScale();
      if (instEl) placeInstrument(instEl);
      if (state) R.draw(viewState(), 0.016);
    });

    // 开场：寄生在现有渲染管线上的一层"导演层"，播完才进主界面
    if (ECO.intro && ECO.intro.shouldPlay()) {
      document.body.classList.add('intro');
      try {
        ECO.intro.play({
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
    free = ECO.free.mount(engine, APP, () => {
      document.querySelectorAll('.tool').forEach(b => b.classList.remove('active'));
      APP.tool = null; APP.lens = false;
      document.body.classList.remove('lens-on'); closeInstrument();
    });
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
    engine.speed = startEmpty ? 0 : 600;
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
      engine.logs.unshift({ t: 0, type: 'seed', day: 0, text: '一只空的生态瓶：水、砂，什么都没有。' });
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
    if (sandbox) enterFree();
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
    if (!SHOT && !playTides && !sandbox) setTimeout(() => toast('点左下角喇叭开启声景 · 右下角封口'), 2200);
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
        try { ECO.tutorial.tick(state, engine); } catch (e) { /* ignore */ }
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
    if (instEl) { instEl.remove(); instEl = null; }
    hideProbe();
  }

  function placeInstrument(el) {
    if (!el) return;
    const p = R.toScreen(978, 214);
    const w = el.offsetWidth || 220;
    const h = el.offsetHeight || 240;
    const left = Math.min(window.innerWidth - w - 16, Math.max(16, p.x));
    const top = Math.min(window.innerHeight - h - 110, Math.max(16, p.y));
    el.style.left = left + 'px';
    el.style.top = top + 'px';
  }

  function openInstrument(tool) {
    closeInstrument();
    const el = document.createElement('div');
    el.className = 'instrument';
    instEl = el;
    document.body.appendChild(el);

    const head = (title, sub) => `
      <div class="inst-head"><b>${title}</b><span>${sub || ''}</span>
      <button class="inst-close">×</button></div>`;

    if (tool === 'lamp') {
      el.innerHTML = head('光照', 'LIGHT') + `
        <div class="dial">
          <div class="dial-track" data-dial><div class="dial-fill"></div><div class="dial-knob"></div></div>
          <div class="dial-meta">
            <div><div class="dial-value" data-val>0</div><div class="dial-hint" data-hint></div></div>
            <div class="dial-hint">拖动黄铜滑钮改变照度。灯越亮，光合越旺，水温也越高。</div>
          </div>
        </div>`;
      bindDial(el, {
        min: 0, max: 100, value: state.env.lamp * 100, unit: '%',
        fmt: v => Math.round(v) + '', hint: '台灯亮度',
        onInput: v => E.apply(engine, { type: 'env', key: 'lamp', value: v / 100 })
      });
    } else if (tool === 'heat') {
      el.innerHTML = head('水温', 'HEAT') + `
        <div class="dial">
          <div class="dial-track" data-dial><div class="dial-fill"></div><div class="dial-knob"></div></div>
          <div class="dial-meta">
            <div><div class="dial-value" data-val>0</div><div class="dial-hint" data-hint></div></div>
            <div class="dial-hint">加热棒维持设定水温。温度每升 10℃，代谢约翻一倍。</div>
          </div>
        </div>
        <div class="inst-actions">
          <button class="ink-btn" data-act="heaterOff">关掉加热棒<small>让水温随室温与灯光变化</small></button>
        </div>`;
      bindDial(el, {
        min: 16, max: 32, value: state.env.heater == null ? state.water.temp : state.env.heater,
        unit: '℃', fmt: v => v.toFixed(1), hint: '恒温设定',
        onInput: v => E.apply(engine, { type: 'env', key: 'heater', value: v })
      });
      el.querySelector('[data-act=heaterOff]').addEventListener('click', () => {
        E.apply(engine, { type: 'env', key: 'heater', value: null });
        toast('加热棒已关闭');
      });
    } else if (tool === 'drop') {
      el.innerHTML = head('滴管', 'DROPPER') + `
        <div class="inst-actions">
          <button class="ink-btn" data-act="nut">滴入营养液<small>+0.25 mg/L 氮　+0.03 mg/L 磷</small></button>
          <button class="ink-btn" data-act="food">投入饲料<small>容易被抢光，也容易坏水</small></button>
          <button class="ink-btn danger" data-act="med">投放药剂<small>杀病原，同时杀死硝化菌</small></button>
          <button class="ink-btn danger" data-act="path">引入病菌<small>弧菌 · 低氧高温时爆发</small></button>
        </div>`;
      el.querySelector('[data-act=nut]').onclick = () => {
        E.apply(engine, { type: 'nutrient', n: 0.25, p: 0.03 });
        ECO.sound.drop();
        toast('营养液已滴入');
      };
      el.querySelector('[data-act=food]').onclick = () => {
        if (free && state.env.lid > .5) return toast('先开瓶，再投食。');
        E.apply(engine, { type: 'feed', amount: 0.5 });
        if (free) ECO.life.feedAt(0);
        ECO.sound.drop();
        toast('投入饲料');
      };
      el.querySelector('[data-act=med]').onclick = () => {
        E.apply(engine, { type: 'med' });
        ECO.sound.drop();
        toast('药剂已投放：硝化菌也被一起杀了');
      };
      el.querySelector('[data-act=path]').onclick = () => {
        E.apply(engine, { type: 'pathogen', id: 'vibrio' });
        ECO.sound.drop();
        toast('弧菌已引入瓶中');
      };
    } else if (tool === 'tweezer') {
      el.innerHTML = head('镊子', 'TWEEZERS') +
        `<div style="font-size:10px;opacity:.5;letter-spacing:.12em;margin:-6px 0 6px">植物以 mgC/L 计，动物以只计</div><div data-list></div>`;
      renderSpeciesList(el.querySelector('[data-list]'));
    } else if (tool === 'probe') {
      el.innerHTML = head('探针', 'PROBE') + `
        <div class="dial-meta" style="gap:12px">
          <div><div class="dial-value" data-val>—</div><div class="dial-hint">点一下瓶中的水读数</div></div>
          <div class="dial-hint">扰动探针：给系统一个 0.5 mg/L 的氧脉冲，看它多久回到基线。回得越慢，越接近临界点。</div>
        </div>
        <div class="inst-actions" style="margin-top:12px">
          <button class="ink-btn" data-act="pulse">打一个脉冲
            <small>${APP.lastTau ? '上次恢复 τ = ' + APP.lastTau.toFixed(1) + ' h' : '测量系统的恢复时间'}</small>
          </button>
        </div>`;
      const pb = el.querySelector('[data-act=pulse]');
      if (pb) pb.onclick = startPulse;
    } else if (tool === 'lens') {
      el.innerHTML = head('放大镜', 'LENS') + `
        <div class="dial-meta"><div class="dial-hint">把镜片贴到玻璃上，看清水里的微观世界。<br><br>再点一次工具可放下。</div></div>`;
    } else if (tool === 'env') {
      const row = (key, label, min, max, step, val, unit) => `
        <div class="hs">
          <div class="hs-top"><span>${label}</span><b data-out="${key}">${val}${unit}</b></div>
          <input type="range" min="${min}" max="${max}" step="${step}" value="${val}" data-env="${key}">
        </div>`;
      el.innerHTML = head('环境', 'ENVIRONMENT') +
        row('photoperiod', '光周期', 0, 24, 0.5, state.env.photoperiod, ' h') +
        row('roomTemp', '室温', 14, 34, 0.5, state.env.roomTemp, ' ℃') +
        row('kh', '碳酸盐硬度', 0, 12, 0.5, state.env.kh.toFixed(1), ' dKH') +
        row('salinity', '盐度', 0, 35, 1, state.env.salinity, ' ‰') +
        row('volume', '水体体积', 1, 10, 0.5, state.env.volume, ' L') +
        `<div class="hs-top" style="margin-top:2px"><span>底质</span></div>
         <div class="substrate-row">
           <button data-sub="0" class="${state.env.substrate === 0 ? 'on' : ''}">砂</button>
           <button data-sub="1" class="${state.env.substrate === 1 ? 'on' : ''}">泥</button>
           <button data-sub="2" class="${state.env.substrate === 2 ? 'on' : ''}">石</button>
         </div>`;
      el.querySelectorAll('[data-env]').forEach(inp => {
        inp.addEventListener('input', () => {
          const k = inp.dataset.env;
          const v = parseFloat(inp.value);
          const out = el.querySelector(`[data-out="${k}"]`);
          const units = { photoperiod: ' h', roomTemp: ' ℃', kh: ' dKH', salinity: ' ‰', volume: ' L' };
          if (out) out.textContent = (k === 'kh' ? v.toFixed(1) : v) + units[k];
          E.apply(engine, { type: 'env', key: k, value: v });
        });
      });
      el.querySelectorAll('[data-sub]').forEach(b => {
        b.onclick = () => {
          el.querySelectorAll('[data-sub]').forEach(x => x.classList.remove('on'));
          b.classList.add('on');
          state.env.substrate = +b.dataset.sub;
          toast('底质已更换');
        };
      });
    }

    const close = el.querySelector('.inst-close');
      if (close) close.addEventListener('click', () => {
        closeInstrument();
        document.querySelectorAll('.tool').forEach(b => b.classList.remove('active'));
        APP.tool = null;
        APP.lens = false;
        document.body.classList.remove('lens-on');
      });
    placeInstrument(el);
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
      if (APP.tool === 'probe') openInstrument('probe');
    }
  }

  function bindDial(el, opt) {
    const track = el.querySelector('[data-dial]');
    const fill = el.querySelector('.dial-fill');
    const knob = el.querySelector('.dial-knob');
    const val = el.querySelector('[data-val]');
    const hint = el.querySelector('[data-hint]');
    let v = opt.value;

    const render = () => {
      const t = (v - opt.min) / (opt.max - opt.min);
      fill.style.height = (t * 100) + '%';
      knob.style.bottom = (t * 100) + '%';
      val.innerHTML = opt.fmt(v) + '<i>' + (opt.unit || '') + '</i>';
      if (hint) hint.textContent = opt.hint;
    };
    render();

    const fromEvent = e => {
      const r = track.getBoundingClientRect();
      const t = 1 - (e.clientY - r.top) / r.height;
      v = opt.min + Math.max(0, Math.min(1, t)) * (opt.max - opt.min);
      render();
      opt.onInput(v);
    };
    let down = false;
    track.addEventListener('pointerdown', e => {
      down = true; track.setPointerCapture(e.pointerId); fromEvent(e);
    });
    track.addEventListener('pointermove', e => { if (down) fromEvent(e); });
    track.addEventListener('pointerup', () => { down = false; });
    track.addEventListener('pointercancel', () => { down = false; });
  }

  function renderSpeciesList(host) {
    const list = [
      ['chlorella', 'flora'], ['ceratophyllum', 'flora'], ['moss', 'flora'],
      ['shrimp', 'fauna'], ['snail', 'fauna'], ['fish', 'fauna'],
      ['microcystis', 'flora'], ['applesnail', 'fauna']
    ];
    host.innerHTML = list.map(([id]) => {
      const sp = SP[id];
      const n = sp.kind === 'fauna'
        ? state.animals.filter(a => a.sp === id).length
        : (state.flora[id] ? state.flora[id].toFixed(1) : '—');
      return `<div class="species-row">
        <div class="nm">${sp.name}<small>${sp.latin}</small></div>
        <div class="ct">${n}</div>
        <button class="mini" data-add="${id}">+</button>
        <button class="mini" data-del="${id}">−</button>
      </div>`;
    }).join('');

    host.querySelectorAll('[data-add]').forEach(b => {
      b.onclick = () => {
        const id = b.dataset.add, sp = SP[id];
        if (sp.kind === 'fauna') E.apply(engine, { type: 'animal', id, n: 1 });
        else E.apply(engine, { type: 'flora', id, amount: sp.seedC * 0.5 });
        renderSpeciesList(host);
        toast('放入 ' + sp.name);
      };
    });
    host.querySelectorAll('[data-del]').forEach(b => {
      b.onclick = () => {
        const id = b.dataset.del, sp = SP[id];
        if (sp.kind === 'fauna') {
          const a = state.animals.find(x => x.sp === id);
          if (a) E.apply(engine, { type: 'remove', uid: a.uid });
        } else {
          delete state.flora[id];
          if (state.scape) state.scape = state.scape.filter(p => p.id !== id);
        }
        renderSpeciesList(host);
        toast('捞出 ' + sp.name);
      };
    });
  }

  /* ---------------- 探针 / 点击 ---------------- */
  function onCanvasPointer(e) {
    APP.pointer.x = e.clientX; APP.pointer.y = e.clientY;
    if (APP.review || free?.draft) return;
    if (APP.tool === 'feed') {
      if (state.env.lid > .5) return toast('先开瓶，再投食。');
      const L = R.layout, p = R.toScreen(L.cx,L.waterY), scale = R.scale*R.view.cam.z;
      const x = (e.clientX-p.x)/scale, y = (e.clientY-p.y)/scale;
      if (Math.abs(x)>L.halfW-9 || y<0 || y>L.subY-L.waterY || e.button!==0) return;
      E.apply(engine,{type:'feed',amount:.15});
      engine.logs.at(-1).text='定点投食 · 0.15 mgC/L';
      ECO.life.feedAt(x); ECO.sound.drop();
      toast('投下一小撮 · 瓶中余粮 '+state.pools.feed.toFixed(2)+' mgC/L');
    } else if (APP.tool === 'probe') {
      showProbe(e.clientX, e.clientY);
    } else if (APP.tool === 'drop') {
      E.apply(engine, { type: 'nutrient', n: 0.12, p: 0.015 });
      toast('滴入一滴营养液');
    }
  }

  function showProbe(x, y) {
    if (!probeEl) {
      probeEl = document.createElement('div');
      probeEl.className = 'instrument probe-card';
      probeEl.style.width = 'calc(196px * var(--s))';
      probeEl.style.left = '0px';
      probeEl.style.top = '0px';
      probeEl.style.display = 'none';
      document.body.appendChild(probeEl);
      probeEl.addEventListener('click', ev => {
        if (ev.target.closest('.probe-x')) hideProbe();
      });
    }
    const w = state.water;
    const nh3 = ECO.chem.nh3Fraction(w.ph, w.temp) * w.nh4;
    const hour = (state.t / 3600) % 24;
    probeEl.innerHTML = `
      <div class="inst-head"><b>此刻读数</b><span>${pad2(hour)}:${pad2((hour % 1) * 60)}</span><button class="probe-x" title="关闭">×</button></div>
      <div class="probe-body">
        <div><span>溶氧</span><b>${w.o2.toFixed(2)}</b> mg/L</div>
        <div><span>酸碱</span><b>${w.ph.toFixed(2)}</b> pH</div>
        <div><span>水温</span><b>${w.temp.toFixed(1)}</b> ℃</div>
        <div><span>氨氮</span><b>${w.nh4.toFixed(3)}</b> mg/L</div>
        <div><span>游离氨</span><b>${nh3.toFixed(3)}</b> mg/L</div>
        <div><span>硝酸盐</span><b>${w.no3.toFixed(2)}</b> mg/L</div>
        <div><span>浊度</span><b>${w.turb.toFixed(1)}</b></div>
      </div>`;
    const bw = probeEl.offsetWidth || 196;
    probeEl.style.left = Math.max(10, Math.min(window.innerWidth - bw - 14, x + 22)) + 'px';
    probeEl.style.top = Math.max(10, Math.min(window.innerHeight - 214, y - 40)) + 'px';
    probeEl.style.display = 'block';
    APP.probePinned = true;
    if (probeHideTimer) clearTimeout(probeHideTimer);
    probeHideTimer = setTimeout(hideProbe, 9000);
  }

  function hideProbe() {
    if (probeHideTimer) { clearTimeout(probeHideTimer); probeHideTimer = null; }
    if (probeEl) probeEl.style.display = 'none';
    APP.probePinned = false;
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
      px = e.clientX; py = e.clientY; rw = r.width; rh = r.height;
    });
    rz.addEventListener('pointermove', e => {
      if (!resizing) return;
      const w = Math.max(260, Math.min(window.innerWidth - 16, rw + (e.clientX - px)));
      const h = Math.max(170, Math.min(window.innerHeight - 16, rh + (e.clientY - py)));
      floatEl.style.width = w + 'px';
      cv.style.height = Math.max(96, h - 92) + 'px';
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

    return floatEl;
  }

  function toggleFloatChart(show) {
    const el = ensureFloatChart();
    const on = show == null ? el.style.display !== 'block' : !!show;
    el.style.display = on ? 'block' : 'none';
    try { localStorage.setItem('eco.floatchart', on ? '1' : '0'); } catch (err) { /* ignore */ }
    if (on) {
      requestAnimationFrame(() => {
        drawChart(el.querySelector('.fc-canvas'));
        renderChartLegend(el.querySelector('.fc-legend'));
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
    CHART.hoverT=null;
    if(APP.panel==='note') renderNotebook();
    if(APP.panel==='data') renderData(true);
    if(APP.panel==='journal') renderJournal();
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
        hideProbe();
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
        if (tool === 'feed') {
          closeInstrument();
          toast(state.env.lid>.5?'先开瓶，再点水中投食。':'点水中撒一小撮饲料 · 再点投食收起');
          return;
        }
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
      $('notebook').classList.add('open');
      $('hud').classList.add('dim');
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
    pages.innerHTML='<button data-page="note">趋势</button><button data-page="data">数据</button><button data-page="journal">自然日记</button><button data-page="model">模型</button>';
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
    resetBtn.className = 'reset-btn';
    resetBtn.id = 'resetBtn';
    resetBtn.title = '重置：倒空瓶子，回到新手教程';
    resetBtn.innerHTML = '<svg viewBox="0 0 24 24"><path d="M4.5 10a7.5 7.5 0 1 1 2 5.2"/><path d="M4.5 4.2V10h5.8"/></svg>';
    document.body.appendChild(resetBtn);
    resetBtn.addEventListener('click', () => {
      confirmReset();
    });

    document.addEventListener('click', e => {
      const b = e.target.closest('[data-chart]');
      if (!b) return;
      const act = b.dataset.chart;
      if (act === 'expand') { openChartModal(); return; }
      const view = chartView();
      if (!view) return;
      if (act === 'reset') {
        CHART.zoom = null;
        CHART.hoverT = null;
      } else if (act === 'all') {
        CHART.zoom = { span: view.f1 - view.f0, end: view.f1 };
        CHART.hoverT = null;
      } else {
        const span = view.t1 - view.t0;
        const full = view.f1 - view.f0;
        const ns = Math.max(1800, Math.min(full, span * (act === 'zoomin' ? 0.6 : 1.67)));
        CHART.zoom = { span: ns, end: view.t1 };
      }
      drawChart(document.getElementById('nbChart'));
      const mc = document.getElementById('chartModalCanvas');
      if (mc) drawChart(mc);
    });

    const cv = $('scene');
    cv.addEventListener('pointerdown', onCanvasPointer);
    cv.addEventListener('pointermove', e => {
      APP.pointer.x = e.clientX; APP.pointer.y = e.clientY;
      if (APP.tool === 'probe') {
        const now = performance.now();
        if (now - probeMoveAcc > 70) { probeMoveAcc = now; showProbe(e.clientX, e.clientY); }
      }
    });
    cv.addEventListener('pointerleave', () => { if (APP.tool === 'probe') hideProbe(); });

    window.addEventListener('keydown', e => {
      if(e.key==='Escape'&&$('chartModal')?.classList.contains('show')) { $('chartModal').classList.remove('show');e.stopImmediatePropagation();return; }
      if (trial || free?.draft || e.target.matches?.('input,textarea,select')) return;
      if(APP.review && (e.code==='Space'||/^[1-6]$/.test(e.key))) {e.preventDefault();clearReview();return;}
      if (free && e.code === 'Space' && e.target.closest?.('button')) return;
      if (e.code==='Space'||/^[1-6]$/.test(e.key)) endDawn();
      if (e.key === 'Escape') hideProbe();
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
    const point=reading(st);
    for(const series of CHART_SERIES) document.querySelectorAll(`[data-series="${series.id}"] b`).forEach(b=>b.textContent=chartValue(series,point));
  }
  function renderNotebook() {
    const body=$('nbBody');
    body.innerHTML=`<div class="nb-day" id="noteTop"></div><div id="noteSummary"></div>
      <div class="chart-bar">
        <span class="chart-title">多指标趋势</span>
        <button data-chart="zoomout" title="缩小时间范围">−</button>
        <button data-chart="zoomin" title="放大时间范围">＋</button>
        <button data-chart="reset" title="重置视角">复位</button>
        <button data-chart="all" title="显示全部历史">全部</button>
        <button data-chart="expand" title="放大到全屏">⤢</button>
      </div>
      <canvas class="nb-chart" id="nbChart"></canvas>
      <div class="chart-legend" id="nbLegend"></div>
      <div class="chart-hint">点图例开关曲线 · 灰底为夜间（18–6 时） · 虚线为警戒值<br>溶氧低于 3 mg/L，游离氨高于 50 µg/L。辅助曲线单独缩放，只比较走势。</div>
      <p id="noteAnimals"></p><p id="noteChem"></p>
      <div style="display:flex;gap:8px;margin:14px 0" ${APP.review?'hidden':''}>
        ${APP.review?'回到现在后可建立分叉。':`<button class="ink-btn" id="pinBtn" style="flex:1">钉住此刻 · 分叉对照<small>${branch?'对照瓶溶氧见棕红虚线':'把现在复制成另一条历史，并排跑'}</small></button>
        ${branch?'<button class="ink-btn" id="dropBtn">收拢</button>':''}`}
      </div><div id="noteLog"></div>`;
    if($('pinBtn')) $('pinBtn').onclick=pinBranch;
    if($('dropBtn')) $('dropBtn').onclick=dropBranch;
    bindChartCanvas($('nbChart')); drawChart($('nbChart')); renderChartLegend($('nbLegend')); updateNote();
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
      rb.addEventListener('click', () => { location.href = location.pathname + '?reset=1'; });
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
    hoverT: null,
    drag: null
  };

  function chartView() {
    const hist = historyView();
    if (!hist || hist.length < 2) return null;
    const f0 = hist[0].t, f1 = hist[hist.length - 1].t;
    const full = f1-f0;
    if(full<=0) return null;
    // 默认只显示最近 3 天：历史很长时整段塞进小图会把线压瘪
    let span = Math.min(full, 3 * 86400), end = f1;
    if (CHART.zoom) {
      span = Math.min(full,Math.max(1800,CHART.zoom.span));
      end = Math.min(f1, Math.max(f0 + span, CHART.zoom.end));
    }
    return { t0: end - span, t1: end, f0, f1 };
  }

  function chartValue(s, d) {
    const v = s.get(d);
    return s.fmt ? s.fmt(v) : v.toFixed(2);
  }

  function drawChart(cv) {
    if (!cv) return;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = cv.clientWidth, h = cv.clientHeight;
    if (!w || !h) return;
    if (cv.width !== Math.round(w * dpr)) cv.width = Math.round(w * dpr);
    if (cv.height !== Math.round(h * dpr)) cv.height = Math.round(h * dpr);
    const c = cv.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, h);

    const view = chartView();
    if (!view) {
      c.fillStyle='#665336';c.font='13px sans-serif';c.textAlign='center';
      c.fillText('等待下一次采样 · 每 10 模拟分钟记录一次',w/2,h/2,w-15);return;
    }
    const hist=historyView(), pts=hist.filter(d=>d.t>=view.t0 && d.t<=view.t1);
    const bh=branch && CHART.visible.o2 ? branch.engine.hist.filter(d=>d.t>=view.t0&&d.t<=view.t1) : null;
    const oxygenMax=Math.ceil(Math.max(12,...pts.map(d=>d.o2),...(bh||[]).map(d=>d.o2))/4)*4;
    const ammoniaMax=Math.ceil(Math.max(150,...pts.map(d=>d.nh3*1000))/50)*50;
    const padL = 40, padR = 46, padT = 22, padB = 28;
    const pw = Math.max(10, w - padL - padR);
    const ph = Math.max(10, h - padT - padB);
    const X = t => padL + (t - view.t0) / (view.t1 - view.t0) * pw;

    c.font = '11px Georgia, serif';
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
      c.fillText(String(oxygenMax*(1-i/4)), padL - 5, y);
    }
    c.textAlign = 'left';
    for (let i = 0; i <= 4; i++) {
      const y = padT + ph * i / 4;
      c.fillStyle = 'rgba(150,90,50,.66)';
      c.fillText(String(ammoniaMax*(1-i/4)), padL + pw + 5, y);
    }
    c.textAlign = 'left';
    c.fillStyle = 'rgba(63,107,92,.95)';
    c.fillText('溶氧 mg/L', padL, padT - 8);
    c.textAlign = 'right';
    c.fillStyle = 'rgba(168,100,46,.95)';
    c.fillText('游离氨 µg/L', padL + pw, padT - 8);

    c.textAlign = 'center';
    c.fillStyle = 'rgba(80,60,35,.62)';
    for (let i = 0; i <= 4; i++) {
      const t = view.t0 + (view.t1 - view.t0) * i / 4;
      if(pw<220 && i%2) continue;
      c.fillText((view.t1-view.t0>=86400?'D'+(Math.floor(t/86400)+1)+' ':'')+stamp(t).slice(-5), X(t), padT + ph + 13);
    }

    const clipPlot = () => {
      c.save();
      c.beginPath();
      c.rect(padL, padT - 1, pw, ph + 2);
      c.clip();
    };

    c.lineJoin = 'round';
    for (const s of CHART_SERIES) {
      if (!CHART.visible[s.id]) continue;
      if (pts.length < 2) continue;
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
      }
      const Y = v => padT + ph - (Math.max(lo, Math.min(hi, v)) - lo) / (hi - lo) * ph;
      clipPlot();
      c.beginPath();
      pts.forEach((d, i) => {
        const x = X(d.t), y = Y(s.get(d));
        if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
      });
      c.strokeStyle = s.color;
      c.lineWidth = s.axis === 'aux' ? 1.1 : 1.7;
      if (s.axis === 'aux') c.setLineDash([4, 3]);
      c.stroke();
      c.setLineDash([]);
      if (s.id === 'o2') {
        c.lineTo(X(pts[pts.length - 1].t), padT + ph);
        c.lineTo(X(pts[0].t), padT + ph);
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

    if (CHART.hoverT != null && CHART.hoverT >= view.t0 && CHART.hoverT <= view.t1 && pts.length) {
      let best = pts[0];
      let bd = Infinity;
      for (const d of pts) {
        const dd = Math.abs(d.t - CHART.hoverT);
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
      const bw = 138, bh2 = 12 + rows.length * 13;
      let bx = hx + 10;
      if (bx + bw > padL + pw) bx = hx - bw - 10;
      bx=Math.max(1,Math.min(w-bw-1,bx));
      const by = padT + 4;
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
        c.fillText(row[0], bx + 7, by + 9 + i * 13);
        if (row[1]) {
          c.textAlign = 'right';
          c.fillText(row[1], bx + bw - 7, by + 9 + i * 13);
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
        renderChartLegend($('nbLegend'));
        const mc = document.getElementById('chartModalCanvas');
        if (mc) { drawChart(mc); renderChartLegend(document.getElementById('chartModalLegend')); }
        drawChart(document.getElementById('nbChart'));
      });
    });
  }

  function bindChartCanvas(cv) {
    if (!cv || cv._cb) return;
    cv._cb = true;
    const fraction=(e,r)=>Math.max(0,Math.min(1,(e.clientX-r.left-40)/Math.max(1,r.width-86)));

    cv.addEventListener('wheel', e => {
      const view = chartView();
      if (!view) return;
      e.preventDefault();
      const r = cv.getBoundingClientRect();
      const f = fraction(e,r);
      const at = view.t0 + (view.t1 - view.t0) * f;
      const span = view.t1 - view.t0;
      const factor = e.deltaY > 0 ? 1.4 : 1 / 1.4;
      const full = view.f1 - view.f0;
      const ns = Math.max(1800, Math.min(full, span * factor));
      const end = at + ns * (1 - f);
      CHART.zoom = { span: ns, end };
      drawChart(cv);
    }, { passive: false });

    cv.addEventListener('pointerdown', e => {
      const view = chartView();
      if (!view) return;
      CHART.drag = { x: e.clientX, end: view.t1, span: view.t1 - view.t0 };
      CHART.hoverT=view.t0+fraction(e,cv.getBoundingClientRect())*(view.t1-view.t0);drawChart(cv);
      try { cv.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    });
    cv.addEventListener('pointermove', e => {
      const view = chartView();
      if (!view) return;
      const r = cv.getBoundingClientRect();
      if (CHART.drag) {
        const dx = e.clientX - CHART.drag.x;
        const per = CHART.drag.span / Math.max(1, r.width-86);
        const end = Math.min(view.f1, Math.max(view.f0 + CHART.drag.span, CHART.drag.end - dx * per));
        CHART.zoom = { span: CHART.drag.span, end };
      } else {
        const f = fraction(e,r);
        CHART.hoverT = view.t0 + (view.t1 - view.t0) * f;
      }
      drawChart(cv);
    });
    const stop = () => { CHART.drag = null; };
    cv.addEventListener('pointerup', stop);
    cv.addEventListener('pointercancel', stop);
    cv.addEventListener('pointerleave', () => { CHART.hoverT = null; drawChart(cv); });
    cv.addEventListener('dblclick', () => { CHART.zoom = null; CHART.hoverT = null; drawChart(cv); });
  }

  function openChartModal() {
    let m = document.getElementById('chartModal');
    if (!m) {
      m = document.createElement('div');
      m.id = 'chartModal';
      m.className = 'chart-modal';
      m.innerHTML = '<div class="cm-head"><span>多指标趋势</span><button class="cm-x" title="关闭">×</button></div>' +
        '<canvas id="chartModalCanvas"></canvas>' +
        '<div class="chart-legend" id="chartModalLegend"></div>' +
        '<div class="cm-note">滚轮缩放 · 拖动平移 · 双击复位 · 点图例切换指标</div>';
      document.body.appendChild(m);
      m.querySelector('.cm-x').addEventListener('click', () => m.classList.remove('show'));
      bindChartCanvas(m.querySelector('canvas'));
    }
    m.classList.add('show');
    const cv = m.querySelector('canvas');
    requestAnimationFrame(() => {
      drawChart(cv);
      renderChartLegend(document.getElementById('chartModalLegend'));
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
      location.href = location.pathname + '?reset=1';
    });
    m.addEventListener('click', e => { if (e.target === m) m.remove(); });
  }

  ECO.app = {
    toast, sealBottle,
    get state() { return state; },
    get engine() { return engine; },
    get tool() { return APP.tool; },
    get lens() { return APP.lens; },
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
