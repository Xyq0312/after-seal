/*
 * 场景渲染 v2
 * 固定设计空间 1600×900 + 覆盖式缩放：任何分辨率构图一致
 * 房间：夜窗 / 书架 / 台灯 / 桌面 / 前景道具
 */
(function (root) {
  'use strict';
  const ECO = root.ECO || (root.ECO = {});

  const DW = 1600, DH = 900;
  const QS = typeof location !== 'undefined' ? (location.search || '') : '';
  const OFF = q => QS.indexOf(q) >= 0;
  let cv, ctx, W = 0, H = 0, dpr = 1, scale = 1, ox = 0, oy = 0;
  let bg, bgc, room, roomc, grainPat, time = 0;
  let L = {};
  // 相机：默认恒等（z=1，焦点居中、无抖动），主界面行为与加入前完全一致
  const cam = { z: 1, x: DW / 2, y: DH / 2, shakeX: 0, shakeY: 0 };
const dust = [];
let droplets = [];
let rain = [];
const LAMP_POS = { x: 1096, y: 192 };

/* 灯锥的轴线与边缘：瓶内所有光路都从这里派生，保证与外部光照一致 */
function coneAxisAngle() {
  // 灯罩接近垂直，光束落在灯下方偏左：照亮瓶子右缘与灯下的桌面
  const tx = L.cx + L.bw * 0.55;
  const ty = L.baseY - 30;
  return Math.atan2(ty - LAMP_POS.y, tx - LAMP_POS.x);
}
function coneEdgesAt(y) {
  const base = coneAxisAngle();
  const half = 0.30;
  const xs = [];
  for (const s of [base - half, base + half]) {
    const k = (y - LAMP_POS.y) / Math.sin(s);
    xs.push(LAMP_POS.x + Math.cos(s) * k);
  }
  return [Math.min(xs[0], xs[1]), Math.max(xs[0], xs[1])];
}
  let seedState = 991;

  const rnd = () => {
    seedState = (seedState * 1664525 + 1013904223) & 0x7fffffff;
    return seedState / 0x7fffffff;
  };
  const clamp = (v, a, b) => v < a ? a : (v > b ? b : v);
  const lerp = (a, b, t) => a + (b - a) * t;

  function rr(c, x, y, w, h, r) {
    c.beginPath();
    c.moveTo(x + r, y);
    c.arcTo(x + w, y, x + w, y + h, r);
    c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r);
    c.arcTo(x, y, x + w, y, r);
    c.closePath();
  }

  /* ---------------- 布局（设计坐标） ---------------- */
  function layout() {
    const bw = 340, bh = 526;
    const cx = 782, baseY = 716;
    L = {
      cx, baseY, bw, bh,
      top: baseY - bh,
      halfW: bw / 2,
      waterY: baseY - bh * 0.795,
      subY: baseY - bh * 0.078,
      lampX: 1168, lampY: 152
    };
  }

  /* ---------------- 相机（仅供开场运镜；默认恒等） ---------------- */
  function setCamera(c) {
    if (!c) {
      cam.z = 1; cam.x = DW / 2; cam.y = DH / 2;
      cam.shakeX = 0; cam.shakeY = 0;
      return;
    }
    cam.z = c.z == null ? 1 : c.z;
    cam.x = c.x == null ? DW / 2 : c.x;
    cam.y = c.y == null ? DH / 2 : c.y;
    cam.shakeX = c.shakeX || 0;
    cam.shakeY = c.shakeY || 0;
  }

  // 焦点在设计坐标下的屏幕位置
  function camFocus() {
    return { x: ox + cam.x * scale, y: oy + cam.y * scale };
  }

  // 屏幕坐标（CSS px）→ 显示变换。相机语义 = "看向 (cam.x, cam.y)，把它放在画面中心"
  function screenTransform() {
    const f = camFocus();
    return {
      a: dpr * cam.z,
      e: dpr * (W / 2 - cam.z * f.x + cam.shakeX),
      f: dpr * (H / 2 - cam.z * f.y + cam.shakeY)
    };
  }

  // 设计坐标（1600×900）→ 显示变换
  function designTransform() {
    const f = camFocus();
    return {
      a: dpr * scale * cam.z,
      e: dpr * (W / 2 - cam.z * f.x + cam.shakeX),
      f: dpr * (H / 2 - cam.z * f.y + cam.shakeY)
    };
  }

  function bottlePath(c, inset, append) {
    inset = inset || 0;
    const { cx, baseY, bw, bh } = L;
    const hw = bw / 2 - inset;
    const bottom = baseY - inset;
    const top = baseY - bh + inset;
    const nw = hw * 0.335;
    const shY = top + bh * 0.245;
    const neckY = top + bh * 0.105;
    const r = Math.min(hw * 0.40, 22);

    if (!append) c.beginPath();
    c.moveTo(cx - hw, bottom - r);
    c.quadraticCurveTo(cx - hw, bottom, cx - hw + r, bottom);
    c.lineTo(cx + hw - r, bottom);
    c.quadraticCurveTo(cx + hw, bottom, cx + hw, bottom - r);
    c.lineTo(cx + hw, shY);
    c.bezierCurveTo(cx + hw, shY - bh * 0.095,
      cx + nw + (hw - nw) * 0.58, neckY + bh * 0.022,
      cx + nw, neckY);
    c.lineTo(cx + nw, top);
    c.lineTo(cx - nw, top);
    c.lineTo(cx - nw, neckY);
    c.bezierCurveTo(cx - nw - (hw - nw) * 0.58, neckY + bh * 0.022,
      cx - hw, shY - bh * 0.095,
      cx - hw, shY);
    c.closePath();
  }

  /* ---------------- 初始化与缩放 ---------------- */
  function init(canvas) {
    cv = canvas;
    ctx = cv.getContext('2d');
    bg = document.createElement('canvas');
    bg.width = DW; bg.height = DH;
    bgc = bg.getContext('2d');
    room = document.createElement('canvas');
    roomc = room.getContext('2d');
    makeGrain();
    resize();
    window.addEventListener('resize', resize);
  }

  function makeGrain() {
    const n = document.createElement('canvas');
    n.width = n.height = 180;
    const c = n.getContext('2d');
    const img = c.createImageData(180, 180);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = 128 + (Math.random() - 0.5) * 88;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
      img.data[i + 3] = 255;
    }
    c.putImageData(img, 0, 0);
    grainPat = n;
  }

  function resize() {
    if (!cv) return;
    dpr = Math.min(2, window.devicePixelRatio || 1);
    W = window.innerWidth; H = window.innerHeight;
    cv.width = Math.floor(W * dpr);
    cv.height = Math.floor(H * dpr);
    cv.style.width = W + 'px';
    cv.style.height = H + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // 等比居中：任何比例都不裁切，房间铺满剩余区域
    scale = Math.min(W / DW, H / DH);
    ox = (W - DW * scale) / 2;
    oy = (H - DH * scale) / 2;

    room.width = Math.floor(W * dpr);
    room.height = Math.floor(H * dpr);
    roomc.setTransform(dpr, 0, 0, dpr, 0, 0);

    ctx.setTransform(dpr * scale, 0, 0, dpr * scale, dpr * ox, dpr * oy);

    layout();
    buildDust();
    buildDroplets();
    buildRain();
    buildRoom();
    buildBackground();
  }

  /* 房间铺满整个视口（屏幕坐标），保证超宽/竖屏也不露黑边 */
  function buildRoom() {
    const c = roomc;
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, W, H);

    const wall = c.createLinearGradient(0, 0, 0, H);
    wall.addColorStop(0, '#1b140e');
    wall.addColorStop(0.45, '#110c08');
    wall.addColorStop(0.72, '#0b0705');
    wall.addColorStop(1, '#060403');
    c.fillStyle = wall;
    c.fillRect(0, 0, W, H);

    // 墙面不均匀：几块很淡的斑与一道横向过渡
    for (let i = 0; i < 6; i++) {
      const bx = (i * 271.3) % W;
      const by = (i * 149.7) % (H * 0.7);
      const r = 160 + (i % 3) * 120;
      const g = c.createRadialGradient(bx, by, 10, bx, by, r);
      g.addColorStop(0, i % 2 ? 'rgba(60,44,28,0.035)' : 'rgba(0,0,0,0.05)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = g;
      c.fillRect(bx - r, by - r, r * 2, r * 2);
    }
    const band = c.createLinearGradient(0, 0, 0, H * 0.78);
    band.addColorStop(0, 'rgba(0,0,0,0.10)');
    band.addColorStop(0.5, 'rgba(0,0,0,0)');
    band.addColorStop(1, 'rgba(0,0,0,0.16)');
    c.fillStyle = band;
    c.fillRect(0, 0, W, H * 0.78);

    const horizon = oy + 694 * scale;
    const desk = c.createLinearGradient(0, horizon - 20, 0, H);
    desk.addColorStop(0, '#3d2a18');
    desk.addColorStop(0.18, '#2a1c11');
    desk.addColorStop(0.6, '#181008');
    desk.addColorStop(1, '#080402');
    c.fillStyle = desk;
    c.beginPath();
    c.moveTo(0, horizon + 8);
    c.lineTo(W, horizon - 6);
    c.lineTo(W, H);
    c.lineTo(0, H);
    c.closePath();
    c.fill();

    c.save();
    c.strokeStyle = '#6d4827';
    for (let i = 0; i < 26; i++) {
      const y = horizon + 12 + i * Math.max(6, (H - horizon) / 22);
      c.beginPath();
      c.moveTo(-20, y);
      for (let x = 0; x <= W + 40; x += 64) {
        c.lineTo(x, y + Math.sin(x * 0.006 + i * 1.7) * 2.6);
      }
      c.globalAlpha = 0.028 + (i % 5) * 0.011;
      c.lineWidth = 1 + (i % 3) * 0.5;
      c.stroke();
    }
    c.restore();

    const bx = ox + 900 * scale, by = oy + 720 * scale;
    const pool = c.createRadialGradient(bx, by - 40, 20, bx, by, 760 * scale);
    pool.addColorStop(0, 'rgba(250,206,148,0.28)');
    pool.addColorStop(0.34, 'rgba(208,150,88,0.10)');
    pool.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = pool;
    c.fillRect(0, 0, W, H);
  }

  function buildDust() {
    dust.length = 0;
    for (let i = 0; i < 60; i++) {
      dust.push({ x: rnd(), y: rnd(), r: 0.4 + rnd() * 1.3, s: 0.12 + rnd() * 0.35, p: rnd() * 6.28 });
    }
  }

  function buildDroplets() {
    droplets = [];
    for (let i = 0; i < 38; i++) {
      droplets.push({
        u: rnd(i * 7.3),
        v: rnd(i * 3.9),
        r: 0.9 + rnd(i * 11) * 2.1,
        a: 0.03 + rnd(i * 5) * 0.05
      });
    }
  }

  function buildRain() {
    rain = [];
    for (let i = 0; i < 42; i++) {
      rain.push({
        x: 40 + Math.random() * 188,
        y: 320 + Math.random() * 360,
        len: 10 + Math.random() * 22,
        v: 120 + Math.random() * 190,
        drift: 12 + Math.random() * 20,
        a: 0.05 + Math.random() * 0.08
      });
    }
  }

  /* ---------------- 背景 ---------------- */
  function buildBackground() {
    const c = bgc;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, DW, DH);
    drawWindowGlow(c);
    drawWallSketch(c);
    drawWindow(c);
    drawPicture(c);
    drawHangingHerbs(c);
    drawShelf(c);
    drawDeskProps(c);
    drawDeskCollection(c);
  }

  /* 左侧夜雨窗 */
  function drawWindow(c) {
    const x = 30, y = 318, w = 206, h = 366;
    c.save();

    c.fillStyle = '#100a06';
    rr(c, x - 10, y - 10, w + 20, h + 20, 3);
    c.fill();

    const sky = c.createLinearGradient(0, y, 0, y + h);
    sky.addColorStop(0, 'rgba(44,62,78,0.75)');
    sky.addColorStop(0.55, 'rgba(28,44,58,0.78)');
    sky.addColorStop(1, 'rgba(14,24,32,0.85)');
    c.fillStyle = sky;
    c.fillRect(x, y, w, h);

    // 远处灯火（虚焦小点）
    for (let i = 0; i < 14; i++) {
      const px = x + 10 + (i * 37.3) % (w - 20);
      const py = y + h * 0.72 + (i * 29.7) % (h * 0.24);
      c.fillStyle = `rgba(255,206,140,${0.05 + (i % 4) * 0.02})`;
      c.beginPath();
      c.arc(px, py, 1.2 + (i % 3) * 0.9, 0, 6.28);
      c.fill();
    }

    // 玻璃上的旧水痕（很淡）
    c.strokeStyle = 'rgba(186,212,228,0.05)';
    c.lineWidth = 1;
    for (let i = 0; i < 9; i++) {
      const rx = x + 12 + (i * 61.7) % (w - 24);
      const ry = y + 40 + (i * 73.1) % (h - 90);
      c.beginPath();
      c.moveTo(rx, ry);
      c.quadraticCurveTo(rx - 2, ry + 16, rx - 1, ry + 30);
      c.stroke();
    }

    // 窗棂
    c.fillStyle = '#170f09';
    c.fillRect(x + w / 2 - 3, y, 6, h);
    c.fillRect(x, y + h * 0.46 - 3, w, 6);
    c.strokeStyle = 'rgba(120,90,50,0.35)';
    c.lineWidth = 1;
    c.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);

    // 窗台
    c.fillStyle = '#3a2a18';
    c.fillRect(x - 14, y + h, w + 28, 11);
    c.fillStyle = 'rgba(0,0,0,0.45)';
    c.fillRect(x - 14, y + h + 11, w + 28, 5);
    c.fillStyle = 'rgba(232,196,132,0.12)';
    c.fillRect(x - 14, y + h, w + 28, 1.2);
    c.restore();
  }

  /* 墙上的标本画框 */
  function drawPicture(c) {
    c.save();
    c.translate(372, 470);
    c.rotate(0.012);
    c.fillStyle = '#241708';
    rr(c, -86, -108, 172, 216, 2);
    c.fill();
    c.strokeStyle = 'rgba(190,152,92,0.35)';
    c.lineWidth = 2;
    c.stroke();
    c.fillStyle = 'rgba(222,212,186,0.20)';
    rr(c, -74, -96, 148, 192, 1);
    c.fill();

    // 干花标本
    c.strokeStyle = 'rgba(52,40,24,0.55)';
    c.lineWidth = 1.1;
    c.beginPath();
    c.moveTo(0, 70);
    c.quadraticCurveTo(-6, 10, 4, -58);
    c.stroke();
    for (let i = 0; i < 7; i++) {
      const yy = 46 - i * 17;
      const side = i % 2 === 0 ? -1 : 1;
      c.beginPath();
      c.moveTo(2, yy);
      c.quadraticCurveTo(side * 24, yy - 8, side * 38, yy - 22);
      c.stroke();
      c.beginPath();
      c.ellipse(side * 40, yy - 24, 9, 4, side * 0.5, 0, 6.28);
      c.fillStyle = 'rgba(58,44,26,0.30)';
      c.fill();
    }
    c.fillStyle = 'rgba(44,32,18,0.5)';
    c.font = '7px Georgia, serif';
    c.textAlign = 'center';
    c.fillText('SPECIMEN  No.4', 0, 86);
    c.restore();
  }

  /* 挂着的一束干草 */
  function drawHangingHerbs(c) {
    c.save();
    c.translate(548, 0);
    c.strokeStyle = 'rgba(150,120,72,0.5)';
    c.lineWidth = 1.2;
    c.beginPath();
    c.moveTo(0, 0); c.lineTo(0, 34);
    c.stroke();
    c.fillStyle = 'rgba(36,26,14,0.7)';
    c.beginPath();
    c.arc(0, 34, 2.2, 0, 6.28);
    c.fill();
    for (let i = 0; i < 11; i++) {
      const ang = -1.0 + (i / 10) * 2.0;
      const len = 44 + (i % 4) * 10;
      c.beginPath();
      c.moveTo(0, 34);
      c.quadraticCurveTo(Math.sin(ang) * len * 0.5, 60 + Math.cos(ang) * 18,
        Math.sin(ang) * len, 34 + Math.cos(ang) * len);
      c.strokeStyle = `rgba(${120 + i % 5 * 8},${98 + i % 4 * 6},${54},0.32)`;
      c.lineWidth = 0.9;
      c.stroke();
    }
    c.restore();
  }

  /* 墙上钉着的手绘标本图 */
  function drawWallSketch(c) {
    c.save();
    c.translate(168, 398);
    c.rotate(-0.035);
    c.filter = 'blur(0.8px)';
    c.fillStyle = 'rgba(232,220,194,0.20)';
    rr(c, -76, -62, 152, 124, 2);
    c.fill();
    c.strokeStyle = 'rgba(20,14,9,0.55)';
    c.lineWidth = 1;
    c.stroke();

    // 图钉
    c.fillStyle = 'rgba(176,54,38,0.8)';
    c.beginPath();
    c.arc(0, -54, 3.2, 0, 6.28);
    c.fill();

    // 手绘的鱼与标注线
    c.strokeStyle = 'rgba(44,34,22,0.72)';
    c.lineWidth = 1.15;
    c.beginPath();
    c.moveTo(-40, -10);
    c.bezierCurveTo(-26, -28, 8, -30, 24, -10);
    c.bezierCurveTo(8, 8, -26, 8, -40, -10);
    c.stroke();
    c.beginPath();
    c.moveTo(-40, -10); c.lineTo(-54, -18); c.lineTo(-52, -6); c.lineTo(-54, 4);
    c.closePath();
    c.stroke();
    c.beginPath();
    c.arc(16, -14, 2, 0, 6.28);
    c.stroke();
    c.beginPath();
    c.moveTo(-36, 26); c.lineTo(30, 30);
    c.moveTo(-36, 40); c.lineTo(10, 42);
    c.globalAlpha = 0.75;
    c.stroke();
    c.restore();
  }

  /* 桌角：另一只标本瓶 + 书堆 */
  function drawDeskCollection(c) {
    c.save();
    c.filter = 'blur(1.6px)';

    // 书堆
    const bx = 1290, by = 708;
    const books = [
      { w: 156, h: 17, c: 'rgba(92,44,32,0.62)' },
      { w: 140, h: 15, c: 'rgba(38,56,44,0.66)' },
      { w: 150, h: 19, c: 'rgba(110,72,38,0.58)' }
    ];
    let yy = by;
    for (const b of books) {
      c.fillStyle = b.c;
      rr(c, bx - b.w / 2, yy - b.h, b.w, b.h, 1.5);
      c.fill();
      c.fillStyle = 'rgba(232,208,160,0.22)';
      c.fillRect(bx - b.w / 2 + 5, yy - b.h + 3, b.w - 10, 1.6);
      c.fillStyle = 'rgba(20,14,9,0.35)';
      c.fillRect(bx - b.w / 2 + 5, yy - 3, b.w - 10, 1.2);
      yy -= b.h;
    }

    // 小标本瓶
    const jx = 1128, jy = 700, jw = 62, jh = 104;
    c.fillStyle = 'rgba(70,104,92,0.42)';
    rr(c, jx - jw / 2, jy - jh, jw, jh, 8);
    c.fill();
    c.fillStyle = 'rgba(86,120,104,0.22)';
    rr(c, jx - jw / 2 + 5, jy - jh * 0.62, jw - 10, jh * 0.58, 5);
    c.fill();
    c.strokeStyle = 'rgba(206,230,220,0.34)';
    c.lineWidth = 1.4;
    rr(c, jx - jw / 2, jy - jh, jw, jh, 8);
    c.stroke();
    c.fillStyle = 'rgba(60,42,24,0.7)';
    rr(c, jx - jw * 0.3, jy - jh - 9, jw * 0.6, 12, 2);
    c.fill();
    // 瓶里的影子
    c.fillStyle = 'rgba(40,64,52,0.35)';
    c.beginPath();
    c.ellipse(jx, jy - 10, jw * 0.34, 5, 0, 0, 6.28);
    c.fill();
    c.restore();
  }

  function drawWindowGlow(c) {
    c.save();
    c.filter = 'blur(26px)';
    const g = c.createRadialGradient(210, 200, 10, 210, 200, 360);
    g.addColorStop(0, 'rgba(96,126,146,0.22)');
    g.addColorStop(0.45, 'rgba(62,88,108,0.11)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = g;
    c.fillRect(0, 0, 620, 640);
    c.restore();

    // 雨痕（很淡，只在冷光里）
    c.save();
    c.strokeStyle = 'rgba(190,214,228,0.055)';
    c.lineWidth = 1.2;
    for (let i = 0; i < 26; i++) {
      const rx = 40 + (i * 41.3) % 300;
      const ry = 60 + (i * 57.1) % 340;
      c.beginPath();
      c.moveTo(rx, ry);
      c.lineTo(rx - 3, ry + 26 + (i % 5) * 9);
      c.stroke();
    }
    c.restore();
  }

  function drawShelf(c) {
    c.save();
    c.filter = 'blur(4px)';
    const y = 408;
    c.fillStyle = 'rgba(46,32,20,0.7)';
    c.fillRect(1108, y, 470, 10);
    c.fillStyle = 'rgba(20,14,10,0.8)';
    c.fillRect(1108, y + 10, 470, 6);

    // 罐子剪影
    const jars = [
      { x: 1160, w: 54, h: 96, c: 'rgba(52,74,64,0.45)' },
      { x: 1236, w: 40, h: 70, c: 'rgba(74,58,38,0.5)' },
      { x: 1296, w: 66, h: 110, c: 'rgba(44,58,70,0.4)' }
    ];
    for (const j of jars) {
      c.fillStyle = j.c;
      rr(c, j.x, y - j.h, j.w, j.h, 6);
      c.fill();
      c.fillStyle = 'rgba(220,210,190,0.10)';
      c.fillRect(j.x + 5, y - j.h + 6, 4, j.h - 14);
      c.fillStyle = 'rgba(30,22,14,0.8)';
      rr(c, j.x - 2, y - j.h - 10, j.w + 4, 12, 3);
      c.fill();
    }
    c.restore();
  }

  function drawDeskProps(c) {
    c.save();
    c.filter = 'blur(1.3px)';

    // 左下：一叠卡片 + 铅笔
    c.save();
    c.translate(176, 828);
    c.rotate(-0.06);
    for (let i = 0; i < 3; i++) {
      c.fillStyle = i === 0 ? 'rgba(228,216,190,0.19)' : 'rgba(206,192,164,0.11)';
      rr(c, -80 + i * 4, -26 + i * 4, 160, 56, 3);
      c.fill();
      c.strokeStyle = 'rgba(30,22,14,0.35)';
      c.lineWidth = 1;
      c.stroke();
    }
    c.restore();

    c.save();
    c.translate(272, 842);
    c.rotate(-0.34);
    c.fillStyle = 'rgba(206,170,100,0.5)';
    c.fillRect(-4, -70, 8, 120);
    c.beginPath();
    c.moveTo(-4, 50); c.lineTo(0, 70); c.lineTo(4, 50);
    c.fillStyle = 'rgba(226,206,168,0.45)';
    c.fill();
    c.restore();

    // 右下：黄铜放大镜
    c.save();
    c.translate(1342, 838);
    c.rotate(0.22);
    c.strokeStyle = 'rgba(190,150,82,0.62)';
    c.lineWidth = 8;
    c.beginPath();
    c.arc(0, 0, 38, 0, 6.28);
    c.stroke();
    c.fillStyle = 'rgba(140,176,176,0.16)';
    c.beginPath();
    c.arc(0, 0, 34, 0, 6.28);
    c.fill();
    c.strokeStyle = 'rgba(176,138,74,0.40)';
    c.lineWidth = 8;
    c.beginPath();
    c.moveTo(28, 28); c.lineTo(70, 70);
    c.stroke();
    c.restore();

    // 几片落叶
    for (let i = 0; i < 5; i++) {
      c.save();
      c.translate(1010 + i * 26, 800 + (i % 3) * 12);
      c.rotate(0.6 + i);
      c.fillStyle = 'rgba(92,64,32,0.30)';
      c.beginPath();
      c.ellipse(0, 0, 13, 4, 0, 0, 6.28);
      c.fill();
      c.restore();
    }
    c.restore();
  }

  /* ---------------- 主绘制 ---------------- */
  function draw(state, dt) {
    if (!ctx) return;
    time += dt || 0.016;
    const t = time;

    // 房间铺满视口
    const scr = screenTransform();
    ctx.setTransform(scr.a, 0, 0, scr.a, scr.e, scr.f);
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(room, 0, 0, W, H);
    // 回到设计坐标
    const dev = designTransform();
    ctx.setTransform(dev.a, 0, 0, dev.a, dev.e, dev.f);
    ctx.drawImage(bg, 0, 0, DW, DH);
    drawRain(dt || 0.016);

    drawLamp(t, state);
    drawLightCone(t, state);
    drawDeskGlow(t);
    drawBottleShadow(t, state);

    // 开场专用的中间层（画在瓶之前：人物剪影、墙上的影子等）
    if (ECO.intro && ECO.intro.beforeBottle) {
      ECO.intro.beforeBottle(ctx, L, t);
    }

    ctx.save();
    bottlePath(ctx, 0);
    ctx.clip();
    drawRefraction();
    drawWaterBody(state, t);
    drawSubstrate(state, t);
    drawInnerCaustics(t);
    drawLife(state, t);
    drawWaterSurface(state, t);
    drawInnerGlass(t);
    ctx.restore();

    drawGlassEdge(t, state);
    drawBaseContact(t);
    drawCork(t);
    drawDust(t);
    drawCaustics(t, state);
    drawForeground(t);

    // 开场专用：场景画完之后的附加层（桌上道具、气泡等，仍在设计坐标）
    if (ECO.intro && ECO.intro.afterScene) {
      ECO.intro.afterScene(ctx, L, t);
    }

    // 后处理回到屏幕坐标，避免在超宽屏上留下设计区边界
    ctx.setTransform(scr.a, 0, 0, scr.a, scr.e, scr.f);
    drawGrain();
    drawVignette();
    drawLens();
  }

  /* 放大镜：对已渲染的画面做真实的圆形光学放大 */
  function drawLens() {
    const app = ECO.app;
    if (!app || !app.lens) return;
    const p = app.pointer || { x: -999, y: -999 };
    const R = 108 * Math.min(1.55, Math.max(0.85, scale));
    const Z = 2.2;
    const px = p.x, py = p.y;
    if (!isFinite(px) || !isFinite(py)) return;

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.beginPath();
    ctx.arc(px, py, R, 0, 6.28);
    ctx.clip();
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(cv,
      (px - R / Z) * dpr, (py - R / Z) * dpr, (2 * R / Z) * dpr, (2 * R / Z) * dpr,
      px - R, py - R, 2 * R, 2 * R);
    const gl = ctx.createRadialGradient(px - R * 0.22, py - R * 0.24, 2, px, py, R);
    gl.addColorStop(0, 'rgba(255,250,236,0.12)');
    gl.addColorStop(0.62, 'rgba(255,246,226,0.02)');
    gl.addColorStop(1, 'rgba(0,0,0,0.16)');
    ctx.fillStyle = gl;
    ctx.beginPath();
    ctx.arc(px, py, R, 0, 6.28);
    ctx.fill();
    ctx.restore();

    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.beginPath();
    ctx.arc(px, py, R, 0, 6.28);
    ctx.strokeStyle = 'rgba(26,18,10,0.8)';
    ctx.lineWidth = 5;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(px, py, R - 2.6, 0, 6.28);
    ctx.strokeStyle = 'rgba(210,172,106,0.9)';
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(px, py, R - 5, Math.PI * 1.06, Math.PI * 1.44);
    ctx.strokeStyle = 'rgba(255,250,236,0.34)';
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = 'rgba(236,210,162,0.8)';
    ctx.font = Math.round(10 * Math.max(0.85, scale)) + 'px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('2.2×', px, py + R + 16);
    ctx.restore();
  }

  /* 窗外的雨：动态下落，裁在玻璃窗格内 */
  function drawRain(dt) {
    const x0 = 38, y0 = 326, w = 190, h = 352;
    ctx.save();
    ctx.beginPath();
    ctx.rect(x0, y0, w, h);
    ctx.clip();
    for (const d of rain) {
      d.y += d.v * dt;
      d.x -= d.drift * dt;
      if (d.y > y0 + h + 8) {
        d.y = y0 - 14;
        d.x = x0 + Math.random() * w;
      }
      if (d.x < x0) d.x = x0 + w;
      ctx.beginPath();
      ctx.moveTo(d.x, d.y);
      ctx.lineTo(d.x - 2.2, d.y + d.len);
      ctx.strokeStyle = 'rgba(196,218,232,' + d.a + ')';
      ctx.lineWidth = 0.9;
      ctx.stroke();
    }
    // 窗棂压在雨上，避免雨丝穿过窗框
    ctx.fillStyle = '#170f09';
    ctx.fillRect(30 + 103 - 3, 318, 6, 366);
    ctx.fillRect(30, 318 + 366 * 0.46 - 3, 206, 6);
    ctx.restore();
  }

  function drawRefraction() {
    if (OFF('norefr')) return;
    const { cx, bw } = L;
    const step = 2;
    const x0 = Math.floor(cx - bw / 2);
    const x1 = Math.ceil(cx + bw / 2);
    ctx.save();
    ctx.globalAlpha = 0.95;
    for (let x = x0; x < x1; x += step) {
      const u = (x - cx) / (bw / 2);
      const squeeze = Math.pow(Math.abs(u), 1.5) * Math.sign(u);
      const srcX = cx + squeeze * (bw / 2) * 0.55;
      ctx.drawImage(bg, Math.floor(srcX), 0, step + 1, DH, x, 0, step + 0.6, DH);
    }
    ctx.restore();
    ctx.fillStyle = 'rgba(18,40,38,0.20)';
    ctx.fillRect(cx - bw / 2, 0, bw, DH);
  }

  function waterColor(state) {
    let turb = 0, o2 = 8;
    if (state) { turb = state.water.turb || 0; o2 = state.water.o2 || 0; }
    const eutro = clamp(turb / 9, 0, 1);
    const low = clamp(1 - o2 / 7, 0, 1);
    const hue = lerp(176, 98, eutro * 0.9);
    const sat = lerp(46, 58, eutro);
    const lig = lerp(17, 9, low * 0.7) + eutro * 2;
    return { hue, sat, lig, eutro, low };
  }

  function drawWaterBody(state, t) {
    const { baseY, waterY, cx, bw } = L;
    const wc = waterColor(state);

    const g = ctx.createLinearGradient(0, waterY, 0, baseY);
    g.addColorStop(0, `hsla(${wc.hue}, ${wc.sat}%, ${wc.lig + 3}%, 0.66)`);
    g.addColorStop(0.3, `hsla(${wc.hue + 5}, ${wc.sat + 3}%, ${wc.lig - 1}%, 0.76)`);
    g.addColorStop(0.7, `hsla(${wc.hue + 12}, ${wc.sat + 6}%, ${wc.lig - 4}%, 0.84)`);
    g.addColorStop(1, `hsla(${wc.hue + 20}, ${wc.sat + 8}%, ${wc.lig - 8}%, 0.94)`);
    ctx.fillStyle = g;
    ctx.fillRect(cx - bw / 2, waterY, bw, baseY - waterY);

    const haze = ctx.createLinearGradient(0, waterY, 0, waterY + 90);
    haze.addColorStop(0, 'rgba(200,230,215,0.05)');
    haze.addColorStop(1, 'rgba(200,230,215,0)');
    ctx.fillStyle = haze;
    ctx.fillRect(cx - bw / 2, waterY, bw, 90);

    const deep = ctx.createRadialGradient(cx, baseY - 10, 8, cx, baseY - 10, bw * 0.95);
    deep.addColorStop(0, 'rgba(3,8,7,0.55)');
    deep.addColorStop(1, 'rgba(3,8,7,0)');
    ctx.fillStyle = deep;
    ctx.fillRect(cx - bw / 2, waterY, bw, baseY - waterY);

    const floorDark = ctx.createLinearGradient(0, baseY - (baseY - waterY) * 0.38, 0, baseY);
    floorDark.addColorStop(0, 'rgba(3,9,8,0)');
    floorDark.addColorStop(1, 'rgba(2,7,6,0.55)');
    ctx.fillStyle = floorDark;
    ctx.fillRect(cx - bw / 2, baseY - (baseY - waterY) * 0.38, bw, (baseY - waterY) * 0.38);

    // 方向性明暗只做水平（右亮左暗）+ 垂直压暗，避免斜向渐变在瓶内形成光带
    const NW = OFF('nw');
    if (!NW) {
      const horiz = ctx.createLinearGradient(cx + bw / 2, 0, cx - bw / 2, 0);
      horiz.addColorStop(0, 'rgba(255,232,180,0.10)');
      horiz.addColorStop(0.30, 'rgba(252,222,172,0.045)');
      horiz.addColorStop(0.66, 'rgba(0,0,0,0)');
      horiz.addColorStop(1, 'rgba(0,4,4,0.26)');
      ctx.fillStyle = horiz;
      ctx.fillRect(cx - bw / 2, waterY, bw, baseY - waterY);

      const vert = ctx.createLinearGradient(0, waterY, 0, baseY);
      vert.addColorStop(0, 'rgba(0,0,0,0)');
      vert.addColorStop(1, 'rgba(0,4,4,0.20)');
      ctx.fillStyle = vert;
      ctx.fillRect(cx - bw / 2, waterY, bw, baseY - waterY);
    }

    // 灯锥在水面处的入射段：瓶内光路统一从这里派生
    // 水中的光网
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.filter = 'blur(1.6px)';
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      for (let x = -bw / 2; x <= bw / 2; x += 5) {
        const y = waterY + 34 + i * 46 +
          Math.sin(x * 0.055 + t * 0.75 + i * 1.9) * 5 +
          Math.sin(x * 0.14 - t * 1.1 + i) * 2.2;
        if (x === -bw / 2) ctx.moveTo(cx + x, y); else ctx.lineTo(cx + x, y);
      }
      ctx.strokeStyle = `rgba(246,220,168,${0.055 - i * 0.013})`;
      ctx.lineWidth = 2.4 - i * 0.5;
      ctx.stroke();
    }
    ctx.filter = 'none';
    ctx.restore();

    let algae = 0;
    if (state) for (const k in state.flora) {
      const sp = ECO.params.SPECIES[k];
      if (sp && sp.sub === 'algae') algae += state.flora[k];
    }
    if (algae > 0.05) {
      const n = Math.floor(clamp(algae * 22, 0, 280));
      for (let i = 0; i < n; i++) {
        const px = cx - bw / 2 + ((i * 47.13) % bw);
        const py = waterY + ((i * 91.7) % (baseY - waterY));
        const drift = Math.sin(t * 0.4 + i) * 1.5;
        ctx.fillStyle = `rgba(${116 + (i % 30)}, ${146 + (i % 40)}, 76, ${0.04 + (i % 5) * 0.01})`;
        ctx.beginPath();
        ctx.arc(px + drift, py, 0.5 + (i % 3) * 0.4, 0, 6.28);
        ctx.fill();
      }
    }
  }

  function drawSubstrate(state, t) {
    const { cx, bw, baseY, subY } = L;
    const w = bw - 10;
    ctx.save();
    ctx.beginPath();
    ctx.rect(cx - bw / 2, subY - 6, bw, baseY - subY + 6);
    ctx.clip();

    const g = ctx.createLinearGradient(0, subY, 0, baseY);
    g.addColorStop(0, 'rgba(90,68,42,0.92)');
    g.addColorStop(0.3, 'rgba(60,45,28,0.97)');
    g.addColorStop(1, 'rgba(22,16,10,1)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(cx - w / 2, subY + 14);
    for (let x = -w / 2; x <= w / 2; x += 6) {
      const y = subY + 8 + Math.sin(x * 0.045) * 4 + Math.sin(x * 0.013 + 1) * 6;
      ctx.lineTo(cx + x, y);
    }
    ctx.lineTo(cx + w / 2, baseY);
    ctx.lineTo(cx - w / 2, baseY);
    ctx.closePath();
    ctx.fill();

    for (let i = 0; i < 130; i++) {
      const x = cx - w / 2 + ((i * 37.7) % w);
      const y = subY + 12 + ((i * 53.1) % (baseY - subY - 14));
      const r = 0.7 + (i % 4) * 0.65;
      const shade = 48 + (i % 7) * 8;
      ctx.fillStyle = `rgba(${shade + 26},${shade + 12},${shade - 6},0.5)`;
      ctx.beginPath();
      ctx.ellipse(x, y, r * 1.6, r, 0, 0, 6.28);
      ctx.fill();
    }

    const det = state ? state.pools.detritus : 0;
    if (det > 0.1) {
      ctx.fillStyle = `rgba(104,86,52,${clamp(det / 9, 0, 0.42)})`;
      ctx.beginPath();
      ctx.ellipse(cx, subY + 10, w * 0.44, 8, 0, 0, 6.28);
      ctx.fill();
    }
    ctx.restore();
  }

  function drawLife(state, t) {
    if (ECO.life) ECO.life.draw(ctx, state, t, L);
  }

  function drawInnerCaustics(t) {
    const { cx, bw, subY, baseY } = L;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.beginPath();
    ctx.rect(cx - bw / 2, subY - 26, bw, baseY - subY + 26);
    ctx.clip();
    ctx.filter = 'blur(2.2px)';
    for (let i = 0; i < 3; i++) {
      ctx.beginPath();
      for (let x = -bw / 2; x <= bw / 2; x += 4) {
        const y = subY + 6 + i * 6 +
          Math.sin(x * 0.060 + t * 0.9 + i * 1.7) * 2.6 +
          Math.sin(x * 0.132 - t * 1.2 + i) * 1.3;
        if (x === -bw / 2) ctx.moveTo(cx + x, y); else ctx.lineTo(cx + x, y);
      }
      ctx.strokeStyle = `rgba(246,216,162,${0.11 - i * 0.026})`;
      ctx.lineWidth = 2.3 - i * 0.5;
      ctx.stroke();
    }
    // 水底跳动的亮斑
    ctx.filter = 'blur(4px)';
    for (let i = 0; i < 16; i++) {
      const u = ((i * 37) % 100) / 100;
      const px = cx - bw / 2 + 24 + u * (bw - 48) + Math.sin(t * 0.5 + i * 1.3) * 7;
      const py = subY - 4 + Math.sin(t * 0.75 + i * 1.9) * 4 + (i % 3) * 4;
      const rr2 = 4 + (i % 4) * 3;
      ctx.fillStyle = `rgba(250,220,164,${0.045 + (i % 3) * 0.018})`;
      ctx.beginPath();
      ctx.ellipse(px, py, rr2 * 1.7, rr2 * 0.65, 0.32, 0, 6.28);
      ctx.fill();
    }
    ctx.filter = 'none';
    ctx.restore();
  }

  function drawWaterSurface(state, t) {
    const { waterY, cx, bw } = L;
    const halfW = bw / 2 - 3;
    ctx.save();

    // 水线厚度：暗边 + 亮边
    ctx.fillStyle = 'rgba(4,10,9,0.30)';
    ctx.fillRect(cx - halfW, waterY + 2, halfW * 2, 3.5);
    ctx.fillStyle = 'rgba(236,248,240,0.30)';
    ctx.fillRect(cx - halfW, waterY - 1.2, halfW * 2, 1.1);

    ctx.beginPath();
    ctx.ellipse(cx, waterY, halfW, 6.5, 0, 0, 6.28);
    const sg = ctx.createLinearGradient(cx - halfW, waterY, cx + halfW, waterY);
    sg.addColorStop(0, 'rgba(140,188,172,0.05)');
    sg.addColorStop(0.52, 'rgba(186,222,206,0.10)');
    sg.addColorStop(0.86, 'rgba(230,246,228,0.24)');
    sg.addColorStop(1, 'rgba(150,196,180,0.07)');
    ctx.fillStyle = sg;
    ctx.fill();

    ctx.beginPath();
    ctx.ellipse(cx, waterY, halfW * 0.95, 4.6, 0, Math.PI * 1.02, Math.PI * 1.98);
    ctx.strokeStyle = 'rgba(238,250,242,0.18)';
    ctx.lineWidth = 0.9;
    ctx.stroke();

    ctx.beginPath();
    for (let x = -halfW; x <= halfW; x += 3) {
      const y = waterY + Math.sin(x * 0.085 + t * 1.05) * 1.15 + Math.sin(x * 0.2 - t * 0.65) * 0.5;
      if (x === -halfW) ctx.moveTo(cx + x, y); else ctx.lineTo(cx + x, y);
    }
    ctx.strokeStyle = 'rgba(220,240,230,0.08)';
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.restore();
  }

  function drawInnerGlass(t) {
    const { cx, bw, top, baseY, waterY, bh } = L;
    const halfW = bw / 2;

    const air = ctx.createLinearGradient(0, top, 0, waterY);
    air.addColorStop(0, 'rgba(150,176,166,0.05)');
    air.addColorStop(0.6, 'rgba(120,150,140,0.02)');
    air.addColorStop(1, 'rgba(160,190,178,0.06)');
    ctx.fillStyle = air;
    ctx.fillRect(cx - halfW, top, bw, waterY - top);

    // 空气腔里灯的暖反光
    const warm = ctx.createLinearGradient(cx + halfW * 0.15, 0, cx + halfW, 0);
    warm.addColorStop(0, 'rgba(255,220,166,0)');
    warm.addColorStop(0.7, 'rgba(255,220,166,0.05)');
    warm.addColorStop(1, 'rgba(255,220,166,0.10)');
    ctx.fillStyle = warm;
    ctx.fillRect(cx + halfW * 0.15, top, halfW * 0.85, waterY - top);

    const lg = ctx.createLinearGradient(cx - halfW, 0, cx - halfW + 34, 0);
    lg.addColorStop(0, 'rgba(2,6,5,0.62)');
    lg.addColorStop(1, 'rgba(2,6,5,0)');
    ctx.fillStyle = lg;
    ctx.fillRect(cx - halfW, waterY, 34, baseY - waterY);

    const rg = ctx.createLinearGradient(cx + halfW - 30, 0, cx + halfW, 0);
    rg.addColorStop(0, 'rgba(2,6,5,0)');
    rg.addColorStop(1, 'rgba(2,6,5,0.58)');
    ctx.fillStyle = rg;
    ctx.fillRect(cx + halfW - 30, waterY, 30, baseY - waterY);

    const glow = ctx.createLinearGradient(0, waterY, 0, waterY + 44);
    glow.addColorStop(0, 'rgba(220,244,232,0.10)');
    glow.addColorStop(1, 'rgba(220,244,232,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(cx - halfW, waterY, bw, 44);

    for (const d of droplets) {
      const px = cx + (d.u - 0.5) * bw * 0.82;
      const py = top + bh * 0.20 + d.v * (waterY - top - bh * 0.18);
      const r = d.r;
      ctx.fillStyle = `rgba(210,235,226,${d.a})`;
      ctx.beginPath();
      ctx.ellipse(px, py, r * 0.8, r, 0, 0, 6.28);
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.beginPath();
      ctx.arc(px - r * 0.25, py - r * 0.3, r * 0.26, 0, 6.28);
      ctx.fill();
    }
  }

  function drawGlassEdge(t, state) {
    const { cx, bw, top, baseY, bh } = L;
    const halfW = bw / 2;

    ctx.save();
    bottlePath(ctx, 0);
    ctx.clip();

    const hl = ctx.createLinearGradient(cx - halfW + 3, 0, cx - halfW + 26, 0);
    hl.addColorStop(0, 'rgba(245,255,250,0.32)');
    hl.addColorStop(0.5, 'rgba(245,255,250,0.10)');
    hl.addColorStop(1, 'rgba(245,255,250,0)');
    ctx.fillStyle = hl;
    ctx.fillRect(cx - halfW + 3, top + 10, 23, baseY - top - 16);

    ctx.fillStyle = 'rgba(240,250,246,0.13)';
    ctx.fillRect(cx + halfW - 6, top + 12, 2.2, baseY - top - 20);

    ctx.restore();

    ctx.save();
    bottlePath(ctx, 0);
    ctx.strokeStyle = 'rgba(206,230,222,0.34)';
    ctx.lineWidth = 1.3;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255,250,238,0.10)';
    ctx.lineWidth = 3.5;
    ctx.stroke();
    ctx.restore();

    ctx.save();
    bottlePath(ctx, 0);
    ctx.clip();
    const bg2 = ctx.createLinearGradient(0, baseY - 26, 0, baseY);
    bg2.addColorStop(0, 'rgba(230,240,235,0.02)');
    bg2.addColorStop(0.62, 'rgba(230,240,235,0.05)');
    bg2.addColorStop(1, 'rgba(245,252,248,0.10)');
    ctx.fillStyle = bg2;
    ctx.fillRect(cx - halfW, baseY - 32, bw, 32);
    ctx.restore();
  }

  function drawCork(t) {
    const { cx, bw, top, bh } = L;
    const nw = (bw / 2) * 0.335;
    const hh = bh * 0.050;
    const w = nw * 1.96;

    ctx.save();
    ctx.strokeStyle = 'rgba(214,236,228,0.34)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(cx, top + bh * 0.006, nw * 1.10, 5, 0, 0, 6.28);
    ctx.stroke();

    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(cx, top + bh * 0.028, w * 0.52, 4, 0, 0, 6.28);
    ctx.fill();

    const g = ctx.createLinearGradient(cx - w / 2, 0, cx + w / 2, 0);
    g.addColorStop(0, '#382516');
    g.addColorStop(0.2, '#6d4b28');
    g.addColorStop(0.48, '#9a6f3f');
    g.addColorStop(0.76, '#61421f');
    g.addColorStop(1, '#2c1d10');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.moveTo(cx - w * 0.46, top + bh * 0.012);
    ctx.lineTo(cx + w * 0.46, top + bh * 0.012);
    ctx.lineTo(cx + w / 2, top - hh + 3);
    ctx.quadraticCurveTo(cx, top - hh - 5, cx - w / 2, top - hh + 3);
    ctx.closePath();
    ctx.fill();

    ctx.strokeStyle = 'rgba(52,34,18,0.45)';
    ctx.lineWidth = 0.8;
    for (let i = 1; i < 5; i++) {
      const yy = top - hh * i / 5;
      ctx.beginPath();
      ctx.moveTo(cx - w * (0.49 - i * 0.006), yy);
      ctx.lineTo(cx + w * (0.49 - i * 0.006), yy);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(132,98,58,0.5)';
    ctx.beginPath();
    ctx.ellipse(cx, top - hh - 1, w * 0.48, 4, 0, 0, 6.28);
    ctx.fill();
    ctx.restore();
  }

  function drawBottleShadow(t, state) {
    const { cx, baseY, bw } = L;
    ctx.save();
    // 1) 向左拉长的投影（光源在右上）
    ctx.save();
    ctx.translate(cx - bw * 0.20, baseY + 14);
    ctx.scale(1, 0.085);
    const cast = ctx.createRadialGradient(-bw * 0.05, 0, 6, -bw * 0.05, 0, bw * 0.95);
    cast.addColorStop(0, 'rgba(0,0,0,0.60)');
    cast.addColorStop(0.45, 'rgba(0,0,0,0.26)');
    cast.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = cast;
    ctx.beginPath();
    ctx.arc(-bw * 0.05, 0, bw * 0.95, 0, 6.28);
    ctx.fill();
    ctx.restore();

    // 2) 紧贴瓶底的接触阴影：这是"落地感"的关键
    ctx.save();
    ctx.translate(cx, baseY - 1);
    ctx.scale(1, 0.075);
    const contact = ctx.createRadialGradient(0, 0, 4, 0, 0, bw * 0.60);
    contact.addColorStop(0, 'rgba(0,0,0,0.82)');
    contact.addColorStop(0.45, 'rgba(0,0,0,0.44)');
    contact.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = contact;
    ctx.beginPath();
    ctx.arc(0, 0, bw * 0.60, 0, 6.28);
    ctx.fill();
    ctx.restore();

    // 3) 瓶底下方的一条暗压边
    const ao = ctx.createLinearGradient(0, baseY - 4, 0, baseY + 12);
    ao.addColorStop(0, 'rgba(0,0,0,0)');
    ao.addColorStop(0.35, 'rgba(0,0,0,0.34)');
    ao.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = ao;
    ctx.fillRect(cx - bw * 0.54, baseY - 4, bw * 1.08, 16);

    // 4) 桌面上的微弱反射光（收小一点）
    const refl = ctx.createRadialGradient(cx, baseY + 8, 4, cx, baseY + 8, bw * 0.55);
    refl.addColorStop(0, 'rgba(70,130,116,0.13)');
    refl.addColorStop(1, 'rgba(70,130,116,0)');
    ctx.fillStyle = refl;
    ctx.beginPath();
    ctx.ellipse(cx, baseY + 10, bw * 0.48, 11, 0, 0, 6.28);
    ctx.fill();
    ctx.restore();
  }

  // 瓶子画完之后再压一道"接触暗部"，压在瓶底外沿与桌面的交界上
  function drawBaseContact(t) {
    const { cx, baseY, bw } = L;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(cx - bw * 0.50, baseY - 12);
    ctx.lineTo(cx + bw * 0.50, baseY - 12);
    ctx.lineTo(cx + bw * 0.55, baseY + 10);
    ctx.lineTo(cx - bw * 0.55, baseY + 10);
    ctx.closePath();
    const g = ctx.createLinearGradient(0, baseY - 14, 0, baseY + 11);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.42, 'rgba(0,0,0,0.22)');
    g.addColorStop(0.60, 'rgba(0,0,0,0.46)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fill();
    ctx.restore();
  }

  function drawCoaster() {
    const { cx, bw, baseY } = L;
    const w = bw * 0.94;
    ctx.save();
    const g = ctx.createLinearGradient(0, baseY - 16, 0, baseY + 4);
    g.addColorStop(0, '#4a3119');
    g.addColorStop(0.35, '#33210f');
    g.addColorStop(1, '#1a1009');
    ctx.fillStyle = g;
    rr(ctx, cx - w / 2, baseY - 15, w, 17, 5);
    ctx.fill();
    ctx.strokeStyle = 'rgba(214,178,116,0.18)';
    ctx.lineWidth = 1;
    rr(ctx, cx - w / 2, baseY - 15, w, 17, 5);
    ctx.stroke();
    ctx.fillStyle = 'rgba(232,196,132,0.12)';
    ctx.fillRect(cx - w / 2 + 8, baseY - 13, w - 16, 1.4);
    ctx.restore();
  }

  function drawNameplate() {
    const { cx, baseY } = L;
    const w = 124, h = 18, y = baseY + 14;
    const x0 = cx - 196;
    ctx.save();
    const g = ctx.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, 'rgba(166,132,74,0.62)');
    g.addColorStop(0.45, 'rgba(116,86,44,0.62)');
    g.addColorStop(1, 'rgba(68,48,24,0.66)');
    ctx.fillStyle = g;
    rr(ctx, x0, y, w, h, 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(40,28,14,0.6)';
    ctx.lineWidth = 1;
    rr(ctx, x0, y, w, h, 2);
    ctx.stroke();

    ctx.fillStyle = 'rgba(34,24,12,0.8)';
    ctx.font = '600 8px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('E C O S P H E R E  7', x0 + w / 2, y + 12);
    ctx.restore();
  }

  function drawDeskGlow(t) {
    const { cx, baseY, bw } = L;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const g = ctx.createRadialGradient(cx + bw * 0.5, baseY - 40, 10, cx + bw * 0.55, baseY + 16, bw * 1.45);
    g.addColorStop(0, 'rgba(240,190,126,0.13)');
    g.addColorStop(1, 'rgba(240,190,126,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(cx + bw * 0.55, baseY + 20, bw * 1.35, 74, 0, 0, 6.28);
    ctx.fill();
    ctx.restore();
  }

  /* ---------------- 台灯（画内，右上） ---------------- */
  function drawLamp(t, state) {
    let day = 1;
    if (state && !state.env.alwaysOn) {
      const hour = (state.t / 3600) % 24;
      day = Math.max(0, Math.sin((hour - 6) / 12 * Math.PI));
    }
    const lit = state ? clamp(state.env.lamp * (0.45 + 0.55 * day), 0.08, 1) : 0.7;
    const mountX = 1248, jointY = 96, armX = 1112, armY = 136;
    const shadeX = 1074, shadeY = 200;

    ctx.save();
    // 竖杆
    const rod = ctx.createLinearGradient(mountX - 4, 0, mountX + 4, 0);
    rod.addColorStop(0, '#5a4221');
    rod.addColorStop(0.35, '#c8a05c');
    rod.addColorStop(0.7, '#8a6a35');
    rod.addColorStop(1, '#3f2c13');
    ctx.fillStyle = rod;
    ctx.fillRect(mountX - 4, -40, 8, jointY + 40);

    // 关节
    const joint = (x, y, r) => {
      const g = ctx.createRadialGradient(x - r * 0.3, y - r * 0.3, 1, x, y, r);
      g.addColorStop(0, '#e8c988');
      g.addColorStop(0.6, '#a9823f');
      g.addColorStop(1, '#4c3517');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 6.28);
      ctx.fill();
      ctx.strokeStyle = 'rgba(30,20,10,0.5)';
      ctx.lineWidth = 1;
      ctx.stroke();
    };

    // 斜臂
    ctx.strokeStyle = '#b08a4a';
    ctx.lineWidth = 6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(mountX, jointY);
    ctx.lineTo(armX, armY);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(240,208,150,0.35)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(mountX, jointY - 1.5);
    ctx.lineTo(armX, armY - 1.5);
    ctx.stroke();

    joint(mountX, jointY, 9);
    joint(armX, armY, 7);

    // 灯罩：锥形，开口朝下偏左
    ctx.save();
    ctx.translate(armX, armY);
    ctx.rotate(0.28);
    const cone = ctx.createLinearGradient(-40, -10, 40, 60);
    cone.addColorStop(0, '#4a3218');
    cone.addColorStop(0.4, '#b98c4c');
    cone.addColorStop(0.75, '#8a6330');
    cone.addColorStop(1, '#3a2711');
    ctx.fillStyle = cone;
    ctx.beginPath();
    ctx.moveTo(-6, -6);
    ctx.quadraticCurveTo(-34, 30, -42, 62);
    ctx.quadraticCurveTo(0, 74, 42, 62);
    ctx.quadraticCurveTo(34, 30, 6, -6);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = 'rgba(40,26,12,0.55)';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // 内壁与灯泡
    const inner = ctx.createRadialGradient(0, 52, 2, 0, 52, 44);
    inner.addColorStop(0, `rgba(255,244,206,${0.85 * lit + 0.1})`);
    inner.addColorStop(0.45, `rgba(255,214,150,${0.5 * lit + 0.06})`);
    inner.addColorStop(1, 'rgba(120,78,30,0.25)');
    ctx.fillStyle = inner;
    ctx.beginPath();
    ctx.ellipse(0, 58, 40, 14, 0, 0, 6.28);
    ctx.fill();

    // 口沿高光
    ctx.beginPath();
    ctx.ellipse(0, 62, 42, 15, 0, 0, 6.28);
    ctx.strokeStyle = 'rgba(255,226,170,0.45)';
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.restore();

    // 灯口世界坐标
    const ex = armX - Math.sin(0.28) * 60;
    const ey = armY + Math.cos(0.28) * 60;

    // 光晕
    ctx.globalCompositeOperation = 'lighter';
    const gg = ctx.createRadialGradient(ex, ey, 2, ex, ey, 200);
    gg.addColorStop(0, `rgba(255,230,176,${0.6 * lit + 0.12})`);
    gg.addColorStop(0.22, 'rgba(255,212,150,0.18)');
    gg.addColorStop(1, 'rgba(255,212,150,0)');
    ctx.fillStyle = gg;
    ctx.beginPath();
    ctx.arc(ex, ey, 200, 0, 6.28);
    ctx.fill();
    ctx.restore();
  }

  function drawCaustics(t, state) {
    const { cx, baseY, bw } = L;
    const intensity = state ? clamp(0.3 + state.env.lamp * 0.8, 0, 1) : 0.6;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.beginPath();
    ctx.rect(cx - bw * 1.5, baseY + 2, bw * 3.0, 80);
    ctx.clip();
    ctx.filter = 'blur(2.6px)';

    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      for (let x = -bw * 1.4; x <= bw * 1.4; x += 5) {
        const y = baseY + 26 + i * 13 +
          Math.sin(x * 0.042 + t * 0.85 + i * 2.1) * 4.5 +
          Math.sin(x * 0.105 - t * 1.25 + i) * 2.2;
        if (x === -bw * 1.4) ctx.moveTo(cx + x, y); else ctx.lineTo(cx + x, y);
      }
      ctx.strokeStyle = `rgba(240,196,132,${(0.07 - i * 0.014) * intensity})`;
      ctx.lineWidth = 2.6 - i * 0.5;
      ctx.stroke();
    }
    ctx.filter = 'none';
    ctx.restore();
  }

  function drawLightCone(t, state) {
    const { cx, baseY, bw } = L;
    let day = 1;
    if (state && !state.env.alwaysOn) {
      const hour = (state.t / 3600) % 24;
      day = Math.max(0, Math.sin((hour - 6) / 12 * Math.PI));
    }
    const lit = state ? clamp(state.env.lamp * (0.45 + 0.55 * day), 0.12, 1) : 0.7;
    const lx = LAMP_POS.x, ly = LAMP_POS.y;
    if (OFF('nolight')) return;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';

    // 关键：把瓶子轮廓挖空。水是半透明的，否则扇形亮光会从水体里透出来变成"光柱"
    ctx.beginPath();
    ctx.rect(0, 0, DW, DH);
    bottlePath(ctx, -2, true);
    ctx.clip('evenodd');

    // 1) 灯口的整体散射光晕（无硬边界，向上也有自然的余晖）
    const glow = ctx.createRadialGradient(lx, ly, 6, lx, ly, 780);
    glow.addColorStop(0, `rgba(255,228,172,${0.26 * lit})`);
    glow.addColorStop(0.16, `rgba(252,218,162,${0.115 * lit})`);
    glow.addColorStop(0.48, `rgba(248,208,150,${0.038 * lit})`);
    glow.addColorStop(1, 'rgba(248,208,150,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, DW, DH);

    // 2) 扇形散开的几束柔光：像从灯口放射出去
    ctx.filter = 'blur(26px)';
    for (let i = 0; i < 7; i++) {
      const ang = Math.PI / 2 + (i - 3) * 0.165 + Math.sin(t * 0.12 + i) * 0.006;
      const len = 620 + (i % 3) * 80;
      const x2 = lx + Math.cos(ang) * len;
      const y2 = ly + Math.sin(ang) * len;
      const w0 = 22, w1 = 84 + (i % 2) * 36;
      const g = ctx.createLinearGradient(lx, ly, x2, y2);
      g.addColorStop(0, `rgba(255,232,180,${0.13 * lit})`);
      g.addColorStop(0.5, `rgba(250,216,158,${0.045 * lit})`);
      g.addColorStop(1, 'rgba(250,216,158,0)');
      ctx.fillStyle = g;
      const nx = -Math.sin(ang), ny = Math.cos(ang);
      ctx.beginPath();
      ctx.moveTo(lx + nx * w0, ly + ny * w0);
      ctx.lineTo(lx - nx * w0, ly - ny * w0);
      ctx.lineTo(x2 - nx * w1, y2 - ny * w1);
      ctx.lineTo(x2 + nx * w1, y2 + ny * w1);
      ctx.closePath();
      ctx.fill();
    }
    ctx.filter = 'none';

    // 3) 桌面光池
    ctx.filter = 'blur(26px)';
    const pool = ctx.createRadialGradient(cx + bw * 0.5, baseY + 22, 10, cx + bw * 0.5, baseY + 22, bw * 1.15);
    pool.addColorStop(0, `rgba(255,214,150,${0.16 * lit})`);
    pool.addColorStop(0.5, `rgba(255,206,140,${0.06 * lit})`);
    pool.addColorStop(1, 'rgba(255,206,140,0)');
    ctx.fillStyle = pool;
    ctx.fillRect(cx - bw * 0.4, baseY - 40, bw * 2.2, 150);

    ctx.filter = 'none';
    ctx.restore();
  }

  function drawDust(t) {
    const lx = LAMP_POS.x, ly = LAMP_POS.y;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const d of dust) {
      const px = lerp(lx, L.cx - L.bw * 0.15, d.x) + Math.sin(t * d.s + d.p) * 10;
      const py = lerp(ly, L.baseY + 20, d.y) + Math.cos(t * d.s * 0.7 + d.p) * 8 - t * 2.2 % 40;
      const a = 0.07 + 0.12 * (0.5 + 0.5 * Math.sin(t * 0.9 + d.p));
      ctx.fillStyle = `rgba(255,228,182,${a})`;
      ctx.beginPath();
      ctx.arc(px, py, d.r, 0, 6.28);
      ctx.fill();
    }
    ctx.restore();
  }

  /* ---------------- 前景：挡住画面边缘，制造纵深 ---------------- */
  function drawForeground(t) {
    ctx.save();
    ctx.filter = 'blur(9px)';
    ctx.fillStyle = 'rgba(6,4,3,0.85)';
    ctx.beginPath();
    ctx.moveTo(0, DH);
    ctx.lineTo(0, 846);
    ctx.quadraticCurveTo(150, 812, 268, 862);
    ctx.quadraticCurveTo(330, 890, 380, DH);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(6,4,3,0.7)';
    ctx.beginPath();
    ctx.moveTo(DW, DH);
    ctx.lineTo(DW, 858);
    ctx.quadraticCurveTo(1520, 832, 1452, 878);
    ctx.quadraticCurveTo(1412, 904, 1390, DH);
    ctx.closePath();
    ctx.fill();
    ctx.filter = 'none';
    ctx.restore();
  }

  function drawGrain() {
    if (!grainPat) return;
    ctx.save();
    ctx.globalAlpha = 0.05;
    ctx.globalCompositeOperation = 'overlay';
    ctx.fillStyle = ctx.createPattern(grainPat, 'repeat');
    ctx.fillRect(0, 0, W, H);
    ctx.restore();
  }

  function drawVignette() {
    const g = ctx.createRadialGradient(W * 0.5, H * 0.46, Math.min(W, H) * 0.26, W * 0.5, H * 0.46, Math.max(W, H) * 0.72);
    g.addColorStop(0, 'rgba(0,0,0,0)');
    g.addColorStop(0.62, 'rgba(0,0,0,0.20)');
    g.addColorStop(1, 'rgba(0,0,0,0.78)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);
  }

  ECO.render = {
    init, resize, draw,
    DW, DH,
    toScreen(x, y) {
      return {
        x: (x - cam.x) * scale * cam.z + W / 2 + cam.shakeX,
        y: (y - cam.y) * scale * cam.z + H / 2 + cam.shakeY
      };
    },
    setCamera,
    get view() {
      return {
        scale, ox, oy, W, H, dpr,
        cam: { z: cam.z, x: cam.x, y: cam.y, shakeX: cam.shakeX, shakeY: cam.shakeY }
      };
    },
    get layout() { return L; },
    get scale() { return scale; },
    get ctx() { return ctx; }
  };
})(typeof window !== 'undefined' ? window : globalThis);
