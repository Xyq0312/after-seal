/*
 * 瓶内生命 v2
 * 鱼：脊椎行波 + 尾鳍摆动；虾：爬行 + 触须；螺：腹足爬行
 * 水草：分层 + 叶片摆动；气泡与碎屑
 */
(function (root) {
  'use strict';
  const ECO = root.ECO || (root.ECO = {});
  const SP = ECO.params.SPECIES;

  const motion = new Map();
  let meal = null;
  function feedAt(x) { meal={x,start:performance.now()}; }
  let bubbles = [];
  let spawnAcc = 0;

  const clamp = (v, a, b) => v < a ? a : (v > b ? b : v);
  const rnd = (s) => {
    const x = Math.sin(s * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
  };

  function ensure(a, L) {
    let m = motion.get(a.uid);
    if (!m) {
      const h1 = Math.abs(Math.sin(a.uid * 12.9898) * 43758.5453) % 1;
      const h2 = Math.abs(Math.sin(a.uid * 78.233) * 43758.5453) % 1;
      const isFish = a.sp === 'fish';
      const isShrimp = a.sp === 'shrimp' || a.sp === 'dragonfly';
      m = {
        x: a.release == null ? (h1 - 0.5) * 0.62 : a.release / (L.bw * .86),
        y: isFish ? 0.16 + h2 * 0.42 : isShrimp ? 0.78 + h2 * 0.16 : 0.88 + h2 * 0.06,
        vx: (rnd(a.uid) - 0.5) * 0.02,
        vy: 0,
        dir: rnd(a.uid * 3) > 0.5 ? 1 : -1,
        phase: rnd(a.uid * 7) * 6.28,
        tx: 0, ty: 0, t: 0,
        speed: 0.02 + rnd(a.uid * 5) * 0.02
      };
      m.tx = m.x; m.ty = m.y;
      motion.set(a.uid, m);
    }
    return m;
  }

  function geom(L) {
    const { cx, bw, waterY, subY } = L;
    return {
      x: u => cx + u * bw * 0.86,
      y: v => waterY + 8 + v * (subY - waterY - 12),
      w: bw,
      h: subY - waterY
    };
  }

  /* ================= 水草 ================= */
  function leafShape(ctx, x, y, len, ang, bend, width, color, mid) {
    const ex = x + Math.cos(ang) * len;
    const ey = y + Math.sin(ang) * len;
    const mx = x + Math.cos(ang) * len * 0.55 - Math.sin(ang) * bend;
    const my = y + Math.sin(ang) * len * 0.55 + Math.cos(ang) * bend;
    const nx = -Math.sin(ang) * width;
    const ny = Math.cos(ang) * width;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.quadraticCurveTo(mx + nx, my + ny, ex, ey);
    ctx.quadraticCurveTo(mx - nx, my - ny, x, y);
    ctx.fillStyle = color;
    ctx.fill();
    if (mid) {
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.quadraticCurveTo(mx, my, ex, ey);
      ctx.strokeStyle = mid;
      ctx.lineWidth = 0.5;
      ctx.stroke();
    }
  }

  function plantCeratophyllum(ctx, state, t, L, amount, back) {
    const g = geom(L);
    const n = back ? 4 : clamp(Math.round(3 + amount / 6), 3, 9);
    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 0; i < n; i++) {
      const seed = i * 7.31 + (back ? 40 : 0);
      const u = (i / Math.max(1, n - 1) - 0.5) * 0.86 + (rnd(seed) - 0.5) * 0.06;
      const baseY = g.y(0.995);
      const h = (0.34 + rnd(seed * 2.1) * 0.55) * g.h * (0.75 + Math.min(1, amount / 28) * 0.4);
      const lean = (rnd(seed * 3.3) - 0.5) * 0.16;
      const sway = Math.sin(t * 0.42 + i * 1.7) * 0.022;
      const topX = g.x(u + lean + sway);
      const topY = baseY - h;
      const bx = g.x(u), by0 = baseY;

      ctx.beginPath();
      ctx.moveTo(bx, by0);
      ctx.bezierCurveTo(
        bx + lean * 40, baseY - h * 0.35,
        bx + lean * 70 + Math.sin(t * 0.4 + i) * 7, baseY - h * 0.72,
        topX, topY
      );
      ctx.strokeStyle = back ? 'rgba(30,52,24,0.55)' : 'rgba(52,82,34,0.92)';
      ctx.lineWidth = back ? 1.2 : 1.7;
      ctx.stroke();

      const nodes = Math.max(3, Math.floor(h / 15));
      for (let k = 1; k < nodes; k++) {
        const v = k / nodes;
        const nx = bx + lean * 70 * v + Math.sin(t * 0.4 + i + v * 2.2) * 7 * v;
        const ny = baseY - h * v;
        const spread = (9 + Math.sin(v * Math.PI) * 9) * (0.85 + rnd(seed + k) * 0.35);
        for (let s = 0; s < 4; s++) {
          const side = s % 2 === 0 ? -1 : 1;
          const tier = s < 2 ? 0 : 1;
          const base = side > 0 ? -0.58 : Math.PI + 0.58;
          const ang = base + (tier ? -0.16 : 0.14) + Math.sin(t * 0.9 + k + i) * 0.10;
          const len = spread * (1.0 + rnd(seed * 3 + k * 7 + s) * 0.55) * (tier ? 0.82 : 1);
          const col = back
            ? `rgba(30,50,24,${0.30 - v * 0.1})`
            : `rgba(${54 + k % 4 * 6},${88 + k % 3 * 5},${34},${0.62 - v * 0.18})`;
          leafShape(ctx, nx, ny, len, ang, side * 3.2, 1.7 + (1 - v) * 0.7, col,
            back ? null : 'rgba(96,126,58,0.25)');
        }
      }
    }
    ctx.restore();
  }

  function plantMoss(ctx, state, t, L, amount) {
    const g = geom(L);
    const n = clamp(Math.round(6 + amount * 1.4), 6, 48);
    for (let i = 0; i < n; i++) {
      const u = (rnd(i * 5.1) - 0.5) * 0.84;
      const v = 0.84 + rnd(i * 2.3) * 0.14;
      const x = g.x(u), y = g.y(v);
      const r = 2 + rnd(i * 7) * 3.2;
      const sway = Math.sin(t * 0.7 + i) * 0.7;
      ctx.fillStyle = `rgba(${46 + i % 4 * 6},${74 + i % 5 * 5},${34},${0.55 + rnd(i) * 0.2})`;
      ctx.beginPath();
      ctx.ellipse(x + sway, y, r * 1.3, r * 0.85, rnd(i * 9) * 3, 0, 6.28);
      ctx.fill();
      ctx.strokeStyle = 'rgba(24,38,20,0.35)';
      ctx.lineWidth = 0.7;
      ctx.stroke();
    }
  }

  function plantFloat(ctx, state, t, L, amount) {
    const { cx, bw, waterY } = L;
    const n = clamp(Math.round(2 + amount * 0.6), 2, 9);
    for (let i = 0; i < n; i++) {
      const u = (rnd(i * 3.3) - 0.5) * 0.8;
      const x = cx + u * bw * 0.88 + Math.sin(t * 0.32 + i) * 2.2;
      const y = waterY - 2 + rnd(i * 9) * 3;
      const r = 3.4 + rnd(i * 4) * 2.2;
      ctx.fillStyle = `rgba(${78 + i % 3 * 8},${110 + i % 4 * 6},${48},0.88)`;
      ctx.beginPath();
      ctx.ellipse(x, y, r, r * 0.6, 0, 0, 6.28);
      ctx.fill();
      ctx.strokeStyle = 'rgba(34,52,22,0.5)';
      ctx.lineWidth = 0.7;
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x, y + r * 0.5);
      ctx.lineTo(x + Math.sin(t * 0.6 + i) * 1.5, y + r * 0.5 + 5);
      ctx.strokeStyle = 'rgba(58,84,34,0.45)';
      ctx.stroke();
    }
  }

  // Anchors are horizontal offsets from the bottle centre, not screen pixels.
  function rootPosition(L,x) {
    return {x:L.cx+x,y:L.subY+11+4*Math.sin(x*.045)+6*Math.sin(x*.013+1)};
  }
  function drawScape(c, state, t, L) {
    const items = state.scape, parts = new Set();
    for (const {id, x, flip, size=1, initialX=x} of items) {
      const seed = Math.abs(initialX) + 7;
      const pos=rootPosition(L,x);
      c.save(); c.translate(pos.x,pos.y);
      c.scale((initialX > 0 ? -1 : 1)*(flip?-1:1)*size,size);
      if (id === 'rock') {
        const s = .75 + rnd(seed) * .64;
        c.scale(s,s);
        const stone=c.createLinearGradient(0,-43,0,2);
        stone.addColorStop(0,'#a0a790'); stone.addColorStop(.35,'#69726b'); stone.addColorStop(1,'#25353a');
        c.fillStyle='#101e22aa'; c.beginPath(); c.ellipse(0,0,44,6,0,0,6.29); c.fill();
        c.fillStyle=stone; c.fill(new Path2D('M-38 0L-31 -23L-10 -41L12 -37L31 -20L39 -2Q7 6 -38 0'));
        c.fillStyle='#15252a65'; c.fill(new Path2D('M-38 0L-31 -23L-10 -41L-16 -20L-6 -13L-10 1Z M12 -37L31 -20L39 -2L21 -9Z'));
        c.fillStyle='#e6e3b945'; c.fill(new Path2D('M-31 -23L-10 -41L12 -37L0 -35L-10 -36Z'));
        for(let i=0;i<32;i++) { c.fillStyle=i%2?'#afc49055':'#182b3144'; c.fillRect(rnd(seed+i)*32-16,-rnd(i*3)*28-3,2.6,1); }
      } else if (id === 'wood') {
        c.lineCap='round'; c.lineJoin='round';
        for(const [d,w] of [['M-24 1 Q-9 -31 16 -33 Q39 -36 47 -75 L78 -112',13],['M-8 -19 Q12 -59 3 -83 L10 -108',6],['M39 -56 Q69 -64 84 -84',4],['M-25 1 L-49 -3 M-15 -3 Q1 -17 24 -1',6]]) {
          const branch=new Path2D(d);
          for(const [ink,width] of [['#291d19',w+3],['#69432b',w],['#aa794444',w*.42],['#ecba764d',.8]]) {
            c.strokeStyle=ink; c.lineWidth=width; c.stroke(branch);
          }
        }
      } else {
        parts.add(id);
        const amount=(state.flora[id]||0)/items.filter(p=>p.id===id).length;
        if(amount>.05) {
          const moss=id==='moss', h=moss?30:165+rnd(seed)*103;
          const growth=clamp(Math.sqrt(amount/(moss?5:8)),.12,1.23);
          c.scale(1,growth);
          for(let j=0;j<(moss?21:4);j++) {
            const base=moss?j*3-30:j*7-11, height=h*(.52+.48*rnd(seed+j*18));
            c.save(); c.translate(base,0); c.rotate(base*.012+Math.sin(t*.73+seed+j)*.041);
            const g=c.createLinearGradient(0,0,0,-height);
            g.addColorStop(0,'#1c4136'); g.addColorStop(.58,moss?'#719649':'#42815c'); g.addColorStop(1,moss?'#aecf75':'#b4d782');
            c.fillStyle=g; c.fillRect(-.9,-height,1.8,height);
            for(let y=0;y<height;y+=moss?4:9) for(const sign of [-1,1]) {
              const v=y/height, len=(moss?10:24)*(1-.55*v)*(.65+rnd(seed+y+sign)*.6);
              leafShape(c,0,-y,len,-1.57+sign*(.7+.5*(1-v)),sign*2.6,moss?2.6:4.2,g,'#f5edb446');
            }
            c.restore();
          }
        }
      }
      c.restore();
    }
    return parts;
  }

  function drawFlora(ctx, state, t, L) {
    if (!state) return;
    const f = state.flora;
    const placed = state.scape && drawScape(ctx,state,t,L);
    if (!placed?.has('ceratophyllum') && (f.ceratophyllum || 0) > 0.05) {
      plantCeratophyllum(ctx, state, t, L, f.ceratophyllum, true);
      plantCeratophyllum(ctx, state, t, L, f.ceratophyllum, false);
    }
    if (!placed?.has('moss') && (f.moss || 0) > 0.05) plantMoss(ctx, state, t, L, f.moss);
    if ((f.duckweed || 0) > 0.05) plantFloat(ctx, state, t, L, f.duckweed);
    if ((f.hyacinth || 0) > 0.05) plantFloat(ctx, state, t, L, f.hyacinth * 1.6);
  }

  /* ================= 行为 ================= */
  function wander(a, m, dt, L, state) {
    const isFish = a.sp === 'fish';
    const isShrimp = a.sp === 'shrimp' || a.sp === 'dragonfly';
    m.t -= dt;
    if (m.t <= 0) {
      m.t = 1.4 + Math.random() * 3.2;
      m.tx = (Math.random() - 0.5) * (isFish ? 0.78 : 0.7);
      m.ty = isFish
        ? 0.12 + Math.random() * 0.46
        : isShrimp ? 0.76 + Math.random() * 0.18 : 0.86 + Math.random() * 0.08;
    }
    const shallow=isFish && state.water.o2<3.6;
    const seeking=meal && !shallow && (isFish || isShrimp);
    const tx=seeking?clamp(meal.x/(L.bw*.86)+.032*Math.sin(a.uid*17),-.43,.43):m.tx;
    const dark=!state.env.alwaysOn && ECO.chem.dayLight(state.t/3600%24,state.env.photoperiod)===0;
    const resting=dark&&!seeking&&!shallow;
    const ty=shallow?.08:seeking?(isFish?clamp(meal.depth,.12,.57):.86):resting&&isFish?.52:m.ty;
    m.behavior=shallow?'溶氧偏低，正靠近水面。':seeking?'正向饲料落点靠近。':resting?'光照减弱，活动放缓。':null;
    const dx = tx - m.x, dy = ty - m.y;
    const dist = Math.hypot(dx, dy) || 1;
    const speed = m.speed * (a.health<50?.6:1) * (resting?.32:1) * (seeking||shallow?14*Math.min(1,dist*10):isFish&&state.scape?3:1);
    m.vx += (dx / dist) * speed * dt * 2.2;
    m.vy += (dy / dist) * speed * dt * 2.2;
    m.vx *= 0.94;
    m.vy *= 0.94;

    const cap = isFish ? 0.19 : 0.05;
    m.vx = clamp(m.vx, -cap, cap);
    m.vy = clamp(m.vy, -cap, cap);

    m.x += m.vx * dt * 2.2;
    m.y += m.vy * dt * 2.2;
    m.x = clamp(m.x, -0.44, 0.44);
    m.y = clamp(m.y, isFish ? 0.08 : 0.68, isFish ? 0.62 : 0.96);

    if (Math.abs(m.vx) > 0.004) m.dir = m.vx > 0 ? 1 : -1;
  }

  /* ================= 鱼 ================= */
  function drawFish(ctx, m, a, t, s) {
    const len = 66 * s;
    const N = 16;
    const sick = a.sick > 0 || a.health < 45;
    const phase = m.phase + t * 5.4;
    const nose = len * 0.48;
    const maxW = len * 0.185;
    const pts = [];
    const profile = u => {
      if (u < 0.30) return 0.62 + (u / 0.30) * 0.38;
      if (u < 0.56) return 1 - (u - 0.30) / 0.26 * 0.10;
      return 0.08 + 0.82 * Math.pow(1 - (u - 0.56) / 0.44, 0.72);
    };
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const x = nose - u * len * 0.96;
      const y = Math.sin(phase - u * 3.4) * len * (0.006 + u * u * 0.085);
      pts.push({ x, y, w: Math.max(1.2, maxW * profile(u)) });
    }

    const bodyPath = () => {
      ctx.beginPath();
      ctx.moveTo(pts[0].x + len * 0.02, pts[0].y - pts[0].w);
      for (let i = 1; i <= N; i++) {
        const p = pts[i], q = pts[i - 1];
        ctx.quadraticCurveTo((p.x + q.x) / 2, (p.y + q.y) / 2 - (p.w + q.w) / 2,
          p.x, p.y - p.w);
      }
      for (let i = N; i >= 0; i--) {
        const p = pts[i], q = pts[Math.min(N, i + 1)];
        ctx.quadraticCurveTo((p.x + q.x) / 2, (p.y + q.y) / 2 + (p.w + q.w) / 2,
          p.x, p.y + p.w);
      }
      ctx.closePath();
    };

    // 尾鳍
    const tail = pts[N], prev = pts[N - 2];
    const ang = Math.atan2(tail.y - prev.y, tail.x - prev.x);
    const flap = Math.sin(phase - 3.9) * 0.5;
    ctx.save();
    ctx.translate(tail.x, tail.y);
    // 尾鳍的局部几何朝 -x；让它对齐"身体向后的方向"（ang），需减去 π
    ctx.rotate(ang - Math.PI + flap * 0.22);
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(-len * 0.16, -len * 0.20 + flap * 8, -len * 0.34, -len * 0.24 + flap * 13);
    ctx.quadraticCurveTo(-len * 0.20, -len * 0.02, -len * 0.34, len * 0.24 + flap * 13);
    ctx.quadraticCurveTo(-len * 0.16, len * 0.20 + flap * 8, 0, 0);
    ctx.fillStyle = sick ? 'rgba(140,132,118,0.7)' : 'rgba(146,174,174,0.72)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(22,34,32,0.6)';
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.restore();

    // 身体
    bodyPath();
    const bg = ctx.createLinearGradient(0, -len * 0.24, 0, len * 0.24);
    if (sick) {
      bg.addColorStop(0, 'rgba(96,96,84,0.92)');
      bg.addColorStop(0.5, 'rgba(150,146,132,0.9)');
      bg.addColorStop(1, 'rgba(196,190,174,0.85)');
    } else {
      bg.addColorStop(0, 'rgba(56,84,90,0.95)');
      bg.addColorStop(0.42, 'rgba(132,164,166,0.95)');
      bg.addColorStop(1, 'rgba(222,230,222,0.9)');
    }
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.strokeStyle = 'rgba(16,28,26,0.85)';
    ctx.lineWidth = 1.15;
    ctx.stroke();

    // 条纹
    ctx.save();
    bodyPath();
    ctx.clip();
    for (let i = 0; i < 6; i++) {
      const u = 0.24 + i * 0.105;
      const px = nose - u * len * 0.96;
      ctx.beginPath();
      ctx.moveTo(px, -len * 0.3);
      ctx.quadraticCurveTo(px + len * 0.04, 0, px - len * 0.03, len * 0.3);
      ctx.strokeStyle = `rgba(22,44,62,${0.38 - i * 0.025})`;
      ctx.lineWidth = len * 0.042;
      ctx.stroke();
    }
    // 高光
    ctx.beginPath();
    ctx.moveTo(nose * 0.7, -len * 0.10);
    ctx.quadraticCurveTo(0, -len * 0.17, -len * 0.34, -len * 0.04);
    ctx.strokeStyle = 'rgba(250,255,250,0.30)';
    ctx.lineWidth = 1.8;
    ctx.stroke();
    ctx.restore();

    // 背鳍
    ctx.beginPath();
    ctx.moveTo(nose * 0.55, -maxW * 0.92);
    ctx.quadraticCurveTo(nose * 0.1, -len * 0.30, nose * 0.02, -maxW * 0.98);
    ctx.closePath();
    ctx.fillStyle = 'rgba(92,124,126,0.5)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(24,36,34,0.5)';
    ctx.lineWidth = 0.6;
    ctx.stroke();

    // 胸鳍
    const fin = Math.sin(t * 3.2 + m.phase) * 0.5;
    ctx.beginPath();
    ctx.moveTo(nose * 0.62, maxW * 0.42);
    ctx.quadraticCurveTo(nose * 0.45, maxW * (0.95 + fin * 0.25), nose * 0.24, maxW * 0.66);
    ctx.closePath();
    ctx.fillStyle = 'rgba(126,156,156,0.42)';
    ctx.fill();

    // 眼
    const eyeX = nose * 0.72;
    ctx.beginPath();
    ctx.arc(eyeX, -len * 0.028, len * 0.026, 0, 6.28);
    ctx.fillStyle = 'rgba(16,22,20,0.92)';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(eyeX + len * 0.007, -len * 0.04, len * 0.01, 0, 6.28);
    ctx.fillStyle = 'rgba(245,250,244,0.95)';
    ctx.fill();

    // 白点病
    if (a.infected && a.infected.ich) {
      for (let i = 0; i < 7; i++) {
        ctx.beginPath();
        ctx.arc(nose * (0.55 - i * 0.14), len * (Math.sin(i * 2.1) * 0.09), len * 0.014, 0, 6.28);
        ctx.fillStyle = 'rgba(248,246,236,0.92)';
        ctx.fill();
      }
    }
  }

  /* ================= 虾 ================= */
  function drawShrimp(ctx, m, a, t, s) {
    const L = 30 * s;
    const sick = a.sick > 0 || a.health < 45;
    const curl = Math.sin(t * 2.4 + m.phase) * 0.12;

    ctx.save();
    // 身体：从尾部到头部的一条弧
    const seg = [];
    for (let i = 0; i <= 6; i++) {
      const u = i / 6;
      const x = -L * 0.5 + u * L;
      const y = -Math.sin(u * 2.5) * L * 0.17 + curl * L * 0.26 * u;
      seg.push({ x, y, r: L * (0.175 - u * 0.045) });
    }
    ctx.beginPath();
    ctx.moveTo(seg[0].x, seg[0].y - seg[0].r);
    for (let i = 1; i < seg.length; i++) {
      const p = seg[i], q = seg[i - 1];
      ctx.quadraticCurveTo(q.x, q.y - q.r, (p.x + q.x) / 2, p.y - p.r);
    }
    for (let i = seg.length - 1; i >= 0; i--) {
      const p = seg[i];
      ctx.lineTo(p.x, p.y + p.r * 0.9);
    }
    ctx.closePath();
    const bg = ctx.createLinearGradient(0, -L * 0.2, 0, L * 0.2);
    bg.addColorStop(0, sick ? 'rgba(150,132,120,0.9)' : 'rgba(198,124,88,0.94)');
    bg.addColorStop(0.55, sick ? 'rgba(166,148,132,0.86)' : 'rgba(228,160,118,0.92)');
    bg.addColorStop(1, sick ? 'rgba(188,170,152,0.82)' : 'rgba(246,204,168,0.88)');
    ctx.fillStyle = bg;
    ctx.fill();
    ctx.strokeStyle = 'rgba(56,32,22,0.7)';
    ctx.lineWidth = 0.8;
    ctx.stroke();

    // 节
    for (let i = 1; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo(seg[i].x, seg[i].y - seg[i].r * 0.9);
      ctx.lineTo(seg[i].x + L * 0.01, seg[i].y + seg[i].r * 0.9);
      ctx.strokeStyle = 'rgba(70,40,26,0.35)';
      ctx.lineWidth = 0.6;
      ctx.stroke();
    }

    // 尾扇
    ctx.beginPath();
    ctx.moveTo(seg[0].x, seg[0].y);
    ctx.lineTo(seg[0].x - L * 0.2, seg[0].y - L * 0.12);
    ctx.lineTo(seg[0].x - L * 0.16, seg[0].y);
    ctx.lineTo(seg[0].x - L * 0.2, seg[0].y + L * 0.12);
    ctx.closePath();
    ctx.fillStyle = 'rgba(214,164,132,0.65)';
    ctx.fill();

    // 触须
    const ant = Math.sin(t * 1.6 + m.phase) * 0.25;
    ctx.strokeStyle = 'rgba(80,50,34,0.5)';
    ctx.lineWidth = 0.6;
    for (const k of [-1, 1]) {
      ctx.beginPath();
      const hx = seg[6].x, hy = seg[6].y;
      ctx.moveTo(hx, hy + k * 1.2);
      ctx.quadraticCurveTo(hx + L * 0.6, hy + k * L * (0.24 + ant), hx + L * 1.25, hy + k * L * (0.4 + ant * 1.6));
      ctx.stroke();
    }

    // 步足
    for (let i = 1; i < 6; i++) {
      const leg = Math.sin(t * 4.5 + i + m.phase) * 0.5;
      ctx.beginPath();
      ctx.moveTo(seg[i].x, seg[i].y + seg[i].r * 0.7);
      ctx.quadraticCurveTo(seg[i].x + leg, seg[i].y + L * 0.22, seg[i].x + leg * 1.6, seg[i].y + L * 0.30);
      ctx.strokeStyle = 'rgba(70,44,28,0.45)';
      ctx.lineWidth = 0.65;
      ctx.stroke();
    }

    // 眼柄
    ctx.beginPath();
    ctx.arc(seg[6].x + L * 0.02, seg[6].y - L * 0.06, L * 0.035, 0, 6.28);
    ctx.fillStyle = 'rgba(18,16,14,0.9)';
    ctx.fill();

    if (a.infected && a.infected.vibrio) {
      ctx.beginPath();
      ctx.ellipse(0, 0, L * 0.34, L * 0.18, 0.1, 0, 6.28);
      ctx.strokeStyle = 'rgba(196,96,78,0.4)';
      ctx.lineWidth = 1.4;
      ctx.stroke();
    }
    ctx.restore();
  }

  /* ================= 螺 ================= */
  function drawSnail(ctx, m, a, t, s) {
    const r = 11 * s;
    const sick = a.sick > 0 || a.health < 45;
    // 壳
    ctx.beginPath();
    for (let i = 0; i <= 52; i++) {
      const u = i / 52;
      const ang = u * 3.2 * 6.283;
      const rr2 = 1.2 + u * r;
      const px = Math.cos(ang) * rr2;
      const py = Math.sin(ang) * rr2 * 0.92;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    }
    const sg = ctx.createRadialGradient(-r * 0.2, -r * 0.3, 1, 0, 0, r * 1.2);
    sg.addColorStop(0, sick ? 'rgba(170,158,132,0.8)' : 'rgba(214,186,132,0.85)');
    sg.addColorStop(0.6, sick ? 'rgba(140,128,106,0.8)' : 'rgba(176,142,90,0.85)');
    sg.addColorStop(1, 'rgba(96,72,44,0.9)');
    ctx.fillStyle = sg;
    ctx.fill();
    ctx.strokeStyle = 'rgba(58,42,26,0.6)';
    ctx.lineWidth = 0.9;
    ctx.stroke();

    // 腹足
    const wave = Math.sin(t * 1.4 + m.phase) * 1.2;
    ctx.beginPath();
    ctx.ellipse(0, r * 0.52, r * 1.15, r * 0.34, 0, 0, 6.28);
    ctx.fillStyle = 'rgba(204,186,150,0.7)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(70,54,34,0.5)';
    ctx.lineWidth = 0.7;
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-r * 0.9, r * 0.55);
    ctx.quadraticCurveTo(0, r * 0.55 + wave, r * 0.9, r * 0.55);
    ctx.strokeStyle = 'rgba(80,62,40,0.35)';
    ctx.stroke();

    // 触角
    ctx.strokeStyle = 'rgba(76,58,38,0.55)';
    ctx.lineWidth = 0.7;
    for (const k of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(r * 0.75, r * 0.32);
      ctx.quadraticCurveTo(r * 1.2, r * (0.05 + k * 0.1), r * 1.35, r * (-0.15 + k * 0.16));
      ctx.stroke();
    }
  }

  /* ================= 统一绘制 ================= */
  function drawAnimals(ctx, state, t, L, dt) {
    const g = geom(L);
    if (motion.size > state.animals.length) {
      const live = new Set(state.animals.map(a=>a.uid));
      for (const id of motion.keys()) if (!live.has(id)) motion.delete(id);
    }
    for (const a of state.animals) {
      const m = ensure(a, L);
      wander(a, m, dt, L, state);
      const x = g.x(m.x);
      const y = g.y(clamp(m.y, 0.04, 0.98));
      const depth = clamp((y - L.waterY) / (L.subY - L.waterY), 0, 1);
      const scale = 0.8 + depth * 0.22;
      const faded = 0.9 - depth * 0.18;

      ctx.save();
      ctx.globalAlpha = faded;
      if (a.sp === 'fish') {
        ctx.translate(x, y);
        ctx.rotate(m.vy * 1.6);
        ctx.scale(m.dir, 1);
        drawFish(ctx, m, a, t, scale);
      } else if (a.sp === 'shrimp') {
        ctx.translate(x, y);
        ctx.scale(m.dir, 1);
        drawShrimp(ctx, m, a, t, scale);
      } else if (a.sp === 'snail') {
        ctx.translate(x, y);
        ctx.scale(m.dir, 1);
        drawSnail(ctx, m, a, t, scale);
      } else if (a.sp === 'dragonfly') {
        ctx.translate(x, y);
        ctx.scale(m.dir * 1.5, 1.5);
        drawShrimp(ctx, m, a, t, scale);
      } else if (a.sp === 'applesnail') {
        ctx.translate(x, y);
        ctx.scale(m.dir * 2.1, 2.1);
        drawSnail(ctx, m, a, t, scale);
      }
      ctx.restore();
    }
  }

  /* ================= 气泡与碎屑 ================= */
  function updateBubbles(state, t, L, dt) {
    const g = geom(L);
    if (!state) return;
    let light = state.env.lamp;
    if (!state.env.alwaysOn) {
      const hour = (state.t / 3600) % 24;
      light *= Math.max(0, Math.sin((hour - 6) / 12 * Math.PI));
    }
    const plants = state.flora.ceratophyllum || 0;
    const rate = light * (plants * 0.06 + 1.2);
    spawnAcc += rate * dt;
    while (spawnAcc > 1) {
      spawnAcc -= 1;
      const u = (Math.random() - 0.5) * 0.6;
      bubbles.push({
        x: g.x(u), y: g.y(0.72 + Math.random() * 0.24),
        r: 0.7 + Math.random() * 1.8,
        v: 14 + Math.random() * 22,
        p: Math.random() * 6.28
      });
    }
    for (let i = bubbles.length - 1; i >= 0; i--) {
      const b = bubbles[i];
      b.y -= b.v * dt;
      b.x += Math.sin(t * 2 + b.p) * 5 * dt;
      if (b.y < L.waterY + 2) bubbles.splice(i, 1);
    }
    if (bubbles.length > 150) bubbles.splice(0, bubbles.length - 150);
  }

  function drawBubbles(ctx, t) {
    for (const b of bubbles) {
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, 6.28);
      ctx.fillStyle = 'rgba(214,240,232,0.10)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(230,250,244,0.30)';
      ctx.lineWidth = 0.5;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(b.x - b.r * 0.32, b.y - b.r * 0.32, b.r * 0.26, 0, 6.28);
      ctx.fillStyle = 'rgba(255,255,255,0.75)';
      ctx.fill();
    }
  }

  function drawDetritus(ctx, state, L) {
    if (!state) return;
    const d = state.pools.detritus;
    if (d < 0.1) return;
    const g = geom(L);
    const n = clamp(Math.round(d * 20), 0, 130);
    for (let i = 0; i < n; i++) {
      const u = (rnd(i * 7.7) - 0.5) * 0.84;
      const v = 0.94 + rnd(i * 3.1) * 0.06;
      const x = g.x(u) + Math.sin(i) * 2;
      const y = g.y(v) + rnd(i * 5) * 4;
      ctx.fillStyle = `rgba(${88 + i % 20},${70 + i % 14},${42},${0.25 + rnd(i) * 0.3})`;
      ctx.beginPath();
      ctx.ellipse(x, y, 1 + rnd(i * 2) * 1.5, 0.7 + rnd(i * 3), rnd(i) * 3, 0, 6.28);
      ctx.fill();
    }
  }

  function draw(ctx, state, t, L) {
    const dt = 0.016;
    drawFlora(ctx, state, t, L);
    drawDetritus(ctx, state, L);
    if(meal) {
      const age=(performance.now()-meal.start)/1000;
      if(age>=6 || !state.pools.feed || ECO.app.review) meal=null;
      else {
        meal.depth=Math.min(.95,age*.16);
        ctx.save();ctx.globalAlpha=Math.min(1,6-age);
        for(let i=0;i<15;i++) {
          const x=L.cx+meal.x+Math.sin(i*2.4+age*.82)*(6+i*1.3);
          const y=L.waterY+4+(L.subY-L.waterY)*meal.depth*(.71+i*.02);
          ctx.beginPath();ctx.ellipse(x,y,1.2+i%3*.46,1.2,i+age,0,6.29);
          ctx.fillStyle=i%2?'#ffcb71':'#c88a42';ctx.fill();
        }
        ctx.restore();
      }
    }
    if (state) drawAnimals(ctx, state, t, L, dt);
    updateBubbles(state, t, L, dt);
    drawBubbles(ctx, t);
  }

  function position(uid) {
    const m=motion.get(uid);
    if(!m) return null;
    const g=geom(ECO.render.layout);
    return ECO.render.toScreen(g.x(m.x),g.y(clamp(m.y,.04,.98)));
  }
  ECO.life = { draw, position, rootPosition, feedAt, behavior:uid=>motion.get(uid)?.behavior };
})(typeof window !== 'undefined' ? window : globalThis);
