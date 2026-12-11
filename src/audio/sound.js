/*
 * 声景：全部程序化合成，无外部音频素材
 * 气泡 = 光合强度 / 低频底噪 = 浊度 / 心跳 = 缺氧 / 点击与封口 = 交互反馈
 */
(function (root) {
  'use strict';
  const ECO = root.ECO || (root.ECO = {});

  let ctx = null, master = null, bedGain = null, padGain = null;
  let enabled = false, ready = false;
  let bubbleAcc = 0, heartAcc = 0, heartFlip = 0;
  let noiseBuf = null;

  function makeNoise(seconds) {
    const n = Math.floor(ctx.sampleRate * seconds);
    const buf = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < n; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      d[i] = last * 3.2;
    }
    return buf;
  }

  function ensure() {
    if (ctx) return ctx;
    const AC = root.AudioContext || root.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.0;
    master.connect(ctx.destination);

    // 房间底噪
    noiseBuf = makeNoise(2);
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 420;
    bedGain = ctx.createGain();
    bedGain.gain.value = 0.05;
    src.connect(lp).connect(bedGain).connect(master);
    src.start();

    // 水下低频垫
    padGain = ctx.createGain();
    padGain.gain.value = 0.0;
    padGain.connect(master);
    [55, 82.4, 110].forEach((f, i) => {
      const o = ctx.createOscillator();
      o.type = i === 2 ? 'triangle' : 'sine';
      o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.value = [0.5, 0.3, 0.12][i];
      o.connect(g).connect(padGain);
      o.start();
    });

    ready = true;
    return ctx;
  }

  function start() {
    if (!ensure()) return false;
    if (ctx.state === 'suspended') ctx.resume();
    enabled = true;
    master.gain.cancelScheduledValues(ctx.currentTime);
    master.gain.setTargetAtTime(0.5, ctx.currentTime, 0.6);
    return true;
  }

  function stop() {
    enabled = false;
    if (ctx && master) {
      master.gain.cancelScheduledValues(ctx.currentTime);
      master.gain.setTargetAtTime(0.0, ctx.currentTime, 0.3);
    }
  }

  function toggle() {
    if (enabled) { stop(); return false; }
    return start();
  }

  /* 单个气泡：短促的上滑正弦 */
  function bubble(strength) {
    if (!enabled || !ctx) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    const f0 = 260 + Math.random() * 380;
    o.type = 'sine';
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f0 * 2.6, t + 0.055);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.05 * strength, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.09 + Math.random() * 0.06);
    o.connect(g).connect(master);
    o.start(t);
    o.stop(t + 0.2);
  }

  /* 心跳：缺氧时两声低鼓 */
  function beat(strength) {
    if (!enabled || !ctx) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(58, t);
    o.frequency.exponentialRampToValueAtTime(38, t + 0.16);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.16 * strength, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.22);
    o.connect(g).connect(master);
    o.start(t);
    o.stop(t + 0.3);
  }

  function tone(freq, dur, gain, type) {
    if (!enabled || !ctx) return;
    const t = ctx.currentTime;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.006);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(master);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  function click() { tone(760 + Math.random() * 120, 0.045, 0.035, 'triangle'); }
  function seal() {
    if (!enabled || !ctx) return;
    // 火漆压下去：低频闷响 + 纸摩擦
    tone(120, 0.22, 0.18, 'sine');
    const t = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 900;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.09, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    src.connect(bp).connect(g).connect(master);
    src.start(t);
    src.stop(t + 0.25);
  }
  function drop() { tone(520, 0.12, 0.06, 'sine'); setTimeout(() => tone(720, 0.1, 0.04, 'sine'), 70); }
  function alarm() { tone(220, 0.5, 0.12, 'sine'); }

  /*
   * 每帧驱动：
   *  - 气泡密度 ~ 光合作用（灯 × 水草量 × 白天）
   *  - 水下垫音量 ~ 浊度
   *  - 心跳 ~ 溶氧（越低越快越重）
   */
  function update(state, dt) {
    if (!enabled || !ctx || !state) return;
    dt = Math.min(0.1, dt || 0.016);

    let light = state.env.lamp;
    if (!state.env.alwaysOn) {
      const hour = (state.t / 3600) % 24;
      light *= Math.max(0, Math.sin((hour - 6) / 12 * Math.PI));
    }
    const plants = state.flora.ceratophyllum || 0;
    const algae = (() => {
      let a = 0;
      for (const k in state.flora) {
        const sp = ECO.params.SPECIES[k];
        if (sp && sp.sub === 'algae') a += state.flora[k];
      }
      return a;
    })();

    const photo = light * (plants * 0.02 + algae * 0.06);
    bubbleAcc += photo * 2.4 * dt;
    while (bubbleAcc > 1) { bubbleAcc -= 1; bubble(0.6 + Math.random() * 0.6); }

    if (bedGain) {
      const turb = Math.min(1, (state.water.turb || 0) / 8);
      bedGain.gain.setTargetAtTime(0.04 + turb * 0.05, ctx.currentTime, 0.8);
    }
    if (padGain) {
      const low = Math.max(0, 1 - (state.water.o2 || 0) / 5);
      padGain.gain.setTargetAtTime(0.03 + low * 0.09, ctx.currentTime, 1.2);
    }

    const o2 = state.water.o2 || 8;
    if (o2 < 4.5) {
      const severity = Math.min(1, (4.5 - o2) / 3);
      heartAcc += dt * (0.9 + severity * 1.6);
      if (heartAcc > 1) {
        heartAcc = 0;
        beat(0.5 + severity * 0.8);
        if (!heartFlip) {
          heartFlip = 1;
          setTimeout(() => beat(0.35 + severity * 0.6), 190);
        }
        heartFlip = 0;
      }
    }
  }

  ECO.sound = {
    start, stop, toggle, update, click, seal, drop, alarm, bubble,
    get enabled() { return enabled; },
    get ready() { return ready; }
  };
})(typeof window !== 'undefined' ? window : globalThis);
