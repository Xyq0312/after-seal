/* 自由观察。只有造景草稿是临时的；镜头和观察对象都不写进仿真。 */
(function (ECO) {
  'use strict';
  const {pieces,plant,decor}=ECO.tides;
  const S=ECO.state, R=ECO.render;
  const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
  const $=id=>document.getElementById(id);
  const name=a=>a.nickname || ECO.params.SPECIES[a.sp].name+' '+String(a.uid).padStart(2,'0');
  const slot='eco.free.v1';
  function resume() {
    try {
      const data=JSON.parse(localStorage.getItem(slot));
      if(!data || data.state.version!==4 || !Array.isArray(data.state.animals)) return null;
      S.restorePlants(data.state);
      for(const snap of data.snaps) S.restorePlants(snap.state);
      const e=ECO.engine.create(data.state);
      e.hist=data.hist; e.snaps=data.snaps; e.logs=data.logs;
      e.speed=data.speed||60; e.paused=true;
      return e;
    } catch { return null; }
  }
  function mount(engine,app,closeTool) {
    const s=engine.state, cv=$('scene');
    const ui=document.createElement('div');
    document.body.classList.add('free-mode'); ui.id='freeView';
    const icon=d=>`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
    ui.innerHTML=`<nav class="fv-modes" aria-label="视角">
      <button data-mode="watch" title="观赏 (V)">${icon('M2 12Q12 -2 22 12Q12 26 2 12Z M15 12A3 3 0 1 1 9 12A3 3 0 1 1 15 12')}观赏</button>
      <button data-mode="care" aria-pressed="true" title="照料 (C)">${icon('M5 18Q0 5 21 3Q22 22 5 18L3 21M5 18L16 8M10 13L10 9M10 13L15 13')}照料</button>
      <button data-mode="study" title="研究 (R)">${icon('M12 6Q8 3 2 5V19Q7 17 12 20Q17 17 22 19V5Q16 3 12 6V20M5 9L9 10M15 10L19 9')}研究</button></nav>
      <button data-tour>自动巡游</button><button id="waterHint" title="查看水质变化"></button>
      <div class="fv-controls" aria-label="居民与存档">
      <button data-view="watch">${icon('M2 6L8 10Q15 3 22 12Q15 21 8 14L2 18Z M17 11V12M11 8L13 5 16 7')}居民</button><button data-view="save" title="保存主瓶到此浏览器，保留近期记录">${icon('M4 3H17L21 7V21H4Z M8 3V9H16V3M8 21V14H17V21')}<span>保存</span></button></div>
      <div class="fv-zoom" aria-label="观察镜头"><button data-view="minus" aria-label="缩小">−</button><button data-view="home" title="镜头复位">全景</button><button data-view="plus" aria-label="放大">＋</button></div>
      <div class="fv-tip" hidden></div>
      <section id="resident" hidden>
        <h2>居民手记<button data-watch="close" aria-label="关闭居民手记">×</button></h2><div class="fv-names"><button data-watch="prev" aria-label="上一只">‹</button><strong></strong><button data-watch="next" aria-label="下一只">›</button></div>
        <p class="fv-bio"></p><div class="fv-vital">
        <label>健康<meter min="0" max="100"></meter><output></output></label>
        <label>能量<meter min="0" max="135"></meter><output></output></label></div><p class="fv-status"></p>
        <div class="fv-name"><input aria-label="昵称" maxlength="12" placeholder="给它起个名字"><button data-watch="name">取名</button></div>
        <button data-watch="follow">跟随观察</button></section>
      <section id="garden" hidden></section><div id="roots"></div><div class="fv-mark" hidden></div>`;
    document.body.append(ui);
    ui.querySelector('.fv-controls').append($('resetBtn'));
    $('hud').append($('waterHint'));
    const pace=document.createElement('select');pace.id='pace';pace.setAttribute('aria-label','时间速度');
    document.querySelectorAll('.spd').forEach(b=>{
      if(+b.dataset.speed) pace.add(new Option(b.textContent,b.dataset.speed));
    });
    pace.onchange=()=>document.querySelector(`.spd[data-speed="${pace.value}"]`).click();
    $('toDawn').before(pace);
    const q=sel=>ui.querySelector(sel),book=$('resident'),garden=$('garden'),roots=$('roots');
    const label=q('.fv-tip'), mark=q('.fv-mark');
    let replaceUntil=0;
    function save() {
      if(app.review) return ECO.app.toast('请先回到现在，再保存主瓶。');
      try {
        const b=q('[data-view=save] span');
        if(localStorage.getItem(slot) && performance.now()>replaceUntil) {
          replaceUntil=performance.now()+4000; b.textContent='覆盖？';
          setTimeout(()=>{b.textContent='保存';},4000);
          return ECO.app.toast('只有一个本地存档。再次点击确认覆盖。');
        }
        // 只保留主瓶和近期记录，为离线网页的存储配额留出余量。
        const snapshots=engine.snaps.filter(p=>p.t<s.t).slice(-35);
        snapshots.push({t:s.t,state:s});
        localStorage.setItem(slot,JSON.stringify({state:s,speed:engine.speed,hist:engine.hist.slice(-432),snaps:snapshots,logs:engine.logs.slice(-100)}));
        replaceUntil=0; b.textContent='保存';
        ECO.app.toast('主瓶已保存 · 下次在主菜单选「继续上次」');
      } catch { ECO.app.toast('未能保存，请检查浏览器的本地存储权限和剩余空间。'); }
    }
    let draft=null, material=null, current=-1, history=[], pointer=null, watched=null, follow=false;
    let back=null, editCamera=null, elapsed=0, mode='care', tour=false, tourAge=0, tourIndex=0;
    const modes=ui.querySelectorAll('[data-mode]');
    const extras=document.createElement('button');
    extras.className='fv-extras';extras.setAttribute('aria-expanded','false');
    extras.innerHTML=icon('M4 7H20M4 17H20M9 4V10M15 14V20')+'<span>更多</span>';
    const drawer=document.createElement('div');drawer.className='fv-drawer';
    for(const id of ['heat','env','drop','tweezer','lens']) drawer.append(document.querySelector(`[data-tool="${id}"]`));
    $('tools').append(extras,drawer,$('sealBtn'));
    function more(on) {
      $('tools').classList.toggle('expanded',on);
      extras.querySelector('span').textContent=on?'收起':'更多';extras.setAttribute('aria-expanded',String(on));
    }
    extras.onclick=()=>{closeTool();more(!$('tools').classList.contains('expanded'));};
    let toolCamera=null;
    function instrument(on) {
      if(on) {
        more(false); toolCamera=R.view.cam;
        if(innerWidth/innerHeight<=.93) camera(home());
      } else {
        if(toolCamera&&innerWidth/innerHeight<=.93) camera(toolCamera);
        toolCamera=null;
      }
    }
    $('waterHint').onclick=()=>$('tabData').click();
    function setTour(on) {
      tour=on; tourAge=0; q('[data-tour]').textContent=on?'停止巡游':'自动巡游';
    }
    function changeMode(next) {
      if(draft || next===mode) return;
      if(next==='watch'&&app.review) $('rvBack').click();
      if(next!=='study'&&app.panel) $('nbClose').click();
      closeTool(); stopWatching(); more(false); setTour(false); pointer=null;
      mode=next; label.hidden=true;
      document.body.classList.toggle('quiet',mode==='watch');
      document.body.classList.toggle('studying',mode==='study');
      modes.forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.mode===mode)));
      camera(home());
      if(mode==='study'&&!app.panel) $('tabNote').click();
    }
    function home() {
      const {W,H,scale}=R.view;
      const narrow=W/H<.93, editing=!!draft;
      if(narrow&&toolCamera) {
        const z=Math.max(1,H*.36/(526*scale));
        return {x:R.layout.cx,y:453+.267*H/(scale*z),z};
      }
      const study=mode==='study', show=mode==='watch';
      const z=Math.max(1,Math.min(W*(narrow?.85:.39)/340,H*(show?.87:narrow?(editing?.47:study?.30:.54):editing?.84:study?.76:.68)/526)/scale);
      return {x:R.layout.cx+(study&&!narrow?W*.165/(scale*z):0),y:453+(show?0:narrow&&study?.264:narrow&&editing?.223:narrow?.012:.043)*H/(scale*z),z};
    }
    function camera(cam) {
      R.setCamera(cam);
      q('[data-view=home]').textContent=cam?cam.z.toFixed(1)+'×':'全景';
    }
    function zoom(by,x=innerWidth/2,y=innerHeight/2) {
      if(draft || app.lens) return;
      if(tour) setTour(false);
      if(follow) stopWatching();
      const {cam,scale,W,H}=R.view;
      const z=clamp(cam.z*by,1,Math.max(4,home().z*2.1));
      if(z===1) { camera(null); return; }
      const d=(1/cam.z-1/z)/scale;
      camera({z,x:clamp(cam.x+(x-W/2)*d,605,959),y:clamp(cam.y+(y-H/2)*d,210,725)});
    }
    function stopWatching() {
      if(back) camera(back);
      watched=null; follow=false; back=null; mark.hidden=true; book.hidden=true;
    }
    function updateBook() {
      if(!watched) return;
      const a=watched;
      q('.fv-names strong').textContent=name(a);
      q('.fv-bio').textContent=`${ECO.params.SPECIES[a.sp].name} · ${Math.floor(a.age)} 日龄 · ${(a.mass*1000).toFixed(1)} mg`;
      const readings=[Math.round(a.health),Math.round(a.energy*100)];
      book.querySelectorAll('meter').forEach((m,i)=>{
        m.value=readings[i];m.nextElementSibling.textContent=readings[i]+(i?'%':' / 100');
        m.classList.toggle('low',readings[i]<(i?50:60));
      });
      q('.fv-status').textContent=s.water.o2<3?'水中缺氧，留意溶氧告警。':a.health<50?'身体虚弱，检查水质与食物。':a.energy<.28?'能量偏低，留意食物是否充足。':a.sp==='fish'?'在水草上方巡游。':a.sp==='shrimp'?'在底砂附近活动。':'沿着瓶底缓慢移动。';
      const behavior=ECO.life.behavior(a.uid);
      if(behavior&&a.health>=50&&s.water.o2>=3) q('.fv-status').textContent=behavior;
      q('[data-watch=follow]').textContent=follow?'结束跟随':'跟随观察';
    }
    function watch(a) {
      if(!a) return ECO.app.toast('还没有居民，点「造景」放入第一只。');
      if(app.review||draft) return;
      closeTool(); more(false); label.hidden=true; watched=a; book.hidden=false;
      q('.fv-name input').value=a.nickname||''; updateBook();
    }
    function inspect(x,y) {
      let best=null,dist=Infinity;
      for(const a of s.animals) {
        const p=ECO.life.position(a.uid); if(!p) continue;
        const d=Math.hypot(x-p.x,y-p.y);
        if(d<dist && d<Math.max(18,(a.sp==='fish'?32:17)*R.scale*R.view.cam.z)) {best=a;dist=d;}
      }
      if(best) watch(best); else stopWatching();
    }
    // Every change belongs to the paused draft, including random draws for new residents.
    function remember() {
      history.push(S.cloneState(draft)); if(history.length>40) history.shift();
    }
    function edit() {
      if(draft||app.review) return;
      if(s.alarmHit) return ECO.app.toast('先处理水质告警，再开始造景。');
      if(s.env.lid>.5) return ECO.app.toast('瓶子已密封，先开瓶再造景。');
      closeTool(); more(false); stopWatching(); label.hidden=true;
      draft=S.cloneState(s); draft.scape ||= []; history=[]; material=null; current=-1;
      editCamera=R.view.cam; camera(home()); garden.hidden=false;
      document.body.classList.add('gardening'); drawPanel();
    }
    function finish(commit) {
      if(commit&&history.length) {
        Object.assign(s,draft); s.stats.interventions++;
        engine.logs.push({type:'act',t:s.t,text:`重新布景 · ${s.scape.length} 处景物，${s.animals.length} 只居民`});
        ECO.engine.sample(engine,true);
        const last=engine.snaps.at(-1);
        if(last?.t===s.t) last.state=S.cloneState(s);
      }
      draft=null; pointer=null; history=[]; garden.hidden=true; roots.replaceChildren();
      document.body.classList.remove('gardening'); camera(editCamera);
    }
    function drawPanel() {
      const part=draft.scape[current];
      const brush=Object.keys(pieces).map(id=>`<button data-material="${id}" aria-pressed="${id===material}"><svg viewBox="0 0 32 32"><path d="${pieces[id][2]}"/></svg>${pieces[id][0]}</button>`).join('');
      const animals=draft.animals.map((a,i)=>`<button data-animal="${i}" title="移出这只居民"></button>`).join('');
      garden.innerHTML=`<h2>水下庭院 <small>已暂停</small></h2>
        <div class="fv-brush">${brush}<button data-edit="move" aria-pressed="${!material}">${icon('M3 12H21M8 7L3 12 8 17M16 7L21 12 16 17')}移动</button></div>
        <p role="status">${material?'点水中放入'+pieces[material][0]+'，可以连续放置。':'左右拖动根部移位 · 重叠时再点切换'}</p>
        ${part?`<div class="fv-part"><b>${pieces[part.id][0]}</b><button data-edit="flip">翻转</button>${decor(part.id)?'<button data-edit="size">大小</button>':''}<button data-edit="remove">移除</button></div>`:''}
        <details><summary>瓶中居民 · ${draft.animals.length} 只</summary><div class="fv-list">${animals||'暂无居民'}</div></details>
        <div class="fv-edit"><button data-edit="undo" ${history.length?'':'disabled'}>撤销</button><button data-edit="empty">清空布景</button></div>
        <div class="fv-confirm" hidden><p>移出全部居民和景物？水质与时间会保留。</p><button data-edit="keep">保留</button><button data-edit="clearAll">确认清空</button></div>
        <div class="fv-edit"><button data-edit="cancel">取消</button><button data-edit="apply">完成布景</button></div>`;
      garden.querySelectorAll('[data-animal]').forEach((b,i)=>b.textContent=name(draft.animals[i])+'　移出');
      roots.innerHTML=draft.scape.map((p,i)=>`<button data-root="${i}" title="${pieces[p.id][0]}" aria-label="移动${pieces[p.id][0]}" aria-pressed="${i===current}"></button>`).join('');
      positionRoots();
    }
    function positionRoots() {
      draft.scape.forEach((p,i)=>{
        const point=ECO.life.rootPosition(R.layout,p.x);
        const pos=R.toScreen(point.x,point.y);
        roots.children[i].style.transform=`translate(${pos.x}px,${pos.y}px) translate(-50%,-50%)`;
      });
    }
    function place(e) {
      const pos=R.toScreen(R.layout.cx,R.layout.waterY), d=R.scale*R.view.cam.z;
      const x=(e.clientX-pos.x)/d, y=(e.clientY-pos.y)/d;
      if(!material||Math.abs(x)>160||y<0||y>R.layout.baseY-R.layout.waterY) return;
      const id=material, at=clamp(Math.round(x),-130,130);
      if(plant(id)||decor(id)) {
        if(draft.scape.length>=24) { q('#garden p').textContent='已有 24 处景物，先移除一些。';return; }
        remember();
        if(plant(id)) S.addFlora(draft,id,id==='moss'?5:8,at);
        else draft.scape.push({id,x:at});
      } else {
        if(draft.animals.length>=40) { q('#garden p').textContent='居民已达 40 只，请先移出一些。';return; }
        remember(); S.addAnimal(draft,id,1); draft.animals.at(-1).release=at;
      }
      ECO.sound.drop(); drawPanel();
    }
    function adjust(action) {
      const part=draft.scape[current];
      if(action==='cancel'||action==='apply') return finish(action==='apply');
      if(action==='undo'&&history.length) {draft=history.pop(); current=-1;}
      if(action==='move') {material=null;current=-1;}
      if(action==='empty') {
        const note=q('.fv-confirm');note.hidden=false;note.scrollIntoView({block:'nearest'});return;
      }
      if(action==='clearAll') {
        remember();draft.scape=[];draft.flora={};draft.animals=[];current=-1;material='ceratophyllum';
      }
      if(part && ['size','flip','remove'].includes(action)) {
        remember();
        if(action==='flip') part.flip=!part.flip;
        if(action==='size') part.size=part.size===1.32?.72:part.size===.72?1:1.32;
        if(action==='remove') {
          if(plant(part.id)) {
            const n=draft.scape.filter(p=>p.id===part.id).length;
            if(n===1) delete draft.flora[part.id]; else if(draft.flora[part.id]) draft.flora[part.id]*=(n-1)/n;
          }
          draft.scape.splice(current,1);current=-1;
        }
      }
      drawPanel();
    }
    ui.onclick=e=>{
      const b=e.target.closest('button'); if(!b) return;
      const d=b.dataset;
      if(d.mode) {changeMode(d.mode);return;}
      if(d.tour!=null) {setTour(!tour);if(!tour)camera(home());return;}
      if(d.view==='save') save();
      if(d.material) {material=d.material;current=-1;drawPanel();}
      if(d.animal!=null) {remember();draft.animals.splice(+d.animal,1);drawPanel();q('#garden details').open=true;}
      if(d.edit) adjust(d.edit);
      if(d.view==='plus'||d.view==='minus') zoom(d.view==='plus'?1.3:1/1.3);
      if(d.view==='home') {stopWatching();camera(home());}
      if(d.view==='watch') {if(watched) stopWatching();else watch(s.animals[0]);}
      if(!watched) return;
      if(d.watch==='name') {
        const input=q('.fv-name input');watched.nickname=input.value.trim();updateBook();
      }
      if(d.watch==='prev'||d.watch==='next') watch(s.animals[(s.animals.indexOf(watched)+(d.watch==='prev'?-1:1)+s.animals.length)%s.animals.length]);
      if(d.watch==='follow') {
        follow=!follow;
        if(follow) back=R.view.cam; else {camera(back);back=null;}
        updateBook();
      }
      if(d.watch==='close') stopWatching();
    };
    roots.onpointerdown=e=>{
      if(e.button!==0||e.target.dataset.root==null||pointer) return;
      const near=Array.from(roots.children).filter(b=>{
        const r=b.getBoundingClientRect();return Math.hypot(r.left+r.width/2-e.clientX,r.top+r.height/2-e.clientY)<12;
      }).map(b=>+b.dataset.root);
      current=near.length>1?near[(near.indexOf(current)+1)%near.length]:+e.target.dataset.root;
      material=null;
      pointer={id:e.pointerId,start:e.clientX,anchor:draft.scape[current].x};
      if(e.isTrusted) roots.setPointerCapture(e.pointerId);
      drawPanel(); e.preventDefault();
    };
    cv.addEventListener('wheel',e=>{
      if(e.ctrlKey||app.review||app.tool||mode==='study') return;
      e.preventDefault();zoom(Math.exp(-clamp(e.deltaY,-140,140)*.002),e.clientX,e.clientY);
    },{passive:false});
    cv.addEventListener('pointerdown',e=>{
      if(e.button!==0||pointer||app.review||app.tool||mode==='study') return;
      if(tour) setTour(false);
      if(draft) return place(e);
      pointer={id:e.pointerId,start:e.clientX,top:e.clientY,cam:R.view.cam};
    });
    window.addEventListener('pointermove',e=>{
      if(!pointer||pointer.id!==e.pointerId) return;
      const dx=e.clientX-pointer.start, dy=e.clientY-pointer.top;
      if(draft) {
        if(!pointer.moved && Math.abs(dx)<2) return;
        if(!pointer.moved) { remember();pointer.moved=true; }
        const item=draft.scape[current];
        delete item.auto;
        item.initialX??=pointer.anchor;
        item.x=clamp(Math.round(pointer.anchor+dx/(R.view.cam.z*R.scale)),-130,130);
        positionRoots(); return;
      }
      if(Math.hypot(dx,dy)<5&&!pointer.moved) return;
      pointer.moved=true;
      const {x,y,z}=pointer.cam;
      if(z>1) { if(follow) stopWatching();camera({z,x:clamp(x-dx/(R.scale*z),605,959),y:clamp(y-dy/(R.scale*z),210,725)}); }
    });
    window.addEventListener('pointerup',e=>{
      if(!pointer||pointer.id!==e.pointerId) return;
      if(draft) drawPanel();
      else if(!pointer.moved&&!document.body.classList.contains('quiet')) inspect(e.clientX,e.clientY);
      pointer=null;
    });
    window.addEventListener('pointercancel',()=>{pointer=null;});
    window.addEventListener('keydown',e=>{
      if(e.key==='Escape') {
        if($('chartModal')?.classList.contains('show')) return;
        if(draft) finish(false); else if(app.review) $('rvBack').click(); else if(mode!=='care') changeMode('care');
        else {closeTool();stopWatching();more(false);} return;
      }
      if(e.key==='Enter'&&e.target===q('.fv-name input')) q('[data-watch=name]').click();
      if(e.ctrlKey||e.metaKey||e.altKey||e.target.matches?.('input,textarea,select')) return;
      if(draft && e.key.toLowerCase()==='z') adjust('undo');
      const next={v:'watch',c:'care',r:'study'}[e.key.toLowerCase()];
      if(next) changeMode(next);
    });
    window.addEventListener('resize',()=>{pointer=null;camera(home());if(draft) positionRoots();});
    function tick(dt) {
      const water=app.review||s;
      const light=water.env.alwaysOn?1:ECO.chem.dayLight(water.t/3600%24,water.env.photoperiod);
      ui.style.setProperty('--shade',((1-light)*.22).toFixed(2));
      if(mode!=='care'&&s.alarmHit) changeMode('care');
      if(tour) {
        tourAge+=dt;
        if(tourAge>=7) {tourAge=0;tourIndex++;}
        const a=s.animals[tourIndex%(s.animals.length+1)];
        const p=a&&ECO.life.position(a.uid), target=home();
        const {cam,scale,W,H}=R.view, f=1-Math.exp(-dt*2.1);
        if(p) {
          target.x=cam.x+(p.x-W/2)/(cam.z*scale);
          target.y=cam.y+(p.y-H/2)/(cam.z*scale);
          target.z*=1.75+.26*Math.sin(tourAge*.4);
        }
        camera({x:cam.x+f*(target.x-cam.x),y:cam.y+f*(target.y-cam.y),z:cam.z+f*(target.z-cam.z)});
      }
      if(!watched) return;
      if(app.review||!s.animals.includes(watched)) {stopWatching();return;}
      const p=ECO.life.position(watched.uid); if(!p) return;
      mark.hidden=false;mark.style.transform=`translate(${p.x}px,${p.y}px)`;
      if(follow) {
        const {cam,scale,W,H}=R.view, f=1-Math.exp(-dt*6);
        camera({x:cam.x+f*(p.x-W*.5)/(cam.z*scale),y:cam.y+f*(p.y-H*.45)/(cam.z*scale),z:cam.z+f*(Math.max(3.1,home().z*1.65)-cam.z)});
      }
      elapsed+=dt;if(elapsed>.35) {updateBook();elapsed=0;}
    }
    camera(home());
    return {edit,stopWatching,tick,changeMode,instrument,get draft(){return draft;}};
  }
  ECO.free={mount,resume};
})(window.ECO);
