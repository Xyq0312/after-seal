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
