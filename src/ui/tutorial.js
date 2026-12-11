/*
 * 第一次使用教程：空瓶 → 开灯 → 水草 → 清洁工 → 投饵养菌 → 加速 → 放鱼 → 封口
 * 每一步都用真实状态判定，做完自动进入下一步
 */
(function (root) {
  'use strict';
  const ECO = root.ECO || (root.ECO = {});
  const KEY = 'eco.tutorial.v1';
  const REC_KEY = 'eco.recovery.v1';

  const count = (s, sp) => s.animals.filter(a => a.sp === sp).length;
  const totalFlora = s => {
    let n = 0;
    for (const k in s.flora) n += s.flora[k];
    return n;
  };

  const MAIN_STEPS = [
    {
      kicker: '第一次使用',
      title: '一只空的生态瓶',
      body: '瓶子里现在只有水和砂。生态瓶靠四样东西活着：<b>光</b>、<b>生产者</b>、<b>清洁工</b>、<b>消费者</b>——再加一队看不见的<b>细菌</b>。跟着做完，它就能自己转起来。',
      cta: '开始',
      manual: true
    },
    {
      title: '第一步 · 开灯',
      body: '点底部的<b>台灯</b>，把光照推到 <b>60%</b> 以上。没有光，水草就不会光合，瓶子里就没有氧气。',
      target: '.tool[data-tool="lamp"]',
      check: s => s.env.lamp > 0.5
    },
    {
      title: '第二步 · 放水草和清洁工',
      body: '点<b>镊子</b> → 先放 <b>金鱼藻 20</b>，它是瓶子里唯一的氧气工厂；再放 <b>扁卷螺 2 只</b>，它吃藻和残渣。',
      target: '.tool[data-tool="tweezer"]',
      check: s => totalFlora(s) > 5 && count(s, 'snail') >= 1
    },
    {
      title: '第三步 · 启动氮循环',
      body: '点<b>滴管</b>投一点<b>饲料</b>。分解者把残饵变成氨，硝化菌再把氨变成硝酸盐——这一步是鱼能不能活下去的前提。',
      target: '.tool[data-tool="drop"]',
      check: s => (s.pools.feed || 0) > 0 || s.water.nh4 > 0.03 || s.pools.aob > 0.02
    },
    {
      title: '第四步 · 加速看两天',
      body: '把倍率点到 <b>1天/秒</b>，让瓶子跑过 <b>两天</b>。看氨峰起来、再被硝化菌压下去——这就是"养水"。',
      target: '.spd[data-speed="21600"]',
      check: (s, ctx) => s.t - ctx.t0 >= 2 * 86400
    },
    {
      title: '第五步 · 放一条鱼',
      body: '水养住了，现在可以放<b>斑马鱼</b>（镊子 → 斑马鱼）。鱼是消费者，也是最脆弱的一环。',
      target: '.tool[data-tool="tweezer"]',
      check: s => count(s, 'fish') >= 1
    },
    {
      title: '第六步 · 封口',
      body: '点右下角的火漆印<b>封口</b>。封上之后，气体交换只剩水面那薄薄一层——这才是真正的生态瓶。',
      target: '.seal-btn',
      check: s => s.env.lid > 0.5
    },
    {
      kicker: '完成',
      title: '它开始自己呼吸了',
      body: '现在它是你的了。右上角「数据」有全部指标，「笔记」有曲线；<b>拖动底部时间轴</b>可以回看任意时刻。别急着走——过几天它会自己变。',
      cta: '完成',
      manual: true
    }
  ];

  /* 第一次失稳时的恢复教学 */
  const RECOVERY_STEPS = [
    {
      kicker: '失稳了',
      title: '溶氧跌破 3 mg/L',
      body: '瓶子里氧气不够了。别慌——恢复只要三件事：<b>给光</b>（让水草产氧）、<b>给气</b>（开瓶增加交换）、<b>少喂</b>（减少耗氧）。跟着做，几分钟就能拉回来。',
      cta: '开始恢复',
      manual: true
    },
    {
      title: '第一步 · 把灯推到 80% 以上',
      body: '点<b>台灯</b>，把光照推到 <b>80%</b> 以上。白天水草光合产氧，是瓶子里唯一能快速补氧的途径。',
      target: '.tool[data-tool="lamp"]',
      check: s => s.env.lamp >= 0.8
    },
    {
      title: '第二步 · 开瓶通气',
      body: '点右下角火漆印<b>开瓶</b>。封着的瓶子只能靠水面那一点交换，开瓶后溶氧会明显回升。',
      target: '.seal-btn',
      check: s => s.env.lid < 0.5
    },
    {
      title: '第三步 · 等溶氧回到 5 以上',
      body: '把倍率放到 <b>60×</b>，等瓶里溶氧回到 <b>5 mg/L</b> 以上。这一轮过去，它的韧性会慢慢回来。',
      target: '.spd[data-speed="60"]',
      check: s => s.water.o2 >= 5
    },
    {
      kicker: '恢复',
      title: '拉回来了',
      body: '溶氧回到安全区。记住这三手：<b>光、气、少喂</b>。溶氧越低越要少投饲料——残饵分解最耗氧。',
      cta: '完成',
      manual: true
    }
  ];

  let idx = -1;
  let active = false;
  let card = null;
  let stepT0 = 0;
  let advancing = false;
  let focusEl = null;
  let arrowEl = null;
  let arrowTimer = 0;
  let steps = MAIN_STEPS;
  let storeKey = KEY;

  const SVGNS = 'http://www.w3.org/2000/svg';

  function ensureArrow() {
    if (arrowEl) return arrowEl;
    arrowEl = document.createElementNS(SVGNS, 'svg');
    arrowEl.setAttribute('class', 'tut-arrow');
    const box = document.createElementNS(SVGNS, 'rect');
    box.setAttribute('class', 'tut-arrow-box');
    const line = document.createElementNS(SVGNS, 'path');
    line.setAttribute('class', 'tut-arrow-line');
    const head = document.createElementNS(SVGNS, 'path');
    head.setAttribute('class', 'tut-arrow-head');
    arrowEl.appendChild(box);
    arrowEl.appendChild(line);
    arrowEl.appendChild(head);
    document.body.appendChild(arrowEl);
    return arrowEl;
  }

  /* 从卡片指向当前要高亮的元素；目标在动，所以每帧重算 */
  function drawArrow() {
    if (!active || !focusEl || !card || !card.classList.contains('show')) {
      if (arrowEl) arrowEl.classList.remove('show');
      return;
    }
    const svg = ensureArrow();
    svg.setAttribute('viewBox', `0 0 ${window.innerWidth} ${window.innerHeight}`);
    svg.classList.add('show');

    const c = card.getBoundingClientRect();
    const t = focusEl.getBoundingClientRect();
    if (t.width === 0 && t.height === 0) return;

    const tcx = t.left + t.width / 2;
    const tcy = t.top + t.height / 2;
    // 起点：卡片朝目标那一侧的边
    let sx, sy;
    if (tcx > c.right) { sx = c.right - 2; sy = c.top + c.height * 0.58; }
    else if (tcx < c.left) { sx = c.left + 2; sy = c.top + c.height * 0.58; }
    else if (tcy > c.bottom) { sx = c.left + c.width * 0.5; sy = c.bottom - 2; }
    else { sx = c.left + c.width * 0.5; sy = c.top + 2; }

    // 终点：目标框朝向起点那一侧的边界外一点
    const dx = sx - tcx, dy = sy - tcy;
    const pad = 9;
    const hw = t.width / 2 + pad, hh = t.height / 2 + pad;
    const sxr = dx === 0 ? Infinity : hw / Math.abs(dx);
    const syr = dy === 0 ? Infinity : hh / Math.abs(dy);
    const k = Math.min(sxr, syr);
    const ex = tcx + dx * k;
    const ey = tcy + dy * k;

    // 控制点：轻微弯曲，避免贴地
    const mx = (sx + ex) / 2;
    const my = (sy + ey) / 2 + (ey > sy ? 46 : -46);
    svg.querySelector('.tut-arrow-line').setAttribute('d', `M ${sx} ${sy} Q ${mx} ${my} ${ex} ${ey}`);

    // 箭头
    const ang = Math.atan2(ey - my, ex - mx);
    const L = 13, W = 6.5;
    const p1 = `${ex},${ey}`;
    const p2 = `${ex - Math.cos(ang - 0.42) * L},${ey - Math.sin(ang - 0.42) * L}`;
    const p3 = `${ex - Math.cos(ang + 0.42) * L},${ey - Math.sin(ang + 0.42) * L}`;
    svg.querySelector('.tut-arrow-head').setAttribute('d', `M ${p1} L ${p2} L ${p3} Z`);

    // 目标虚线框
    const bx = t.left - pad + 1, by = t.top - pad + 1;
    const bw = t.width + pad * 2 - 2, bhh = t.height + pad * 2 - 2;
    const rect = svg.querySelector('.tut-arrow-box');
    rect.setAttribute('x', bx);
    rect.setAttribute('y', by);
    rect.setAttribute('width', Math.max(8, bw));
    rect.setAttribute('height', Math.max(8, bhh));
    rect.setAttribute('rx', 7);
  }

  function clearFocus() {
    if (focusEl) { focusEl.classList.remove('tut-focus'); focusEl = null; }
  }

  function setFocus(sel) {
    clearFocus();
    if (!sel) return;
    const el = document.querySelector(sel);
    if (el) { el.classList.add('tut-focus'); focusEl = el; }
  }

  function ensureCard() {
    if (card) return card;
    card = document.createElement('div');
    card.className = 'tut-card';
    card.innerHTML =
      '<i class="tut-tape"></i>' +
      '<div class="tut-top"><span class="tut-kicker"></span><span class="tut-count"></span></div>' +
      '<h3></h3><p></p>' +
      '<div class="tut-foot"><button class="tut-skip">跳过教程</button><button class="tut-next">开始</button></div>';
    document.body.appendChild(card);
    card.querySelector('.tut-skip').addEventListener('click', () => finish(true));
    card.querySelector('.tut-next').addEventListener('click', () => {
      if (steps[idx] && steps[idx].manual) next();
    });
    return card;
  }

  function render() {
    const st = steps[idx];
    if (!st) return;
    const c = ensureCard();
    c.classList.add('show');
    c.classList.remove('ok');
    c.querySelector('.tut-kicker').textContent = st.kicker || '新手引导';
    c.querySelector('.tut-count').textContent = (idx + 1) + ' / ' + steps.length;
    c.querySelector('h3').textContent = st.title;
    c.querySelector('p').innerHTML = st.body;
    const next = c.querySelector('.tut-next');
    next.textContent = st.cta || '下一步';
    next.style.visibility = st.manual ? 'visible' : 'hidden';
    advancing = false;
    stepT0 = ECO.app && ECO.app.state ? ECO.app.state.t : 0;
    setFocus(st.target || null);
    requestAnimationFrame(drawArrow);
  }

  function next() {
    idx += 1;
    if (idx >= steps.length) { finish(false); return; }
    render();
  }

  function finish(skipped) {
    active = false;
    clearFocus();
    if (card) card.classList.remove('show');
    if (arrowEl) arrowEl.classList.remove('show');
    clearInterval(arrowTimer);
    arrowTimer = 0;
    window.removeEventListener('resize', drawArrow);
    try { localStorage.setItem(storeKey, '1'); } catch (e) { /* 隐私模式 */ }
    if (ECO.app && ECO.app.toast) {
      ECO.app.toast(skipped ? '教程已跳过：瓶子交给你了' : '教程完成：瓶子开始自己运转');
    }
  }

  function start(kind) {
    if (active) return;
    steps = kind === 'recovery' ? RECOVERY_STEPS : MAIN_STEPS;
    storeKey = kind === 'recovery' ? REC_KEY : KEY;
    active = true;
    idx = -1;
    next();
    window.addEventListener('resize', drawArrow);
    // 目标位置基本不动，低频校正即可，避免每帧重绘整页
    clearInterval(arrowTimer);
    arrowTimer = setInterval(() => { if (active) drawArrow(); }, 400);
  }

  /* 第一次失稳时调用；只出现一次 */
  function recovery() {
    let seen = false;
    try { seen = localStorage.getItem(REC_KEY) === '1'; } catch (e) { /* ignore */ }
    if (seen) return;
    start('recovery');
  }

  function tick(state, engine) {
    if (!active || advancing) return;
    const st = steps[idx];
    if (!st || st.manual) return;
    if (st.check(state, { t0: stepT0, engine })) {
      advancing = true;
      if (card) card.classList.add('ok');
      setTimeout(() => { if (active) next(); }, 750);
    }
  }

  ECO.tutorial = {
    start, tick, finish, recovery,
    get active() { return active; },
    get steps() { return steps; }
  };
})(typeof window !== 'undefined' ? window : globalThis);
