/* 三夜守瓶：造景方案可重试，挑战本身只推进现有仿真。 */
(function (ECO) {
  'use strict';
  const S=ECO.state, E=ECO.engine;
  const day=86400, dawn=27000;
  const light=[0,.25,.6,1];
  const plant=id=>id==='ceratophyllum'||id==='moss';
  const decor=id=>id==='rock'||id==='wood';
  const count=(plan,fn)=>plan.filter(p=>fn(p.id)).length;
  function create(plan) {
    const s=S.createState(20261211);
    s.t=dawn; s.env.lid=0; s.env.lamp=.6; s.scape=[];
    for(const {id,x} of plan) {
      if(plant(id)||decor(id)) s.scape.push({id,x});
      if(plant(id)) S.addFlora(s,id,id==='moss'?5:8);
      else if(!decor(id)) {
        S.addAnimal(s,id,1);
        s.animals.at(-1).release=x;
      }
    }
    const engine=E.create(s);
    engine.speed=21600;
    let stop,minimum;
    const run={engine,energy:6,days:[],phase:'build',reason:'',
      start(cost) {
        if(!['build','dawn'].includes(run.phase) || !s.animals.length || !count(plan,plant) ||
           ![1,2,3].includes(cost) || cost>run.energy-(2-run.days.length)) return false;
        run.energy-=cost; run.phase='running';
        s.env.lamp=light[cost]*(run.days.length===1?.5:1);
        s.env.lid=1;
        minimum=s.water.o2; stop=s.t+day;
        engine.paused=false;
        if(!run.days.length) engine.snaps[0].state=S.cloneState(s);
        engine.logs.push({type:'act',t:s.t,text:`第 ${run.days.length+1} 夜 · 有效灯力 ${Math.round(s.env.lamp*100)}%`});
        return true;
      },
      tick(dt) {
        if(run.phase!=='running'||engine.paused) return;
        engine.acc+=dt*engine.speed;
        while(engine.acc>=60 && s.t<stop) {
          engine.acc-=60; E.advance(engine,60);
          minimum=Math.min(minimum,s.water.o2);
          if(s.stats.deaths || s.alarmHit) {
            run.reason=s.stats.deaths?'有居民没能活下来':s.alarmHit.label+'越过警戒线';
            break;
          }
        }
        if(s.t<stop && !run.reason) return;
        engine.paused=true; engine.acc=0;
        run.days.push(minimum);
        run.phase=run.reason?'lost':run.days.length===3?'won':'dawn';
        engine.logs.push({type:'act',t:s.t,text:`${run.reason||'平安度过一夜'} · 最低溶氧 ${minimum.toFixed(2)} mg/L`});
      }
    };
    return run;
  }
  const pieces={
    ceratophyllum:['金鱼藻','白天产氧，夜间也呼吸。','M16 29Q12 17 18 3 M16 25Q7 24 4 17Q12 17 16 25 M15 18Q21 10 28 12Q25 18 15 18 M15 14Q8 12 8 5Q15 8 15 14'],
    moss:['莫斯','贴着底砂长，给低处添一点绿。','M2 26Q16 24 30 26 M6 24L3 15 10 20 9 9 15 18 20 6 20 19 29 12 25 25'],
    rock:['青石','沉入底砂，只改变景观。','M2 25L5 16 12 7 21 8 29 18 30 25Z M5 16L15 17 21 8 M15 17L18 25'],
    wood:['沉木','枝条会朝瓶心伸展，只改变景观。','M3 26L10 21 12 5 15 17 21 14 29 4 25 16 19 20 29 19 19 24 11 25Z'],
    shrimp:['黑壳虾','在底部觅食，消耗溶氧。','M4 19Q6 4 23 12L29 15 23 18Q8 14 10 24L15 26 5 28Z M18 11L16 17 M12 11L10 17 M23 13Q28 6 31 8 M17 17L16 21 M20 17L21 22'],
    snail:['扁卷螺','吃藻与碎屑，适合第一次尝试。','M2 25Q6 20 18 21L25 17Q31 19 28 23Q19 27 2 25 M24 18L23 12 M27 18L31 12 M8 21A9 9 0 1 1 19 21Q9 23 10 14Q12 9 16 13Q18 17 14 17'],
    fish:['斑马鱼','耗氧较多，留意第二晚的最低溶氧。','M3 9L10 14Q21 5 30 16Q22 26 10 18L3 23Z M11 16L21 16 M24 14L25 14 M13 12L17 7 21 10']
  };
  const presets={
    grove:[['wood',-86],['rock',67],['ceratophyllum',-118],['ceratophyllum',104],['ceratophyllum',62],['moss',-24],['shrimp',-50],['shrimp',48],['snail',96],['fish',20]],
    reef:[['rock',-91],['rock',-42],['rock',114],['wood',90],['ceratophyllum',-114],['ceratophyllum',85],['fish',-45],['fish',69],['shrimp',-88],['shrimp',52],['shrimp',112],['shrimp',-55]]
  };
  function layout(key) { return presets[key].map(([id,x])=>({id,x})); }
  function mount(setEngine,leave) {
    const R=ECO.render, cv=document.getElementById('scene');
    const panel=document.createElement('section');
    panel.id='tides'; document.body.classList.add('playing-tides'); document.body.append(panel);
    const $=sel=>panel.querySelector(sel);
    let plan=[],undo=[],selected='ceratophyllum',cost=2,run,drag=null;
    const symbol=id=>`<svg viewBox="0 0 32 32" aria-hidden="true"><path d="${pieces[id][2]}"/></svg>`;
    const button=(act,label)=>`<button data-do="${act}">${label}</button>`;
    function focus() {
      const {W,H,scale}=R.view;
      const narrow=W/H<1.13;
      const z=Math.min(W*(narrow?.87:.34)/340,H*(narrow?.41:.83)/526)/scale;
      R.setCamera({x:R.layout.cx,y:453+(narrow?.28:.015)*H/(scale*z),z});
    }
    function change(next,remember=true) {
      if(remember) undo.push(plan);
      plan=next; run=create(plan); setEngine(run.engine); show();
    }
    function place(id,x) {
      const full=decor(id)?count(plan,decor)>=8:count(plan,k=>!decor(k))>=10;
      if(full) { $('#advice').textContent=decor(id)?'景石和沉木最多 8 件。':'生命位已满，点材料右侧的减号腾出位置。'; return; }
      change([...plan,{id,x:Math.round(Math.max(-125,Math.min(125,x)))}]);
      ECO.sound.drop();
    }
    function choice() {
      const d=run.days.length;
      return `<h3>${['初晴','雨幕','放晴'][d]} · 第${'一二三'[d]}日灯力</h3>
      <div class="ts-levels">${['微光','柔光','强光'].map((name,i)=>{
        const n=i+1;
        return `<button data-cost="${n}" aria-pressed="${cost===n}" ${n>run.energy-(2-d)?'disabled':''}>${name}<small>${n} 格</small></button>`;
      }).join('')}</div><p>余电 ${run.energy} 格 · ${d===1?'雨幕让光照减半。':'每天至少用 1 格。'}</p>`;
    }
    function inventory() {
      return `<h2>布置水下庭院</h2><p>选材料后点瓶内，或直接拖入。每次放一份。</p>
        <div class="ts-presets"><button data-plan="grove">试摆 · 溪谷</button><button data-plan="reef">试摆 · 险礁</button></div>
        <div class="ts-pieces">${Object.keys(pieces).map(id=>{
          const n=count(plan,k=>k===id);
          return `<div><button data-piece="${id}" aria-pressed="${selected===id}">${symbol(id)}${pieces[id][0]}<b>${n||'–'}</b></button><button data-remove="${id}" aria-label="移除一份${pieces[id][0]}" ${n?'':'disabled'}>−</button></div>`;
        }).join('')}</div>
        <p id="advice" role="status">${pieces[selected][1]}</p>
        <div class="ts-actions">${button('undo','撤销')}${button('clear','清空')}<span>生命位 ${count(plan,k=>!decor(k))}/10</span></div>`;
    }
    function report() {
      const s=run.engine.state;
      const running=run.phase==='running';
      const won=run.phase==='won', lost=run.phase==='lost';
      const result=won||lost;
      const diversity=new Set(s.animals.map(a=>a.sp)).size;
      const title=won?'第三次日出':lost?'封瓶中断':running?`第${'一二三'[run.days.length]}个昼夜`:'又见晨光';
      const detail=won?'所有居民都留了下来。':lost?run.reason+'。试试减少动物、补种金鱼藻，或调整每天的灯力。':running?'灯光按昼夜自动开关。观察夜里氧气的变化。':'天亮了。选择下一天的灯力。';
      return `<h2>${title}</h2><p>${detail}</p>
        <div class="ts-clock"></div><div class="ts-read"></div>
        <svg class="ts-graph" viewBox="0 0 300 103" role="img" aria-label="溶氧轨迹，虚线为 3 mg/L 警戒线"><path d="M100 0V100M200 0V100" stroke="#efd49925"/><path d="M0 80H300" stroke="#dd9368" stroke-dasharray="3 5"/><polyline fill="none" stroke="#8fd0c0" stroke-width="2"/></svg>
        <p>溶氧 mg/L · 虚线为警戒值 3</p>
        <div class="ts-days">${run.days.map((n,i)=>`<div>${lost&&i===run.days.length-1?'中断前':'第'+(i+1)+' 天'}最低溶氧 <b>${n.toFixed(2)}</b></div>`).join('')}</div>
        ${result?`<p>居民 ${diversity} 种 · 出生 ${s.stats.births} · 死亡 ${s.stats.deaths}</p>`:''}`;
    }
    function show() {
      const build=run.phase==='build', running=run.phase==='running', ready=build||run.phase==='dawn';
      const s=run.engine.state;
      panel.dataset.phase=run.phase;
      panel.innerHTML=`<section class="ts-tray">${build?inventory():report()}</section>
        <section class="ts-book"><h1>三夜守瓶</h1>
          <p>密封 72 小时，保住所有居民，别让水质触发告警。第二天雨幕遮光，灯力减半。</p>
          ${ready?choice():running?`<h3>有效灯力 ${Math.round(s.env.lamp*100)}% · 余电 ${run.energy} 格</h3>`:'<h3>观察手记</h3>'}
          <div class="ts-goals"></div>
          ${ready?`<button data-do="start" class="ts-main">${build?'封瓶 · 开始挑战':'度过下一天'}</button>`:
            running?`<button class="ts-main" data-do="pause">${run.engine.paused?'继续观察':'暂停时间'}</button>`:`<button class="ts-main" data-do="retry">原布局再试</button>`}
          ${button('free',build?'不挑战，进入自由沙盒':ready||running?'退出挑战，保留此瓶自由观察':'保留此瓶，继续自由观察')}
        </section>`;
      if(build) {
        $('[data-do=undo]').disabled=!undo.length;
        $('[data-do=clear]').disabled=!plan.length;
        const missing=!count(plan,plant)?'先种一份水草':!s.animals.length?'再放入一只动物':'';
        if(missing) { $('[data-do=start]').disabled=true; $('[data-do=start]').textContent=missing; }
      }
      refresh();
    }
    function refresh() {
      const s=run.engine.state, hours=(s.t-dawn)/3600;
      const kinds=new Set(s.animals.map(a=>a.sp)).size;
      const min=Math.min(s.water.o2,s.stats.minO2);
      const won=run.phase==='won';
      $('.ts-goals').innerHTML=`<div>居民 <b>${s.animals.length} 只</b></div><div>额外 · 三种共生 <b>${won&&kinds===3?'达成':kinds+' / 3 种'}</b></div><div>额外 · 最低溶氧 ≥ 5 <b>${won&&min>=5?'达成':hours?min.toFixed(2):'待观察'}</b></div>`;
      if(run.phase==='build') return;
      const h=(s.t/3600)%24;
      panel.style.setProperty('--night',String(.34*Math.max(0,Math.cos(h*Math.PI/12))));
      $('.ts-clock').textContent=`${h<6||h>=18?'夜间':'白天'} · ${String(Math.floor(h)).padStart(2,'0')}:${String(Math.floor(s.t/60)%60).padStart(2,'0')}　${hours.toFixed(1)} / 72 h`;
      $('.ts-read').textContent=`溶氧 ${s.water.o2.toFixed(1)}　pH ${s.water.ph.toFixed(2)}`;
      $('.ts-graph polyline').setAttribute('points',[...run.engine.hist,{t:s.t,o2:s.water.o2}].map(p=>`${(p.t-dawn)/864},${100-p.o2*20/3}`).join(' '));
    }
    function click(e) {
      const b=e.target.closest('button'); if(!b||b.disabled) return;
      const d=b.dataset;
      if(d.piece) {
        selected=d.piece;
        panel.querySelectorAll('[data-piece]').forEach(el=>el.setAttribute('aria-pressed',String(el===b)));
        $('#advice').textContent=pieces[selected][1];
      }
      if(d.plan) change(layout(d.plan));
      if(d.remove) { const i=plan.map(p=>p.id).lastIndexOf(d.remove); change(plan.filter((_,j)=>i!==j)); }
      if(d.cost) { cost=+d.cost; show(); }
      switch(d.do) {
        case 'undo': change(undo.pop(),false); break;
        case 'clear': change([]); break;
        case 'start': if(run.start(cost)) { ECO.sound.seal(); show(); } break;
        case 'pause': run.engine.paused=!run.engine.paused; show(); break;
        case 'retry': cost=2; change(plan,false); break;
        case 'free': {
          run.engine.paused=true; run.engine.state.alarmHit=null;
          window.removeEventListener('resize',focus); cv.removeEventListener('pointerdown',drop);
          window.removeEventListener('pointermove',move); window.removeEventListener('pointerup',release);
          window.removeEventListener('pointercancel',cancel); cancel(); panel.remove();
          document.body.classList.remove('playing-tides'); R.setCamera(null); leave(); break;
        }
      }
    }
    function target(e) {
      const L=R.layout, center=R.toScreen(L.cx,L.waterY), factor=R.scale*R.view.cam.z;
      const x=(e.clientX-center.x)/factor, y=(e.clientY-center.y)/factor;
      return Math.abs(x)<L.halfW-5 && y>=0 && y<L.baseY-L.waterY?x:null;
    }
    function drop(e) {
      if(run.phase!=='build'||e.button!==0) return;
      const x=target(e); if(x!==null) place(selected,x);
    }
    function move(e) {
      if(!drag||e.pointerId!==drag.pointer) return;
      drag.ghost.style.transform=`translate(${e.clientX-22}px,${e.clientY-22}px)`;
      drag.ghost.classList.toggle('valid',target(e)!==null);
    }
    function cancel() { if(drag) drag.ghost.remove(); drag=null; }
    function release(e) {
      if(!drag||e.pointerId!==drag.pointer) return;
      const x=target(e), id=drag.id; cancel();
      if(x!==null&&run.phase==='build') { selected=id; place(id,x); }
    }
    panel.onpointerdown=e=>{
      const b=e.target.closest('[data-piece]'); if(!b||e.button!==0||drag) return;
      const ghost=document.createElement('div'); ghost.className='ts-ghost'; ghost.innerHTML=symbol(b.dataset.piece);
      panel.append(ghost); drag={id:b.dataset.piece,pointer:e.pointerId,ghost}; move(e);
    };
    panel.onclick=click; cv.addEventListener('pointerdown',drop);
    window.addEventListener('pointermove',move); window.addEventListener('pointerup',release);
    window.addEventListener('pointercancel',cancel); window.addEventListener('resize',focus);
    focus(); change([],false);
    let elapsed=0;
    return { tick(dt) {
      if(run.phase!=='running'||run.engine.paused) return;
      run.tick(dt); elapsed+=dt;
      if(run.phase!=='running') {
        cost=Math.min(2,run.energy-Math.max(0,2-run.days.length)); show();
      } else if(elapsed>.1) { refresh(); elapsed=0; }
    }};
  }
  ECO.tides={create,mount,layout,pieces,plant,decor};
})(globalThis.ECO);
