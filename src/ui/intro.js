/*
 * 开场《第 0 天》· 四幕版 + 开始界面
 *
 * Ⅰ 雨夜     微距雨窗 → 三次"曝光"（空房 / 背影 / 侧脸）
 * Ⅱ 灯       暖灯特写 → 跳一下 → 熄灭 → 冷光接管 → 后拉，瓶子才进画
 * Ⅲ 瓶       残影 → 影子晚走 → 软木塞 → 记录卡（逐字写出）→ 不破的气泡 → 火漆印
 * Ⅳ 落版     小标题退场 → 空拍 → 大标题砸入左上 → 菜单逐条入场
 *
 * 人物全部静止，只由光"显影"；唯一的"动作"是菜单前景剪影的 2 帧呼吸。
 * 调试：?intro 强制播；?intro=3.2 冻结；?no-intro 跳过（?shot / ?ui= / ?demo 同样跳过）
 */
(function (root) {
  'use strict';
  const ECO = root.ECO || (root.ECO = {});
  const P = new URLSearchParams(root.location ? root.location.search : '');
  const INTRO_RAW = P.get('intro');
  const FREEZE = (INTRO_RAW != null && INTRO_RAW !== '') ? Math.max(0, parseFloat(INTRO_RAW) || 0) : null;

  const clamp01 = v => v < 0 ? 0 : (v > 1 ? 1 : v);
  const lerp = (a, b, t) => a + (b - a) * t;
  const smooth = t => { t = clamp01(t); return t * t * (3 - 2 * t); };
  const easeOut = t => 1 - Math.pow(1 - clamp01(t), 3);
  const easeInOut = t => {
    t = clamp01(t);
    return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
  };
  const seg = (t, a, b) => clamp01((t - a) / (b - a));

  /* ---------------- 时间轴 ---------------- */
  const TL = {
    // 三次"云隙月光"：微距雨窗 ⇄ 房间，用 0.28–0.5s 的交叉溶解过渡，没有硬切
    roomIn: 6.90,
    lampIn0: 6.90, lampIn1: 8.15,
    flick: 8.28,
    die0: 8.38, die1: 8.75,
    // 第三幕：后拉与显影同时进行（9.5 起拉，10.0 起显影，11.2 同时到位）
    cold0: 8.40, cold1: 9.70,
    pull0: 9.50, pull1: 11.20,
    ghost0: 10.00, ghost1: 11.20,
    ghostOut0: 11.80, ghostOut1: 12.70,
    shadowOut0: 12.50, shadowOut1: 13.25,
    cork0: 12.20, cork1: 12.80,
    card0: 12.70, card1: 13.40,
    strike0: 13.30, strike1: 13.80,
    bubble0: 14.00, bubble1: 15.10,
    wax0: 14.90, wax1: 15.50,
    smallTitle0: 15.20, smallTitle1: 15.90, smallTitleOut1: 16.70,
    hit0: 17.10, hit1: 17.95,
    menu0: 18.30, menuEnd: 19.70,
    end: 20.30
  };

  /* ---------------- 相机 ---------------- */
  const CAM = {
    wide: { z: 1.0, x: 800, y: 450 },
    lamp: { z: 1.45, x: 1096, y: 205 },
    mid: { z: 2.15, x: 520, y: 300 },
    menu: { z: 1.04, x: 790, y: 440 }
  };
  function windowCam(t) {
    const p = clamp01(t / TL.roomIn);
    return { z: lerp(3.50, 3.65, p), x: lerp(133, 146, p), y: 500 };
  }

  /* ---------------- 素材 ---------------- */
  const SRC = {
    flash2: 'src/assets/figure-flash2.png',
    flash3: 'src/assets/figure-flash3.png',
    menu: 'src/assets/figure-menu.png',
    menu2: 'src/assets/figure-menu2.png',
    ghost: 'src/assets/intro-figure-01.png'
  };
  const IMG = {};
  function loadAssets() {
    for (const k in SRC) {
      if (IMG[k]) continue;
      const im = new Image();
      im.src = SRC[k];
      IMG[k] = im;
    }
  }
  const ready = k => IMG[k] && IMG[k].complete && IMG[k].naturalWidth;
  const drawFig = (c, k, x, top, h, alpha, blur) => {
    if (alpha <= 0.01 || !ready(k)) return;
    const im = IMG[k];
    const w = h * im.naturalWidth / im.naturalHeight;
    c.save();
    c.globalAlpha = alpha;
    if (blur) c.filter = 'blur(' + blur + 'px)';
    c.drawImage(im, x - w / 2, top, w, h);
    c.filter = 'none';
    c.restore();
  };

  // 带下沿渐隐的剪影：源图的底边是画布切平的直线，直接贴会像"半身悬空"，
  // 先合成到离屏画布、把下沿擦成渐变，再贴上屏。
  let figCv = null, figCtx = null;
  const drawFigMasked = (c, k, x, top, h, alpha, blur) => {
    if (alpha <= 0.01 || !ready(k)) return;
    const im = IMG[k];
    const w = h * im.naturalWidth / im.naturalHeight;
    const dpr = Math.min(2, root.devicePixelRatio || 1);
    const BW = Math.max(1, Math.ceil(w * dpr)), BH = Math.max(1, Math.ceil(h * dpr));
    if (!figCv) {
      figCv = root.document.createElement('canvas');
      figCtx = figCv.getContext('2d');
    }
    if (figCv.width !== BW || figCv.height !== BH) {
      figCv.width = BW;
      figCv.height = BH;
    }
    figCtx.setTransform(1, 0, 0, 1, 0, 0);
    figCtx.clearRect(0, 0, BW, BH);
    figCtx.drawImage(im, 0, 0, BW, BH);
    figCtx.globalCompositeOperation = 'destination-out';
    const mg = figCtx.createLinearGradient(0, BH * 0.44, 0, BH * 0.92);
    mg.addColorStop(0, 'rgba(0,0,0,0)');
    mg.addColorStop(0.55, 'rgba(0,0,0,0.55)');
    mg.addColorStop(1, 'rgba(0,0,0,1)');
    figCtx.fillStyle = mg;
    figCtx.fillRect(0, 0, BW, BH);
    figCtx.globalCompositeOperation = 'source-over';

    c.save();
    c.globalAlpha = alpha;
    if (blur) c.filter = 'blur(' + blur + 'px)';
    c.drawImage(figCv, x - w / 2, top, w, h);
    c.filter = 'none';
    c.restore();
  };

  /* ---------------- 雨滴（微距雨窗用，程序化） ---------------- */
  const drops = [];
  const streaks = [];
  let seed = 20261212;
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  function buildRain() {
    if (drops.length) return;
    for (let i = 0; i < 46; i++) {
      drops.push({
        x: rnd(), y: rnd(), r: 1.2 + rnd() * 4.2,
        v: 0.008 + rnd() * 0.05, w: 0.4 + rnd() * 1.4, ph: rnd() * 6.28
      });
    }
    for (let i = 0; i < 90; i++) {
      streaks.push({ x: rnd(), y: rnd(), l: 0.03 + rnd() * 0.09, v: 0.16 + rnd() * 0.5 });
    }
  }

  /* ---------------- 灯 / 冷光 / 曝光 ---------------- */
  function warmAt(t) {
    if (t < 1.0) return 0;
    if (t < TL.lampIn0) return 0;
    if (t < TL.lampIn1) return smooth(seg(t, TL.lampIn0, TL.lampIn1));
    if (t < TL.flick) {
      return clamp01(1 + Math.sin((t - TL.lampIn1) * 3.1) * 0.035);
    }
    if (t < TL.die0) return t < TL.flick + 0.06 ? 0.16 : 0.92;   // 跳一下（压短）
    const p = seg(t, TL.die0, TL.die1);
    return (1 - smooth(p)) * 0.9;
  }
  function coldAt(t) {
    if (t < TL.cold0) return 0;
    if (t < TL.cold1) return smooth(seg(t, TL.cold0, TL.cold1));
    return 1;
  }
  function revealAt(t) { return clamp01(warmAt(t) * 0.66 + coldAt(t) * 0.6); }
  // 三次"云隙月光"：a 开始溶解 → r0 房间完全显现 → r1 开始退去 → b 回到雨窗
  const GLIMPSES = [
    { a: 2.00, r0: 2.28, r1: 2.60, b: 3.05, amp: 0.52, cam: 'wide', fig: 0 },
    { a: 3.55, r0: 3.83, r1: 4.18, b: 4.70, amp: 0.70, cam: 'wide', fig: 1 },
    { a: 5.20, r0: 5.48, r1: 5.95, b: 6.50, amp: 0.90, cam: 'mid', fig: 2 }
  ];
  function glimpseAt(t) {
    for (const g of GLIMPSES) {
      if (t >= g.a && t <= g.b) {
        const mix = smooth(seg(t, g.a, g.r0)) * (1 - smooth(seg(t, g.r1, g.b)));
        return { g, mix };
      }
    }
    return null;
  }
  const glimpseMix = t => { const s = glimpseAt(t); return s ? s.mix : 0; };
  // 光要"先到"：比溶解早 0.08s 起、早 0.05s 收，避免主观上"光比镜头慢"
  const glimpseAmp = t => {
    const s = glimpseAt(t);
    if (!s) return 0;
    const g = s.g;
    // 光在画面完全显现之前就已经到位：房间是"在光里"亮起来的
    const rise = smooth(seg(t, g.a - 0.04, g.a + 0.12));
    const fall = 1 - smooth(seg(t, Math.max(g.r1 - 0.02, g.r0 + 0.05), g.b));
    return g.amp * rise * fall;
  };
  function cloudAt(t) {
    if (t < 9.9) return 0;
    const p = t - 9.9;
    return (Math.sin(p * 0.62) * 0.5 + Math.sin(p * 0.27 + 1.1) * 0.5) * 0.05;
  }
  // 大切换点用极短的暗场遮住（房间 → 台灯），比硬切自然
  function cutDip(t) {
    const d = Math.abs(t - TL.roomIn);
    return 0.26 * Math.max(0, 1 - d / 0.13);
  }
  function pullAt(t) { return easeInOut(seg(t, TL.pull0, TL.pull1)); }
  function blurAt(t) {
    if (t < TL.roomIn) return lerp(5.5, 0.35, glimpseMix(t));       // 雨窗 ⇄ 房间：焦点随溶解拉实
    if (t < TL.pull0) return 0.5;
    return lerp(0.5, 0, easeInOut(seg(t, TL.pull0, TL.pull1)));
  }

  /* ---------------- 人物 / 道具的时间函数 ---------------- */
  const ghostIn = t => clamp01(seg(t, TL.ghost0, TL.ghost1));
  const ghostOut = t => 1 - clamp01(seg(t, TL.ghostOut0, TL.ghostOut1));
  const shadowAlpha = t => clamp01(seg(t, TL.ghost0 + 0.2, TL.ghost1 + 0.2)) *
    (1 - clamp01(seg(t, TL.shadowOut0, TL.shadowOut1))) * 0.34;
  const figAlpha = t => { const s = glimpseAt(t); return s && s.g.fig ? s.mix : 0; };
  const menuFigAlpha = t => clamp01(seg(t, TL.menu0 + 0.1, TL.hit1 + 0.9)) * 0.92;

  const corkAlpha = t => clamp01(seg(t, TL.cork0, TL.cork1));
  const cardAlpha = t => clamp01(seg(t, TL.card0, TL.card1));
  const strikeAt = t => clamp01(seg(t, TL.strike0, TL.strike1)) *
    (1 - clamp01(seg(t, TL.strike1 + 0.4, TL.strike1 + 0.9)));
  function bubbleAt(t) {
    if (t < TL.bubble0) return null;
    const p = seg(t, TL.bubble0, TL.bubble1);
    if (p >= 1) return null;
    return { p, fade: 1 - clamp01(seg(t, TL.bubble1 - 0.5, TL.bubble1)) };
  }
  function waxAt(t) { return clamp01(seg(t, TL.wax0, TL.wax1)); }
  const smallTitleAlpha = t => clamp01(seg(t, TL.smallTitle0, TL.smallTitle1)) *
    (1 - clamp01(seg(t, TL.smallTitle1, TL.smallTitleOut1)));

  /* ---------------- 状态 ---------------- */
  let active = false;
  let t = 0;
  let last = 0;
  let raf = 0;
  let state = null;
  let onDone = null;
  let ctx = null;
  let hintEl = null;
  let titleEl = null;
  let menuEl = null;
  let menuOpen = false;
  let chosen = null;
  let cur = 0;
  let maskCv = null;
  let maskCtx = null;
  let shotCv = null;
  let shotCtx = null;
  let figMode = 0;   // 0=雨窗镜头 1=背影 2=侧脸（由 render 在画房间镜头前设置）
  let blackEl = null;
  let blackFlash = 0;   // 跳过时先黑屏再渐显开始界面

  function shouldPlay() {
    if (P.has('no-intro') || P.has('shot') || P.has('ui') || P.has('demo')) return false;
    return true;   // 开始界面本身就是入口：看过片子的回访者直接落到菜单
  }

  /* ---------------- 画在瓶之前 ---------------- */
  function beforeBottle(c) {
    if (!active) return;

    // 云隙月光里的硬边人影（只在房间镜头那一次绘制时出现）
    const a2 = figMode === 1 ? 1 : 0;
    if (a2 > 0.01) {
      c.save();
      // 亮底：让剪影有可"切"的背景
      c.globalCompositeOperation = 'lighter';
      const g2 = c.createRadialGradient(560, 400, 20, 560, 400, 380);
      g2.addColorStop(0, 'rgba(190,212,238,' + (0.34 * a2).toFixed(3) + ')');
      g2.addColorStop(1, 'rgba(170,196,226,0)');
      c.fillStyle = g2;
      c.fillRect(160, 20, 800, 780);
      c.globalCompositeOperation = 'source-over';
      drawFigMasked(c, 'flash2', 560, 282, 386, a2 * 0.97, 0);
      c.restore();
    }
    const a3 = figMode === 2 ? 1 : 0;
    if (a3 > 0.01) {
      c.save();
      c.globalCompositeOperation = 'lighter';
      const g3 = c.createRadialGradient(640, 360, 20, 640, 360, 520);
      g3.addColorStop(0, 'rgba(198,218,242,' + (0.40 * a3).toFixed(3) + ')');
      g3.addColorStop(1, 'rgba(176,200,230,0)');
      c.fillStyle = g3;
      c.fillRect(60, 0, 1160, 900);
      c.globalCompositeOperation = 'source-over';
      drawFigMasked(c, 'flash3', 520, 150, 620, a3 * 0.98, 0);
      c.restore();
    }

    // 残影 + 墙光 + 影子（第三幕）
    const ga = ghostIn(t) * ghostOut(t) * 0.78;
    const sa = shadowAlpha(t);
    if (ga > 0.01 || sa > 0.01) {
      const hx = 560, hy = 215 + 470 * 0.26;
      const glow = Math.max(ga, sa);
      c.save();
      c.globalCompositeOperation = 'lighter';
      const g = c.createRadialGradient(hx, hy, 10, hx, hy, 470 * 0.52);
      g.addColorStop(0, 'rgba(168,196,232,' + (0.16 * glow).toFixed(3) + ')');
      g.addColorStop(0.55, 'rgba(150,180,220,' + (0.07 * glow).toFixed(3) + ')');
      g.addColorStop(1, 'rgba(140,170,210,0)');
      c.fillStyle = g;
      c.fillRect(hx - 470, hy - 380, 940, 800);
      c.globalCompositeOperation = 'source-over';

      if (sa > 0.01 && ready('ghost')) {
        c.globalAlpha = sa;
        c.filter = 'blur(9px)';
        const im = IMG.ghost, w = 470 * im.naturalWidth / im.naturalHeight;
        c.drawImage(im, 560 - w / 2 + 10, 215 + 8, w, 470);
        c.filter = 'none';
      }
      if (ga > 0.01) drawFigMasked(c, 'ghost', 560, 215, 470, ga, 2.2);
      c.restore();
    }
  }

  /* ---------------- 画在场景之后（设计坐标） ---------------- */
  function drawCard(c) {
    const ka = cardAlpha(t);
    if (ka <= 0.01) return;
    c.save();
    c.globalAlpha = ka;
    c.translate(520, 772);
    c.rotate(-0.075);
    const w = 208, h = 124;
    c.fillStyle = 'rgba(0,0,0,0.28)';
    c.fillRect(-w / 2 + 5, -h / 2 + 7, w, h);
    const pg = c.createLinearGradient(0, -h / 2, 0, h / 2);
    pg.addColorStop(0, '#efe6d3');
    pg.addColorStop(1, '#ddd0b6');
    c.fillStyle = pg;
    c.fillRect(-w / 2, -h / 2, w, h);
    c.strokeStyle = 'rgba(120,98,62,0.45)';
    c.lineWidth = 1;
    c.strokeRect(-w / 2, -h / 2, w, h);

    // 标题行
    c.fillStyle = '#3a3125';
    c.textBaseline = 'middle';
    c.textAlign = 'left';
    c.font = '20px KaiTi, "STKaiti", serif';
    c.fillText('第 0 天', -w / 2 + 18, -h / 2 + 26);

    // 正文：逐字写出
    const body = '瓶已倒空，只剩水与砂。';
    const typed = body.slice(0, Math.round(clamp01(seg(t, TL.card0 + 0.25, TL.card0 + 0.85)) * body.length));
    c.font = '14px KaiTi, "STKaiti", serif';
    c.fillStyle = '#4a4034';
    c.fillText(typed, -w / 2 + 18, -h / 2 + 56);

    // 被划掉的一行
    const st = strikeAt(t);
    if (st > 0.01) {
      c.globalAlpha = ka * st;
      c.fillStyle = 'rgba(74,64,52,0.55)';
      c.font = '13px KaiTi, "STKaiti", serif';
      const line = '第 27 天 · 溶氧 0.0 · 全灭';
      c.fillText(line, -w / 2 + 18, -h / 2 + 82);
      const tw = c.measureText(line).width;
      c.strokeStyle = 'rgba(120,60,40,0.55)';
      c.beginPath();
      c.moveTo(-w / 2 + 16, -h / 2 + 82);
      c.lineTo(-w / 2 + 20 + tw, -h / 2 + 82);
      c.stroke();
    }

    // 火漆印
    const wa = waxAt(t);
    if (wa > 0.01) {
      c.globalAlpha = ka * wa;
      const wx = w / 2 - 34, wy = h / 2 - 26, r = 17 * (0.85 + 0.15 * wa);
      const wg = c.createRadialGradient(wx - r * 0.35, wy - r * 0.4, 1, wx, wy, r);
      wg.addColorStop(0, '#a83a2c');
      wg.addColorStop(0.6, '#7d251c');
      wg.addColorStop(1, '#4d130d');
      c.fillStyle = wg;
      c.beginPath();
      for (let i = 0; i <= 12; i++) {
        const ang = i / 12 * Math.PI * 2;
        const rr = r * (0.92 + 0.1 * Math.sin(ang * 3 + 1.2));
        const px = wx + Math.cos(ang) * rr, py = wy + Math.sin(ang) * rr;
        if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
      }
      c.closePath();
      c.fill();
      c.strokeStyle = 'rgba(255,190,160,0.28)';
      c.lineWidth = 1;
      c.stroke();
      c.fillStyle = 'rgba(255,210,190,0.30)';
      c.font = '11px KaiTi, serif';
      c.textAlign = 'center';
      c.fillText('封', wx, wy + 1);
    }
    c.restore();
  }

  function drawCork(c) {
    const ca = corkAlpha(t);
    if (ca <= 0.01) return;
    c.save();
    c.globalAlpha = ca;
    const cx = 1004, cy = 700;
    const bg = c.createLinearGradient(cx - 13, 0, cx + 13, 0);
    bg.addColorStop(0, '#6b4a2a');
    bg.addColorStop(0.45, '#c39a63');
    bg.addColorStop(1, '#5a3d22');
    c.fillStyle = bg;
    c.beginPath();
    c.moveTo(cx - 13, cy - 10);
    c.lineTo(cx + 13, cy - 10);
    c.lineTo(cx + 12, cy + 18);
    c.quadraticCurveTo(cx, cy + 26, cx - 12, cy + 18);
    c.closePath();
    c.fill();
    c.fillStyle = 'rgba(232,206,164,0.55)';
    c.beginPath();
    c.ellipse(cx, cy - 10, 13, 4.5, 0, 0, 6.28);
    c.fill();
    c.restore();
  }

  function drawBubble(c) {
    const b = bubbleAt(t);
    if (!b) return;
    c.save();
    const x = 790;
    const y = lerp(626, 306, b.p);
    c.globalAlpha = b.fade * 0.9;
    const rg = c.createRadialGradient(x - 1.4, y - 1.6, 0.4, x, y, 5.2);
    rg.addColorStop(0, 'rgba(240,248,255,0.95)');
    rg.addColorStop(0.55, 'rgba(200,222,240,0.35)');
    rg.addColorStop(1, 'rgba(160,190,215,0)');
    c.fillStyle = rg;
    c.beginPath();
    c.arc(x, y, 5.2, 0, 6.28);
    c.fill();
    c.strokeStyle = 'rgba(220,238,255,0.35)';
    c.lineWidth = 1;
    c.beginPath();
    c.arc(x, y, 5.2, 0, 6.28);
    c.stroke();
    c.restore();
  }

  // 开始界面左下角的前景剪影：C/D 两帧交叉淡化 = 极轻的"呼吸"
  // 注意：它画在"压暗之后"，否则黑剪影叠在暗背景上等于没有
  function drawMenuFigure(c, W, H) {
    const a = menuFigAlpha(t);
    if (a <= 0.01) return;
    const b = 0.5 - 0.5 * Math.cos((t - TL.menu0) * 2 * Math.PI / 4.2);
    const v = ECO.render.view;
    const k = v.scale * v.cam.z;
    const hScr = 700 * k;
    const ratio = ready('menu') ? IMG.menu.naturalWidth / IMG.menu.naturalHeight : 0.71;
    const wScr = hScr * ratio;
    const ctr = ECO.render.toScreen(210, 340);    // 偏左下但不出画，右缘渐隐避开记录卡
    const left = ctr.x - wScr / 2;
    const top = ctr.y;

    c.save();
    // 背后的窗光：让前景剪影有可"切"的亮底
    c.globalCompositeOperation = 'lighter';
    const gx = left + wScr * 0.55, gy = top + hScr * 0.42;
    const g = c.createRadialGradient(gx, gy, 20, gx, gy, Math.max(W, H) * 0.38);
    g.addColorStop(0, 'rgba(158,188,220,' + (0.24 * a).toFixed(3) + ')');
    g.addColorStop(0.55, 'rgba(136,170,204,' + (0.10 * a).toFixed(3) + ')');
    g.addColorStop(1, 'rgba(120,150,185,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
    c.globalCompositeOperation = 'source-over';

    // 两帧先合成到离屏，再给下沿做渐隐：下半身融进桌面阴影，不留硬边
    if (ready('menu')) {
      const dpr = Math.min(2, root.devicePixelRatio || 1);
      const BW = Math.max(1, Math.ceil(wScr * dpr));
      const BH = Math.max(1, Math.ceil(hScr * dpr));
      if (!maskCv) {
        maskCv = root.document.createElement('canvas');
        maskCtx = maskCv.getContext('2d');
      }
      if (maskCv.width !== BW || maskCv.height !== BH) {
        maskCv.width = BW;
        maskCv.height = BH;
      }
      maskCtx.setTransform(1, 0, 0, 1, 0, 0);
      maskCtx.clearRect(0, 0, BW, BH);
      maskCtx.globalAlpha = 1 - b;
      maskCtx.drawImage(IMG.menu, 0, 0, BW, BH);
      if (ready('menu2')) {
        maskCtx.globalAlpha = b;
        maskCtx.drawImage(IMG.menu2, 0, 0, BW, BH);
      }
      maskCtx.globalAlpha = 1;
      maskCtx.globalCompositeOperation = 'destination-out';
      // ① 下沿渐隐：下半身融进桌面阴影
      const mg = maskCtx.createLinearGradient(0, BH * 0.38, 0, BH * 0.80);
      mg.addColorStop(0, 'rgba(0,0,0,0)');
      mg.addColorStop(0.5, 'rgba(0,0,0,0.5)');
      mg.addColorStop(1, 'rgba(0,0,0,1)');
      maskCtx.fillStyle = mg;
      maskCtx.fillRect(0, 0, BW, BH);

      // ② 右缘渐隐：源图肩部被画布边界切平，用长渐隐把那条直线吃掉（只处理肩部以下，不碰头颈）
      maskCtx.save();
      maskCtx.beginPath();
      maskCtx.rect(BW * 0.46, BH * 0.46, BW * 0.54, BH * 0.54);
      maskCtx.clip();
      const hg = maskCtx.createLinearGradient(BW * 0.72, 0, BW * 1.0, 0);
      hg.addColorStop(0, 'rgba(0,0,0,0)');
      hg.addColorStop(0.55, 'rgba(0,0,0,0.45)');
      hg.addColorStop(1, 'rgba(0,0,0,0.98)');
      maskCtx.fillStyle = hg;
      maskCtx.fillRect(0, 0, BW, BH);
      maskCtx.restore();

      maskCtx.globalCompositeOperation = 'source-over';

      c.globalAlpha = a;
      c.filter = 'blur(1.8px)';
      c.drawImage(maskCv, left, top, wScr, hScr);
      c.filter = 'none';
    }
    c.restore();
  }

  function afterScene(c) {
    if (!active) return;
    drawCork(c);
    drawCard(c);
    drawBubble(c);
  }

  /* ---------------- 叠加层 ---------------- */
  function overlay(section) {
    const v = ECO.render.view;
    const W = v.W, H = v.H, dpr = v.dpr || 1;
    const c = ctx;
    const warm = warmAt(t);
    const cold = coldAt(t);
    const amp = glimpseAmp(t);
    const mixNow = glimpseMix(t);
    const rainAmt = t < TL.roomIn ? clamp01(1 - mixNow / 0.35) : 0;
    let reveal = revealAt(t);
    if (t > TL.hit0) reveal = lerp(reveal, 0.24, smooth(seg(t, TL.hit0, TL.hit1)));
    const pull = pullAt(t);
    // 运镜速度 → 极轻微曝光回落：镜头一动，光"跟着反应"，不会显得黏在画面上
    const pullSpeed = Math.abs(pullAt(t + 0.05) - pullAt(t - 0.05)) / 0.1;
    const moveDip = clamp01(pullSpeed * 1.6) * 0.045;
    // 所有叠加光的尺寸统一换算成"设计坐标 × 镜头缩放"，否则推拉时它们会黏在画面上
    const px = (v.scale || 1) * ((v.cam && v.cam.z) || 1);

    c.save();
    c.setTransform(dpr, 0, 0, dpr, 0, 0);

    const windowShot = t < TL.roomIn && mixNow < 0.002;
    // 1) 雨滴 / 雨丝：烤进"雨窗镜头"自己的像素里（随该镜头一起淡入淡出）
    if (section === 'light-window') drawRainLayer(c, W, H, 1);

    // 2) 灯的暖光：叠加层不再画"光点"，只画一束从灯口向下散开的柔光锥。
    //    灯罩上唯一的高光由 scene.js 自己画，位置天然对齐，不存在"两个点/偏"的问题。
    if (section === 'light-room' && warm > 0.005) {
      const mouth = ECO.render.toScreen(1096, 197);
      const bwid = 120 * px;
      const len = 430 * px;
      c.save();
      c.globalCompositeOperation = 'lighter';
      c.filter = 'blur(' + Math.max(6, 16 * px).toFixed(1) + 'px)';
      const g = c.createLinearGradient(mouth.x, mouth.y, mouth.x, mouth.y + len);
      g.addColorStop(0, 'rgba(255,206,150,' + (0.30 * warm).toFixed(3) + ')');
      g.addColorStop(0.42, 'rgba(255,190,124,' + (0.13 * warm).toFixed(3) + ')');
      g.addColorStop(1, 'rgba(255,180,110,0)');
      c.fillStyle = g;
      c.beginPath();
      c.moveTo(mouth.x - bwid * 0.34, mouth.y);
      c.lineTo(mouth.x + bwid * 0.34, mouth.y);
      // 灯罩有 0.28 弧度的倾斜，光锥要顺着这个方向往左下偏，才和灯口朝向一致
      const skew = -len * 0.29;
      c.lineTo(mouth.x + bwid * 1.45 + skew, mouth.y + len);
      c.lineTo(mouth.x - bwid * 1.45 + skew, mouth.y + len);
      c.closePath();
      c.fill();
      c.filter = 'none';
      c.restore();
    }

    // 3) 冷调
    if (section === 'light-room' && cold > 0.005) {
      c.globalCompositeOperation = 'multiply';
      c.fillStyle = 'rgba(96,124,176,' + (0.34 * cold).toFixed(3) + ')';
      c.fillRect(0, 0, W, H);
    }

    // 4) 窗光柱 + 桌面光池 + 瓶左缘冷边光
    if (section === 'light-room' && cold > 0.02) {
      const pt = q => ECO.render.toScreen(q[0], q[1]);
      c.globalCompositeOperation = 'lighter';
      c.filter = 'blur(' + Math.max(4, 20 * px).toFixed(1) + 'px)';
      const hull = [[38, 340], [228, 340], [520, 700], [470, 900], [120, 800], [170, 560]].map(pt);
      const gs = c.createLinearGradient(hull[0].x, hull[0].y, hull[3].x, hull[3].y);
      gs.addColorStop(0, 'rgba(186,210,240,' + (0.36 * cold).toFixed(3) + ')');
      gs.addColorStop(0.5, 'rgba(160,190,226,' + (0.14 * cold).toFixed(3) + ')');
      gs.addColorStop(1, 'rgba(150,180,216,0)');
      c.fillStyle = gs;
      c.beginPath();
      hull.forEach((p, i) => { if (i === 0) c.moveTo(p.x, p.y); else c.lineTo(p.x, p.y); });
      c.closePath();
      c.fill();

      const lp = ECO.render.toScreen(360, 742);
      const gp = c.createRadialGradient(lp.x, lp.y, 4, lp.x, lp.y, 240 * px);
      gp.addColorStop(0, 'rgba(200,222,246,' + (0.30 * cold).toFixed(3) + ')');
      gp.addColorStop(0.55, 'rgba(170,198,232,' + (0.10 * cold).toFixed(3) + ')');
      gp.addColorStop(1, 'rgba(160,190,226,0)');
      c.fillStyle = gp;
      c.beginPath();
      c.ellipse(lp.x, lp.y, 240 * px, 52 * px, 0, 0, 6.28);
      c.fill();
      c.filter = 'none';

      const rt = ECO.render.toScreen(616, 206), rb = ECO.render.toScreen(616, 700);
      const gr = c.createLinearGradient(rt.x, rt.y, rb.x, rb.y);
      gr.addColorStop(0, 'rgba(196,218,244,0)');
      gr.addColorStop(0.35, 'rgba(196,218,244,' + (0.20 * cold).toFixed(3) + ')');
      gr.addColorStop(1, 'rgba(196,218,244,0)');
      c.filter = 'blur(' + Math.max(2, 6 * px).toFixed(1) + 'px)';
      c.strokeStyle = gr;
      c.lineWidth = 3;
      c.beginPath();
      c.moveTo(rt.x, rt.y);
      c.lineTo(rb.x, rb.y);
      c.stroke();
      c.filter = 'none';
    }

    // 5) 云隙月光：锚定在窗户的设计坐标上。
    // 但推近镜头时窗户已经在画外，这时不能再画窗口光（否则会在画面角落残留一团光），
    // 只保留 5.3 那道"从左侧来的"方向光。
    if (section === 'light-room' && amp > 0.004) {
      const cam = v.cam || { z: 1 };
      const k = v.scale * (cam.z || 1);
      c.globalCompositeOperation = 'lighter';

      const wide = (cam.z || 1) <= 1.4;
      if (wide) {
        // 5.1 窗口呼吸光（半径随镜头缩放）
        const wp = ECO.render.toScreen(133, 470);
        const wr = 480 * k;
        const wg = c.createRadialGradient(wp.x, wp.y, 6, wp.x, wp.y, Math.max(120, wr));
        wg.addColorStop(0, 'rgba(214,232,250,' + (0.22 * amp).toFixed(3) + ')');
        wg.addColorStop(0.45, 'rgba(190,212,240,' + (0.09 * amp).toFixed(3) + ')');
        wg.addColorStop(1, 'rgba(180,204,234,0)');
        c.fillStyle = wg;
        c.fillRect(0, 0, W, H);

        // 5.2 窗光斜切：和冷光阶段同一套几何（窗口 → 桌面的梯形光柱）
        c.filter = 'blur(' + Math.max(4, 20 * k).toFixed(1) + 'px)';
        const hull = [[38, 340], [228, 340], [520, 700], [470, 900], [120, 800], [170, 560]]
          .map(q => ECO.render.toScreen(q[0], q[1]));
        const gs = c.createLinearGradient(hull[0].x, hull[0].y, hull[3].x, hull[3].y);
        gs.addColorStop(0, 'rgba(198,220,244,' + (0.30 * amp).toFixed(3) + ')');
        gs.addColorStop(0.55, 'rgba(172,200,234,' + (0.12 * amp).toFixed(3) + ')');
        gs.addColorStop(1, 'rgba(160,190,226,0)');
        c.fillStyle = gs;
        c.beginPath();
        hull.forEach((p, i) => { if (i === 0) c.moveTo(p.x, p.y); else c.lineTo(p.x, p.y); });
        c.closePath();
        c.fill();
        c.filter = 'none';
      } else {
        // 5.3 窗在画外时，只留一道"从左侧来的"柔光补方向性
        const lg = c.createLinearGradient(0, 0, W * 0.75, H * 0.2);
        lg.addColorStop(0, 'rgba(200,220,246,' + (0.16 * amp).toFixed(3) + ')');
        lg.addColorStop(1, 'rgba(200,220,246,0)');
        c.fillStyle = lg;
        c.fillRect(0, 0, W, H);
      }

      // 接地阴影：瓶底一圈压暗，让瓶子"坐"在桌上
      c.globalCompositeOperation = 'source-over';
      const bp = ECO.render.toScreen(782, 714);
      if (wide && bp.x > -80 && bp.x < W + 80) {
        const srad = Math.max(90, 160 * k);
        const sg = c.createRadialGradient(bp.x, bp.y, 2, bp.x, bp.y, srad);
        sg.addColorStop(0, 'rgba(0,0,0,' + (0.26 * amp).toFixed(3) + ')');
        sg.addColorStop(1, 'rgba(0,0,0,0)');
        c.save();
        c.translate(bp.x, bp.y);
        c.scale(1, 0.18);
        c.fillStyle = sg;
        c.beginPath();
        c.arc(0, 0, srad, 0, 6.28);
        c.fill();
        c.restore();
      }
    }

    // 5b) 微距雨窗：玻璃后的冷光
    if (section === 'light-window') {
      const wp = ECO.render.toScreen(133, 500);
      const zk = (v.cam && v.cam.z ? v.cam.z : 1);
      c.globalCompositeOperation = 'lighter';
      const wr2 = 170 * (v.scale || 1) * zk;
      const wg = c.createRadialGradient(wp.x, wp.y, 12, wp.x, wp.y, Math.max(160, wr2));
      wg.addColorStop(0, 'rgba(160,188,218,0.42)');
      wg.addColorStop(0.5, 'rgba(124,154,188,0.14)');
      wg.addColorStop(1, 'rgba(110,140,175,0)');
      c.fillStyle = wg;
      c.fillRect(0, 0, W, H);
    }

    // 只打光、不调色：光已经烤进各自镜头，调色统一放到交叉溶解之后做一次
    if (section !== 'grade') { c.restore(); return; }

    // 雨夜段补一道冷调：房间底子偏暖，不压冷的话人影会像"贴在暖光里的纸片"
    if (t < TL.roomIn) {
      c.globalCompositeOperation = 'multiply';
      c.fillStyle = 'rgba(92,120,172,' + (0.30 * mixNow).toFixed(3) + ')';
      c.fillRect(0, 0, W, H);
      c.globalCompositeOperation = 'source-over';
    }

    // 6) 压暗 + 云影
    c.globalCompositeOperation = 'source-over';
    let dark = (1 - clamp01(reveal + amp)) * 0.87 + cloudAt(t) + cutDip(t) + moveDip;
    if (t < TL.roomIn) dark = lerp(0.40, dark, smooth(mixNow));        // 雨窗 ⇄ 房间的曝光过渡
    if (t > TL.hit0) dark = Math.max(dark, smooth(seg(t, TL.hit0, TL.hit1)) * 0.84);
    c.fillStyle = 'rgba(3,5,9,' + clamp01(dark).toFixed(3) + ')';
    c.fillRect(0, 0, W, H);

    // 7) 动态暗角
    // 暗角：雨窗/闪光镜头全开；灯的特写收成一个小孔；后拉逐渐打开
    let open = Math.max(pull, cold * 0.55, t > TL.hit0 ? 1 : 0);
    if (t < TL.roomIn) open = 1;
    const rIn = lerp(Math.min(W, H) * 0.04, Math.min(W, H) * 0.22, Math.min(1, open));
    const rOut = lerp(Math.min(W, H) * 0.26, Math.max(W, H) * 0.62, Math.min(1, open));
    const outer = lerp(0.99, 0.80, Math.min(1, open));
    const vg = c.createRadialGradient(W / 2, H / 2, rIn, W / 2, H / 2, rOut);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,' + outer.toFixed(3) + ')');
    c.fillStyle = vg;
    c.fillRect(0, 0, W, H);

    // 8) 上下压黑
    const top = c.createLinearGradient(0, 0, 0, H * 0.14);
    top.addColorStop(0, 'rgba(2,4,7,0.72)');
    top.addColorStop(1, 'rgba(2,4,7,0)');
    c.fillStyle = top;
    c.fillRect(0, 0, W, H * 0.14);
    const bot = c.createLinearGradient(0, H * 0.86, 0, H);
    bot.addColorStop(0, 'rgba(2,4,7,0)');
    bot.addColorStop(1, 'rgba(2,4,7,0.78)');
    c.fillStyle = bot;
    c.fillRect(0, H * 0.86, W, H * 0.14);

    // 9) 开始界面：左下前景剪影（画在压暗之后，保证对比）
    if (t > TL.menu0 - 0.2) drawMenuFigure(c, W, H);

    c.restore();
  }

  // 屏幕空间雨：水珠 + 雨丝（微距雨窗）
  function drawRainLayer(c, W, H, strength) {
    buildRain();
    strength = clamp01(strength == null ? 1 : strength);
    c.globalCompositeOperation = 'source-over';
    // 雨丝
    c.strokeStyle = 'rgba(200,220,240,' + (0.10 * strength).toFixed(3) + ')';
    c.lineWidth = 1;
    for (const s of streaks) {
      const y = ((s.y + t * s.v) % 1.2) - 0.1;
      c.beginPath();
      c.moveTo(s.x * W, y * H);
      c.lineTo(s.x * W + 2, (y + s.l) * H);
      c.stroke();
    }
    // 水珠
    for (const d of drops) {
      const y = ((d.y + t * d.v * 0.35) % 1.1) - 0.05;
      const x = d.x * W + Math.sin(t * 0.7 + d.ph) * d.w;
      const z = (ECO.render.view.cam && ECO.render.view.cam.z) || 1;
      const r = d.r * Math.min(6.0, Math.max(1.6, z * 0.55)) * 1.5;
      c.beginPath();
      c.arc(x, y * H, r, 0, 6.28);
      const g = c.createRadialGradient(x - r * 0.35, y * H - r * 0.4, 0.2, x, y * H, r);
      g.addColorStop(0, 'rgba(232,242,252,' + (0.52 * strength).toFixed(3) + ')');
      g.addColorStop(0.7, 'rgba(150,180,210,' + (0.16 * strength).toFixed(3) + ')');
      g.addColorStop(1, 'rgba(90,120,150,0)');
      c.fillStyle = g;
      c.fill();
    }
    // 顶部/底部压黑，把注意力压到中间
    const tg = c.createLinearGradient(0, 0, 0, H);
    tg.addColorStop(0, 'rgba(2,4,8,0.85)');
    tg.addColorStop(0.45, 'rgba(2,4,8,0)');
    tg.addColorStop(1, 'rgba(2,4,8,0.9)');
    c.fillStyle = tg;
    c.fillRect(0, 0, W, H);
  }

  /* ---------------- 相机 ---------------- */
  function cameraAt(tt) {
    if (tt < TL.roomIn) return windowCam(tt);
    if (tt < TL.pull0) return CAM.lamp;
    if (tt < TL.hit0) {
      const p = pullAt(tt);
      return {
        z: lerp(CAM.lamp.z, CAM.wide.z, p),
        x: lerp(CAM.lamp.x, CAM.wide.x, p),
        y: lerp(CAM.lamp.y, CAM.wide.y, p)
      };
    }
    // 落版起相机必须从"后拉结束的那个机位"平滑接上，否则会瞬移 8% 变焦 + 40px → 看着抖一下
    const q = clamp01((tt - TL.hit0) / 6);
    return {
      z: lerp(CAM.wide.z, CAM.menu.z, q),
      x: lerp(CAM.wide.x, CAM.menu.x, q),
      y: lerp(CAM.wide.y, CAM.menu.y, q)
    };
  }

  function render(dt) {
    const tt = Math.min(t, TL.end);
    const cvEl = root.document.getElementById('scene');

    if (state) {
      state.env.alwaysOn = true;
      state.env.lamp = warmAt(tt);
    }

    // 云隙月光：雨窗镜头 ⇄ 房间镜头，用交叉溶解过渡（无硬切）
    const gp = glimpseAt(tt);
    const roomCam = gp ? (gp.g.cam === 'mid' ? CAM.mid : CAM.wide) : null;
    if (gp && gp.mix > 0.002 && gp.mix < 0.998) {
      if (cvEl) {
        if (!shotCv) {
          shotCv = root.document.createElement('canvas');
          shotCtx = shotCv.getContext('2d');
        }
        if (shotCv.width !== cvEl.width || shotCv.height !== cvEl.height) {
          shotCv.width = cvEl.width;
          shotCv.height = cvEl.height;
        }
      }
      // A：微距雨窗
      figMode = 0;
      ECO.render.setCamera(windowCam(tt));
      ECO.render.draw(state, dt);
      overlay('light-window');                    // 光烤进 A 镜头
      if (shotCtx && cvEl) {
        shotCtx.setTransform(1, 0, 0, 1, 0, 0);
        shotCtx.clearRect(0, 0, shotCv.width, shotCv.height);
        shotCtx.drawImage(cvEl, 0, 0);
      }
      // B：房间（可能带人影）
      figMode = gp.g.fig;
      ECO.render.setCamera(roomCam);
      ECO.render.draw(state, dt);
      overlay('light-room');                      // 光烤进 B 镜头
      // 把 A 叠回来：mix=0 全 A，mix=1 全 B
      if (shotCv && cvEl) {
        const dpr = Math.min(2, root.devicePixelRatio || 1);
        ctx.save();
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.globalAlpha = 1 - gp.mix;
        ctx.drawImage(shotCv, 0, 0, cvEl.width / dpr, cvEl.height / dpr);
        ctx.restore();
      }
    } else {
      const full = gp && gp.mix >= 0.998;   // 只有完全显现时才用房间镜头
      figMode = full ? gp.g.fig : 0;
      const isWin = tt < TL.roomIn && !full;
      ECO.render.setCamera(full ? roomCam : cameraAt(tt));
      ECO.render.draw(state, dt);
      overlay(isWin ? 'light-window' : 'light-room');
    }

    if (cvEl) {
      const b = blurAt(tt);
      cvEl.style.filter = b > 0.05 ? 'blur(' + b.toFixed(2) + 'px)' : '';
    }
    overlay('grade');
    updateSmallTitle(tt);
    updateMenu(tt);
  }

  /* ---------------- 小标题（居中） ---------------- */
  function ensureTitle() {
    if (titleEl) return titleEl;
    titleEl = document.createElement('div');
    titleEl.className = 'intro-title';
    titleEl.innerHTML = '<h1>AFTER SEAL</h1><h2>密封之后</h2><p>一只空瓶，一个封闭世界</p>';
    document.body.appendChild(titleEl);
    return titleEl;
  }
  function updateSmallTitle(tt) {
    const a = smallTitleAlpha(tt);
    if (a <= 0.01) { if (titleEl) titleEl.style.opacity = 0; return; }
    const el = ensureTitle();
    el.style.opacity = a.toFixed(3);
    const p = smooth(seg(tt, TL.smallTitle0, TL.smallTitle1 + 0.4));
    const h1 = el.querySelector('h1');
    if (h1) {
      const ls = lerp(0.42, 0.10, p);
      h1.style.letterSpacing = ls.toFixed(3) + 'em';
      h1.style.textIndent = ls.toFixed(3) + 'em';
    }
    const sub = el.querySelector('p');
    if (sub) sub.style.opacity = (0.55 * clamp01(seg(tt, TL.smallTitle1 - 0.3, TL.smallTitle1 + 0.4))).toFixed(3);
  }

  /* ---------------- 开始界面（DOM） ---------------- */
  function ensureMenu() {
    if (menuEl) return menuEl;
    menuEl = document.createElement('div');
    menuEl.className = 'intro-menu';
    menuEl.innerHTML =
      '<div class="im-title">' +
      '<h1>AFTER SEAL</h1>' +
      '<h2>密 封 之 后</h2>' +
      '<div class="im-rule"><i></i><b>✦</b><i></i></div>' +
      '<p class="im-chapter">第 0 天 · 一只空瓶，一个封闭世界</p>' +
      '</div>' +
      '<div class="im-list"></div>' +
      '<div class="im-deco">' +
      '<div class="im-ruler"></div>' +
      '<div class="im-foot">AFTER&nbsp;SEAL&nbsp;·&nbsp;v1.0</div>' +
      '<button class="im-sound" data-act="sound"><i></i>声景</button>' +
      '<div class="im-date">第 09 天 · 21:40</div>' +
      '</div>' +
      '<div class="im-hint">↑↓ 选择 · Enter 确认</div>';
    document.body.appendChild(menuEl);

    const items = [
      { act: 'new', n: 'Ⅰ', cn: '开始游戏', en: 'NEW GAME', sub: '从一只空瓶开始' },
      { act: 'load', n: 'Ⅱ', cn: '读档', en: 'CONTINUE', sub: '暂无存档', off: true },
      { act: 'demo', n: 'Ⅲ', cn: '稳态示例', en: 'DEMO · DAY 9', sub: '第 9 天的成熟瓶' }
    ];
    const list = menuEl.querySelector('.im-list');
    list.innerHTML = items.map((it, i) =>
      '<button class="im-item' + (it.off ? ' off' : '') + '" data-act="' + it.act + '" data-i="' + i + '">' +
      '<span class="im-n">' + it.n + '</span>' +
      '<span class="im-cn">' + it.cn + '</span>' +
      '<span class="im-en">' + it.en + '</span>' +
      '<span class="im-sub">' + it.sub + '</span>' +
      '</button>').join('');

    list.querySelectorAll('.im-item').forEach(btn => {
      btn.addEventListener('click', () => {
        if (!menuOpen) return;
        if (btn.dataset.act === 'load') {
          if (ECO.app && ECO.app.toast) ECO.app.toast('读档系统还没接上：这是预留入口');
          return;
        }
        choose(btn.dataset.act);
      });
      btn.addEventListener('pointerenter', () => {
        if (!menuOpen) return;
        cur = +btn.dataset.i;
        paintCursor();
      });
    });
    menuEl.querySelector('[data-act=sound]').addEventListener('click', () => {
      if (!menuOpen) return;
      const on = ECO.sound && ECO.sound.toggle ? ECO.sound.toggle() : false;
      if (ECO.app && ECO.app.toast) ECO.app.toast(on ? '声景已开启' : '声景已关闭');
    });
    return menuEl;
  }

  function paintCursor() {
    if (!menuEl) return;
    menuEl.querySelectorAll('.im-item').forEach(b => {
      b.classList.toggle('sel', +b.dataset.i === cur);
    });
  }

  function updateMenu(tt) {
    const t0 = TL.hit0;
    if (tt < t0) { if (menuEl) menuEl.style.opacity = 0; return; }
    const el = ensureMenu();
    el.style.opacity = 1;
    el.classList.add('show');

    // 大标题：砸入 + 余震
    const hit = clamp01(seg(tt, TL.hit0, TL.hit1));
    const title = el.querySelector('.im-title');
    // 落版：砸下 → 一点回弹 → 停稳
    const bounce = hit > 0.86 ? Math.sin((hit - 0.86) / 0.14 * Math.PI) * 0.014 : 0;
    const sc = lerp(1.5, 1.0, easeOut(hit)) + bounce;
    const shake = tt > TL.hit1 - 0.02 ? Math.sin((tt - TL.hit1) * 90) * 2.4 * (1 - clamp01((tt - TL.hit1) / 0.25)) : 0;
    title.style.opacity = clamp01(seg(tt, TL.hit0, TL.hit0 + 0.35)).toFixed(3);
    title.style.transform = 'translate(' + shake.toFixed(2) + 'px,' + (shake * 0.6).toFixed(2) + 'px) scale(' + sc.toFixed(3) + ')';
    const h1 = title.querySelector('h1');
    if (h1) {
      const ls = lerp(0.30, 0.10, easeOut(hit));
      h1.style.letterSpacing = ls.toFixed(3) + 'em';
      h1.style.textIndent = ls.toFixed(3) + 'em';
    }

    // 菜单逐条入场
    el.querySelectorAll('.im-item').forEach((b, i) => {
      const a = clamp01(seg(tt, TL.menu0 + i * 0.14, TL.menu0 + 0.55 + i * 0.14));
      b.style.opacity = a.toFixed(3);
      b.style.transform = 'translateX(' + ((1 - easeOut(a)) * 26).toFixed(1) + 'px)';
      b.style.pointerEvents = a > 0.9 ? 'auto' : 'none';
    });
    const deco = el.querySelector('.im-deco');
    deco.style.opacity = clamp01(seg(tt, TL.menu0 + 0.35, TL.menuEnd)).toFixed(3);
    const hint = el.querySelector('.im-hint');
    hint.style.opacity = (0.32 * clamp01(seg(tt, TL.menu0 + 0.8, TL.menuEnd))).toFixed(3);

    if (!menuOpen && tt >= TL.menu0 + 0.6) openMenu();
  }

  function openMenu() {
    if (menuOpen) return;
    menuOpen = true;
    root.removeEventListener('keydown', onSkip, true);
    root.removeEventListener('pointerdown', onSkip, true);
    if (hintEl && hintEl.parentNode) hintEl.parentNode.removeChild(hintEl);
    hintEl = null;
    paintCursor();
    document.body.classList.add('intro-menu-open');
  }

  /* ---------------- 交互 ---------------- */
  // 跳过 = 先黑屏，再渐显开始界面（不再直接进游戏）
  function onSkip() {
    if (menuOpen) return;
    if (t >= TL.menuEnd - 0.2) return;
    // 直接落到"开始界面已就绪"的时刻：黑屏 0.55s 后渐显出完整的开始界面
    t = TL.menuEnd;
    if (blackEl) {
      blackEl.style.transition = 'none';
      blackEl.style.opacity = '1';
      void blackEl.offsetHeight;                 // 强制回流，让下一帧的过渡生效
      blackEl.style.transition = 'opacity 0.55s ease';
      blackEl.style.opacity = '0';
    }
    updateMenu(t);
    openMenu();
  }

  function onMenuKey(e) {
    if (!menuOpen) return;
    if (e.key === 'ArrowDown' || e.key === 'Tab') {
      e.preventDefault();
      const btns = Array.from(menuEl.querySelectorAll('.im-item'));
      cur = (cur + 1) % btns.length;
      paintCursor();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const btns = Array.from(menuEl.querySelectorAll('.im-item'));
      cur = (cur - 1 + btns.length) % btns.length;
      paintCursor();
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const btn = menuEl.querySelector('.im-item[data-i="' + cur + '"]');
      if (btn) btn.click();
    }
  }

  function choose(act) {
    if (chosen) return;
    chosen = act;
    finish(act);
  }

  function finish(choice) {
    if (!active) return;
    active = false;
    cancelAnimationFrame(raf);
    root.removeEventListener('keydown', onSkip, true);
    root.removeEventListener('pointerdown', onSkip, true);
    root.removeEventListener('keydown', onMenuKey, true);
    if (hintEl && hintEl.parentNode) hintEl.parentNode.removeChild(hintEl);
    hintEl = null;
    if (titleEl && titleEl.parentNode) titleEl.parentNode.removeChild(titleEl);
    titleEl = null;
    if (menuEl && menuEl.parentNode) menuEl.parentNode.removeChild(menuEl);
    menuEl = null;
    if (blackEl && blackEl.parentNode) blackEl.parentNode.removeChild(blackEl);
    blackEl = null;
    document.body.classList.remove('intro-menu-open');
    const cv = root.document.getElementById('scene');
    if (cv) cv.style.filter = '';
    if (ECO.render.setCamera) ECO.render.setCamera(null);
    try { root.localStorage.setItem('eco.intro.v1', '1'); } catch (e) { /* ignore */ }
    const cb = onDone;
    onDone = null;
    if (cb) cb(choice);
  }

  /* ---------------- 循环 ---------------- */
  function frame(now) {
    if (!active) return;
    const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000)) || 0.016;
    last = now;
    t += dt;
    if (blackFlash > 0) blackFlash = Math.max(0, blackFlash - dt / 0.5);
    render(dt);
    if (t > TL.end + 60) t = TL.end + 60;   // 菜单期时间继续走（呼吸/漂移），只做上限保护
    raf = requestAnimationFrame(frame);
  }

  function ensureHint() {
    if (FREEZE != null || hintEl) return;
    hintEl = document.createElement('div');
    hintEl.className = 'intro-hint';
    hintEl.textContent = '任意键跳过';
    document.body.appendChild(hintEl);
    requestAnimationFrame(() => { if (hintEl) hintEl.classList.add('show'); });
  }

  /* ---------------- 入口 ---------------- */
  function play(opts) {
    opts = opts || {};
    state = opts.state || null;
    onDone = opts.onDone || null;
    ctx = root.document.getElementById('scene').getContext('2d');
    loadAssets();
    active = true;
    // 看过完整开场的回访者：直接落到菜单（约 20 秒处），不再重播整段
    let seen = false;
    try { seen = root.localStorage.getItem('eco.intro.v1') === '1'; } catch (e) { /* 隐私模式 */ }
    t = (seen && FREEZE == null && !P.has('intro')) ? (TL.hit0 + 1.0) : 0;
    cur = 0;

    if (FREEZE != null) {
      t = FREEZE;
      render(0);
      const retry = () => { if (FREEZE != null && active) render(0); };
      for (const k in IMG) {
        if (IMG[k] && !IMG[k].complete) IMG[k].addEventListener('load', retry);
      }
      return;
    }

    blackEl = document.createElement('div');
    blackEl.className = 'intro-black';
    blackEl.style.opacity = '0';
    document.body.appendChild(blackEl);

    ensureHint();
    root.addEventListener('keydown', onSkip, true);
    root.addEventListener('pointerdown', onSkip, true);
    root.addEventListener('keydown', onMenuKey, true);
    last = root.performance ? root.performance.now() : Date.now();
    render(0.016);
    raf = requestAnimationFrame(frame);
  }

  ECO.intro = {
    shouldPlay,
    play,
    finish,
    beforeBottle,
    afterScene,
    get active() { return active; },
    get t() { return t; },
    get freeze() { return FREEZE; },
    get menuOpen() { return menuOpen; }
  };
})(typeof window !== 'undefined' ? window : globalThis);
