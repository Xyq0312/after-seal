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
    const hist = engine.hist;
    if (!hist || hist.length < 2) return null;
    const f0 = hist[0].t, f1 = hist[hist.length - 1].t;
    const full = Math.max(1, f1 - f0);
    let span = full, end = f1;
    if (CHART.zoom) {
      span = Math.max(1800, Math.min(full, CHART.zoom.span));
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
    if (!view) return;
    const padL = 40, padR = 46, padT = 22, padB = 28;
    const pw = Math.max(10, w - padL - padR);
    const ph = Math.max(10, h - padT - padB);
    const X = t => padL + (t - view.t0) / (view.t1 - view.t0) * pw;

    c.font = '9px Georgia, serif';
    c.textBaseline = 'middle';

    c.textAlign = 'right';
    for (let i = 0; i <= 4; i++) {
      const y = padT + ph * i / 4;
      c.strokeStyle = i === 4 ? 'rgba(80,60,35,.26)' : 'rgba(80,60,35,.11)';
      c.beginPath(); c.moveTo(padL, y); c.lineTo(padL + pw, y); c.stroke();
      c.fillStyle = 'rgba(80,60,35,.62)';
      c.fillText(String(12 - i * 3), padL - 5, y);
    }
    c.textAlign = 'left';
    for (let i = 0; i <= 4; i++) {
      const y = padT + ph * i / 4;
      c.fillStyle = 'rgba(150,90,50,.66)';
      c.fillText(String(150 - i * 37), padL + pw + 5, y);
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
      const d = Math.floor(t / 86400) + 1;
      const hh = Math.floor((t / 3600) % 24);
      c.fillText('D' + d + ' ' + String(hh).padStart(2, '0') + 'h', X(t), padT + ph + 13);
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
      const pts = engine.hist.filter(d => d.t >= view.t0 && d.t <= view.t1);
      if (pts.length < 2) continue;
      let lo = s.min, hi = s.max;
      if (s.axis === 'aux') {
        lo = Infinity; hi = -Infinity;
        for (const d of pts) {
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

    const bh = branch ? branch.engine.hist : null;
    if (bh && bh.length) {
      clipPlot();
      c.beginPath();
      let started = false;
      for (const d of bh) {
        if (d.t < view.t0 || d.t > view.t1) continue;
        const x = X(d.t), y = padT + ph - Math.min(12, Math.max(0, d.o2)) / 12 * ph;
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

    if (CHART.hoverT != null && CHART.hoverT >= view.t0 && CHART.hoverT <= view.t1 && engine.hist.length) {
      let best = engine.hist[0];
      let bd = Infinity;
      for (const d of engine.hist) {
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
      const by = padT + 4;
      c.fillStyle = 'rgba(248,242,228,.96)';
      c.strokeStyle = 'rgba(120,98,62,.42)';
      c.lineWidth = 1;
      c.beginPath();
      if (c.roundRect) c.roundRect(bx, by, bw, bh2, 3); else c.rect(bx, by, bw, bh2);
      c.fill();
      c.stroke();
      c.font = '9px Georgia, serif';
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
    const hist = engine.hist;
    const last = hist && hist.length ? hist[hist.length - 1] : null;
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
        renderChartLegend(host);
        const mc = document.getElementById('chartModalCanvas');
        if (mc) { drawChart(mc); renderChartLegend(document.getElementById('chartModalLegend')); }
        drawChart(document.getElementById('nbChart'));
      });
    });
  }

  function bindChartCanvas(cv) {
    if (!cv || cv._cb) return;
    cv._cb = true;

    cv.addEventListener('wheel', e => {
      const view = chartView();
      if (!view) return;
      e.preventDefault();
      const r = cv.getBoundingClientRect();
      const f = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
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
      try { cv.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
    });
    cv.addEventListener('pointermove', e => {
      const view = chartView();
      if (!view) return;
      const r = cv.getBoundingClientRect();
      if (CHART.drag) {
        const dx = e.clientX - CHART.drag.x;
        const per = CHART.drag.span / Math.max(1, r.width);
        const end = Math.min(view.f1, Math.max(view.f0 + CHART.drag.span, CHART.drag.end - dx * per));
        CHART.zoom = { span: CHART.drag.span, end };
      } else {
        const f = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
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
