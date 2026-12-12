/* 器械共用一只抽屉。每次更新只换读数，不重建滑杆和按钮。 */
(function(ECO) {
  'use strict';
  const titles={lamp:'台灯',heat:'水温',feed:'定点投食',probe:'水质探针',env:'环境',drop:'滴管',tweezer:'镊子',lens:'放大镜'};
  const range=(attr,label,min,max,step,value)=>`<input ${attr} aria-label="${label}" type="range" min="${min}" max="${max}" step="${step}" value="${value}">`;
  const group=(attr,choices)=>`<div class="ins-options">${choices.map(([v,title])=>`<button data-${attr}="${v}">${title}</button>`).join('')}</div>`;
  const pair=(title,key)=>`<div><span>${title}</span><b data-live="${key}"></b></div>`;
  const metric=(label,unit,art)=>`<div class="ins-meter"><div><span>${label}</span><div><strong data-val></strong><i>${unit}</i></div></div>${art}</div>`;
  function open(el,tool,engine,app,pulse,close) {
    const s=engine.state, env=s.env, sp=ECO.params.SPECIES;
    const apply=a=>ECO.engine.apply(engine,a);
    const set=(key,value)=>apply({type:'env',key,value});
    const q=sel=>el.querySelector(sel);
    const live=(key,v)=>{const node=q(`[data-live="${key}"]`);if(node.textContent!==String(v))node.textContent=v;};
    const mark=(key,v)=>el.querySelectorAll(`[data-${key}]`).forEach(b=>b.setAttribute('aria-pressed',String(+b.dataset[key]===v)));
    el.dataset.instrument=tool;el.setAttribute('role','region');el.setAttribute('aria-label',titles[tool]);
    const glyph=document.querySelector(`[data-tool="${tool}"] svg`).outerHTML;
    el.innerHTML=`<header class="inst-head">${glyph}<h2>${titles[tool]}</h2><button class="inst-close" aria-label="关闭${titles[tool]}">×</button></header><div class="ins-body"></div>`;
    q('.inst-close').onclick=close;
    const body=q('.ins-body');
    let refresh=()=>{};
    if(tool==='lamp'||tool==='heat') {
      const lamp=tool==='lamp', min=lamp?0:16,max=lamp?100:32;
      const art=lamp?`<svg class="ins-art sun" viewBox="0 0 124 68"><path d="M5 52Q62 -36 119 52" stroke-dasharray="2 4"/><g class="sun-disc"><circle r="9" fill="currentColor"/><circle r="15" stroke-dasharray="1 4" stroke-width="4"/></g><path d="M4 53Q27 50 45 53T84 53T120 53M26 60Q44 58 60 60T98 60"/></svg>`:
        `<svg class="ins-art" viewBox="0 0 124 68"><path d="M76 42V12a6 6 0 0 1 12 0V42a11 11 0 1 1-12 0Z M94 12h10M94 22h6M94 32h10"/><circle cx="82" cy="51" r="6" fill="currentColor"/><path class="mercury" stroke-width="5" stroke-linecap="round"/><path d="M9 36Q24 30 37 36T67 36M26 45Q39 41 56 45"/></svg>`;
      body.innerHTML=metric(lamp?'亮度设定':'恒温设定',lamp?'%':'℃',art)+
        range('data-dial',lamp?'台灯亮度':'加热棒设定',min,max,lamp?1:.5,lamp?env.lamp*100:env.heater??s.water.temp)+
        `<div class="ins-scale"><span>${min}</span><span>${max}</span></div>`+
        group('preset',lamp?[[0,'关灯'],[35,'微光'],[65,'柔光'],[100,'强光']]:[[20,'20℃'],[24,'24℃'],[28,'28℃']])+
        `<div class="ins-readings">${lamp?pair('光周期','period')+pair('当前光照','day'):pair('实际水温','temp')+pair('室温','room')}</div>`+
        (lamp?'<p>光照随昼夜变化，夜里调亮也不会延长白天。</p>':'<button class="ins-action" data-act="heaterOff"></button>');
      const input=q('[data-dial]');
      const adjust=v=>{set(lamp?'lamp':'heater',lamp?v/100:v);refresh();};
      input.oninput=()=>adjust(+input.value);
      el.querySelectorAll('[data-preset]').forEach(b=>b.onclick=()=>adjust(+b.dataset.preset));
      if(!lamp) q('[data-act=heaterOff]').onclick=()=>adjust(env.heater==null?+input.value:null);
      refresh=()=>{
        const v=lamp?Math.round(env.lamp*100):env.heater, off=v==null;
        if(!off) input.value=v;
        q('[data-val]').textContent=off?'已关闭':lamp?v:v.toFixed(1);
        q('.ins-meter i').hidden=off;mark('preset',v);
        if(lamp) {
          const hour=s.t/3600%24, daylight=env.alwaysOn?1:ECO.chem.dayLight(hour,env.photoperiod);
          const u=Math.max(0,Math.min(1,(hour-6)/12));
          q('.sun-disc').setAttribute('transform',`translate(${5+114*u} ${52-176*u*(1-u)})`);
          q('.sun-disc').style.opacity=.22+.78*daylight*env.lamp;
          live('period',env.photoperiod+' h');live('day',daylight===0?'夜间':Math.round(daylight*v)+'%');
        } else {
          q('.mercury').setAttribute('d',`M82 52V${48-35*(input.value-min)/(max-min)}`);
          q('.ins-art').style.opacity=off?.45:1;
          live('temp',s.water.temp.toFixed(1)+' ℃');live('room',env.roomTemp+' ℃');
          q('[data-act=heaterOff]').textContent=off?'开启恒温 · '+input.value+' ℃':'关闭加热棒';
        }
      };
    } else if(tool==='feed') {
      app.portion??=.15;
      body.innerHTML=metric('瓶中剩余饲料','mgC/L',`<svg class="ins-art" viewBox="0 0 124 68"><path d="M24 32L45 41Q68 16 102 40Q80 64 45 46L24 55Q30 42 24 32ZM60 32L70 23L78 31M54 39Q68 35 79 39"/><circle cx="90" cy="39" r="2" fill="currentColor"/>${[61,73,89,99,80].map((x,i)=>`<circle cx="${x}" cy="${5+i*4}" r="1.6" fill="currentColor"/>`).join('')}</svg>`)+
        group('portion',[[.05,'少量'],[.15,'常规'],[.3,'加量']])+`<div class="ins-readings">${pair('每次投食','dose')}</div><p>点水中选择落点。剩余饲料会继续消耗氧气。</p>`;
      refresh=()=>{q('[data-val]').textContent=s.pools.feed.toFixed(2);mark('portion',app.portion);live('dose',app.portion.toFixed(2)+' mgC/L');};
      body.onclick=e=>{if(e.target.dataset.portion){app.portion=+e.target.dataset.portion;refresh();}};
    } else if(tool==='lens') {
      app.lensZoom??=2.2;
      body.innerHTML=metric('镜片倍率','×',`<svg class="ins-art" viewBox="0 0 124 68"><circle cx="68" cy="29" r="23"/><circle cx="68" cy="29" r="19"/><path d="M85 46L103 63M56 39Q55 22 80 17Q78 36 56 39L74 22"/></svg>`)+range('data-lens','放大倍率',1.5,4,.1,app.lensZoom)+group('magnify',[[1.5,'1.5×'],[2.2,'2.2×'],[3,'3×'],[4,'4×']])+`<p>在瓶身上移动或按住拖动镜片，观察鳍和叶片。</p>`;
      Object.assign(app.pointer,ECO.render.toScreen(ECO.render.layout.cx,460));
      refresh=()=>{q('[data-val]').textContent=app.lensZoom.toFixed(1);q('[data-lens]').value=app.lensZoom;mark('magnify',app.lensZoom);};
      q('[data-lens]').oninput=e=>{app.lensZoom=+e.target.value;refresh();};
      body.onclick=e=>{if(e.target.dataset.magnify){app.lensZoom=+e.target.dataset.magnify;refresh();}};
    } else if(tool==='env') {
      const rows=[['photoperiod','光周期',0,24,.5,'h'],['roomTemp','室温',14,34,.5,'℃'],['kh','碳酸盐硬度',0,12,.5,'dKH'],['salinity','盐度',0,35,1,'‰'],['volume','水量',1,10,.5,'L']];
      body.innerHTML=rows.map(([key,label,min,max,step,unit])=>`<label class="ins-slider"><span>${label}</span><output data-out="${key}">${env[key]} ${unit}</output>${range(`data-env="${key}"`,label,min,max,step,env[key])}</label>`).join('')+'<div class="ins-sub">底质</div>'+group('sub',[[0,'细砂'],[1,'底泥'],[2,'砾石']]);
      for(const [key,,,,,unit] of rows) q(`[data-env="${key}"]`).oninput=e=>{
        set(key,+e.target.value);q(`[data-out="${key}"]`).textContent=env[key]+' '+unit;
      };
      body.onclick=e=>{if(e.target.dataset.sub!=null){set('substrate',+e.target.dataset.sub);mark('sub',env.substrate);}};
      mark('sub',env.substrate);
    } else if(tool==='drop') {
      const options={nut:['营养液','补充氮、磷，可能促进藻类生长。',{type:'nutrient',n:.25,p:.03}],food:['饲料','一次加入 0.5 mgC/L。',{type:'feed',amount:.5}],med:['药剂','同时影响硝化菌。',{type:'med'}],path:['引入病菌','可能引发疾病。',{type:'pathogen',id:'vibrio'}]};
      body.innerHTML=`<div class="ins-readings">${pair('氨氮','nh4')+pair('余粮','food')}</div>`+Object.entries(options).map(([id,[label,hint]],i)=>`<button class="ins-dose ${i>1?'warn':''}" data-act="${id}"><span>${label}<small>${hint}</small></span><em>${i>1?'确认…':'投放'}</em></button>`).join('')+'<p role="status">仅在这里投放，点击画面不会加料。</p>';
      refresh=()=>{live('nh4',s.water.nh4.toFixed(3)+' mg/L');live('food',s.pools.feed.toFixed(2)+' mgC/L');};
      let pending=null,until=0;
      body.onclick=e=>{
        const b=e.target.closest('[data-act]');if(!b)return;
        const [label,,action]=options[b.dataset.act];
        if(pending&&pending!==b) pending.querySelector('em').textContent='确认…';
        if(b.classList.contains('warn')&&(pending!==b||performance.now()>until)) {
          pending=b;until=performance.now()+4000;b.querySelector('em').textContent='再次确认';
          q('[role=status]').textContent='再次点击执行此操作，4 秒后自动取消。';
          setTimeout(()=>{if(pending===b&&performance.now()>=until){pending=null;b.querySelector('em').textContent='确认…';q('[role=status]').textContent='已取消投放。';}},4050);return;
        }
        pending=null;if(b.classList.contains('warn')) b.querySelector('em').textContent='确认…';
        apply(action);if(action.type==='feed') ECO.life.feedAt(0);
        ECO.sound.drop();q('[role=status]').textContent='已操作 · '+label;refresh();
      };
    } else if(tool==='probe') {
      body.innerHTML=metric('溶解氧','mg/L','<svg class="ins-art signal" viewBox="0 0 120 60"><path d="M0 50H120" stroke-dasharray="2 4"/><polyline/></svg>')+
        `<div class="ins-readings">${pair('水温','temp')+pair('pH','ph')+pair('游离氨','nh3')+pair('浊度','turb')+pair('氨氮','nh4')+pair('硝酸盐','no3')}</div>
        <button class="ins-action" data-act="pulse">注入氧脉冲</button><p data-progress></p>`;
      const pb=q('[data-act=pulse]');
      pb.onclick=()=>{pulse();refresh();};
      refresh=()=>{
        const w=s.water;
        q('[data-val]').textContent=w.o2.toFixed(2);
        live('nh4',w.nh4.toFixed(3)+' mg/L');live('no3',w.no3.toFixed(2)+' mg/L');
        live('temp',w.temp.toFixed(1)+' ℃');live('ph',w.ph.toFixed(2));live('nh3',(1000*ECO.chem.nh3Fraction(w.ph,w.temp)*w.nh4).toFixed(2)+' µg/L');live('turb',w.turb.toFixed(1)+' NTU');
        const hist=engine.hist.slice(-36);
        q('polyline').setAttribute('points',hist.map((d,i)=>`${120*i/Math.max(1,hist.length-1)},${54-Math.min(50,d.o2*3)}`).join(' '));
        pb.disabled=!!(app.pulse&&!app.pulse.done);
        pb.textContent=pb.disabled?'正在观察恢复 · '+Math.floor((s.t-app.pulse.t0)/60)+' 分钟':'注入氧脉冲 · +0.5 mg/L';
        q('[data-progress]').textContent=pb.disabled?(engine.paused?'时间已暂停，继续模拟以完成测量。':'读数随模拟时间更新，关掉面板也会继续。'):app.lastTau?'上次恢复时间 τ ≈ '+app.lastTau.toFixed(1)+' 小时':'整瓶实时读数。脉冲用于估算溶氧恢复时间。';
      };
    } else if(tool==='tweezer') {
      const ids=['ceratophyllum','moss','chlorella','shrimp','snail','fish','microcystis','applesnail'];
      body.innerHTML=ids.map((id,i)=>{
        const animal=sp[id].kind==='fauna', amt=animal?'1 只':sp[id].seedC/2+' mgC/L';
        return `${i===0||i===3||i===6?`<h3>${i===0?'植物与藻类':i===3?'动物':'特殊物种'}</h3>`:''}<div class="ins-species"><span>${sp[id].name}<small>每次 ${amt}</small></span><button data-del="${id}" aria-label="减少${sp[id].name}">−</button><output data-live="${id}"></output><button data-add="${id}" aria-label="增加${sp[id].name}">+</button></div>`;
      }).join('');
      refresh=()=>{for(const id of ids) {
        const animal=sp[id].kind==='fauna', n=animal?ECO.state.countSpecies(s,id):s.flora[id]||0;
        live(id,animal?n:n.toFixed(1));q(`[data-del="${id}"]`).disabled=n<=0;
      }};
      body.onclick=e=>{
        const {add,del}=e.target.dataset,id=add||del;if(!id)return;
        if(sp[id].kind==='fauna') {
          if(add)apply({type:'animal',id,n:1});
          else {const a=s.animals.findLast(a=>a.sp===id);if(a) apply({type:'remove',uid:a.uid});}
        } else {
          const amount=sp[id].seedC/2;
          if(add) apply({type:'flora',id,amount});
          else apply({type:'prune',id,amount});
        }
        refresh();ECO.sound.click();
      };
    }
    const ranges=el.querySelectorAll('input[type=range]');
    function paintTracks() {
      for(const r of ranges) {
        const pct=100*(r.value-r.min)/(r.max-r.min)+'%';
        if(r.style.getPropertyValue('--fill')!==pct) r.style.setProperty('--fill',pct);
      }
    }
    body.addEventListener('input',paintTracks);
    body.addEventListener('click',paintTracks);
    el.refresh=()=>{refresh();paintTracks();};el.refresh();
  }
  ECO.instruments={open};
})(window.ECO);
