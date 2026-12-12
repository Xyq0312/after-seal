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
  // 分层引导：抽屉未展开时先定位「更多」，展开后再指向工具和具体操作。
  function addTarget(id) {
    const action=`[data-add="${id}"]`;
    if(document.querySelector(action)) return action;
    return document.querySelector('#tools.expanded') ? '[data-tool="tweezer"]' : '.fv-extras';
  }
  const MAIN_STEPS = [
    {
      kicker:'新手教程', title:'从一只空瓶开始',
      body:'先给瓶子一点光，用底部<b>造景</b>种下水草，再请第一批居民入住。准备好后，我们一起封瓶。',
      cta:'开始', manual:true
    },
    {
      title:'点亮台灯',
      body:'点底部<b>台灯</b>打开器械面板，选<b>柔光</b>（65%）或把亮度滑块推到 <b>60%</b> 以上。',
      target:()=>document.querySelector('[data-preset="65"]')?'[data-preset="65"]':'[data-tool="lamp"]',
      check:s=>s.env.lamp>=.6
    },
    {
      title:'放入水草和清洁工',
      body:'打开底部<b>更多 → 镊子</b>，给<b>金鱼藻</b>和<b>扁卷螺</b>各点两次「＋」。水草产氧，螺负责刮藻。',
      target:s=>addTarget((s.flora.ceratophyllum||0)<18?'ceratophyllum':'snail'),
      progress:s=>`金鱼藻 ${(s.flora.ceratophyllum||0).toFixed(1)} / 18 mgC/L · 扁卷螺 ${count(s,'snail')} / 2`,
      check:s=>s.flora.ceratophyllum>=18&&count(s,'snail')>=2
    },
    {
      title:'启动氮循环',
      body:'点底部<b>投食</b>，在面板里选<b>常规</b>，再点瓶中的水投放。残饵会逐渐分解，接下来观察水质。',
      target:()=>ECO.app.tool==='feed'?null:'[data-tool="feed"]',
      progress:()=>ECO.app.tool==='feed'?'现在点一下瓶中的水':'',
      check:s=>s.pools.feed>0
    },
    {
      title:'给水两天时间',body:'在右下角<b>倍率下拉框</b>选 <b>6h/s</b>。两天后会自动暂停，再放鱼。',
      target:'#pace',progress:s=>`已观察 ${Math.min(48,(s.t-stepT0)/3600).toFixed(1)} / 48 小时`,
      check:s=>s.t-stepT0>=2*86400, pause:true
    },
    {
      title:'迎接斑马鱼',body:'再次打开<b>更多 → 镊子</b>，在<b>斑马鱼</b>旁点一次「＋」。',
      target:()=>addTarget('fish'),check:s=>count(s,'fish')>=1
    },
    {
      title:'封住瓶口',body:'点击底部工具托盘最右侧的<b>封口</b>。此后瓶内外的气体交换将大幅减少。',
      target:'#sealBtn',check:s=>s.env.lid>.5
    },
    {
      kicker:'引导完成',title:'它开始自己呼吸了',
      body:'接下来用顶部<b>观赏 / 照料 / 研究</b>三个视角接手：观赏跟随居民，研究看趋势和日记。离开前记得点右上角<b>保存</b>。',
      cta:'完成',manual:true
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
      body: '点<b>台灯</b>，在面板里选<b>强光</b>（100%）或把亮度推到 <b>80%</b> 以上。白天水草光合产氧，是瓶子里唯一能快速补氧的途径。',
      target: '[data-tool="lamp"]',
      check: s => s.env.lamp >= 0.8
    },
    {
      title: '第二步 · 开瓶通气',
      body: '点底部工具托盘最右侧的<b>开瓶</b>。封着的瓶子只能靠水面那一点交换，开瓶后溶氧会明显回升。',
      target: '#sealBtn',
      check: s => s.env.lid < 0.5
    },
    {
      title: '第三步 · 等溶氧回到 5 以上',
      body: '在右下角倍率下拉框选择 <b>60×</b>，等瓶里溶氧回到 <b>5 mg/L</b> 以上。这一轮过去，它的韧性会慢慢回来。',
      target: '#pace',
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
    const t = focusEl.getBoundingClientRect();
    if (!t.width || !t.height || !card.offsetWidth) {
      arrowEl?.classList.remove('show');return;
    }
    const svg = ensureArrow();
    svg.setAttribute('viewBox', `0 0 ${window.innerWidth} ${window.innerHeight}`);
    svg.classList.add('show');

    const c = card.getBoundingClientRect();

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

  function guide() {
    const step=steps[idx], s=ECO.app.state;
    if(!active||!step||!s||advancing) return;
    const progress=card.querySelector('.tut-progress');
    const text=step.progress?.(s)||'';
    if(progress.textContent!==text) progress.textContent=text;
    const sel=typeof step.target==='function'?step.target(s):step.target;
    const el=sel?document.querySelector(sel):null;
    if(focusEl!==el) {
      clearFocus();focusEl=el;
      if(el) {
        el.classList.add('tut-focus');
        if(el.closest('.ins-body')) el.scrollIntoView({block:'nearest'});
      }
    }
    drawArrow();
  }

  function ensureCard() {
    if (card) return card;
    card = document.createElement('div');
    card.className = 'tut-card';
    card.innerHTML =
      '<div class="tut-top"><span class="tut-kicker"></span><span class="tut-count"></span></div>' +
      '<div class="tut-meter"><i></i></div><h3></h3><p></p><div class="tut-progress"></div>' +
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
    next.hidden=!st.manual;
    c.querySelector('.tut-meter i').style.width=((idx+1)*100/steps.length)+'%';
    c.querySelector('.tut-skip').hidden=idx===steps.length-1;
    advancing = false;
    stepT0 = ECO.app && ECO.app.state ? ECO.app.state.t : 0;
    guide();
  }

  function next() {
    idx += 1;
    if (idx >= steps.length) { finish(false); return; }
    render();
  }

  function finish(skipped) {
    active = false;
    document.body.classList.remove('in-tutorial');
    if(!skipped&&steps===MAIN_STEPS) {
      ECO.app.engine.speed=60; ECO.app.engine.paused=!!ECO.app.state.alarmHit;
    }
    clearFocus();
    if (card) card.classList.remove('show');
    if (arrowEl) arrowEl.classList.remove('show');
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
    document.body.classList.add('in-tutorial');
    idx = -1;
    next();
    window.addEventListener('resize', drawArrow);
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
    guide();
    if (st.check(state, { t0: stepT0, engine })) {
      if(st.pause) {engine.paused=true;engine.speed=60;}
      advancing = true;
      clearFocus();drawArrow();
      document.querySelector('.inst-close')?.click();
      if (card) card.classList.add('ok');
      setTimeout(() => { if (active) next(); }, 420);
    }
  }

  ECO.tutorial = {
    start, tick, finish, recovery,
    get active() { return active; },
    get steps() { return steps; }
  };
})(typeof window !== 'undefined' ? window : globalThis);
