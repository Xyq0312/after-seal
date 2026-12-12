/* 观察档案：只解释这只瓶已经记录下来的事实。 */
(function(ECO){
  'use strict';
  const species=ECO.params.SPECIES;
  const pad=n=>String(Math.floor(n)).padStart(2,'0');
  const time=t=>`第 ${Math.floor(t/86400)+1} 天 ${pad(t/3600%24)}:${pad(t/60%60)}`;
  const escape=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  const causes={
    oxygen:['缺氧','下一次先减少动物数量，保持其余条件不变，对比天亮前的溶氧低点。'],
    ammonia:['游离氨过高','暂停追加饲料，观察游离氨是否回落。重试时减少初始投放量。'],
    ph:['酸碱度异常','对照早晚 pH 和二氧化碳读数，观察偏离是否持续。'],
    temperature:['温度应激','核对居民的温度范围与实际水温，检查夜间降温和白天升温。'],
    food:['长期能量不足','对照居民能量与瓶中余粮，检查是否存在食物竞争。'],
    illness:['疾病损伤','查看同种居民的健康变化，区分个体疾病与全瓶水质异常。'],
    toxin:['藻毒素损伤','查看藻量和浊度的变化，检查是否存在持续的藻华。'],
    age:['达到寿命上限','这是个体寿命事件，不能据此认定水质失稳。'],
    predation:['被捕食','这是捕食事件。若希望保留更多幼小居民，可调整物种搭配。'],
    unknown:['证据不足','缺少当时的个体记录，不能用现在的水质补推死因。'],
    stable:['暂无失稳记录','继续观察昼夜变化。一次平稳的记录并不能保证长期稳定。']
  };
  const rank=r=>Object.entries(r.loss||{}).filter(([k,v])=>causes[k]&&v>0).sort((a,b)=>b[1]-a[1]);
  function primary(r) {
    if(r.predator) return 'predation';
    if(r.aged) return 'age';
    return rank(r)[0]?.[0]||'unknown';
  }
  function analyze(s) {
    const event=s.incidents?.at(-1), death=s.autopsies?.at(-1);
    const gas=ECO.chem.nh3Fraction(s.water.ph,s.water.temp)*s.water.nh4;
    const now=s.water.o2<3?'oxygen':gas>.05?'ammonia':s.water.ph<6.4||s.water.ph>8.6?'ph':null;
    const cause=now || (event?({o2:'oxygen',nh3:'ammonia',ph:'ph'}[event.id]||'unknown'):
      death?primary(death):s.stats.deaths?'unknown':'stable');
    const [title,advice]=causes[cause];
    let note='',scope=now?'当前水质':event?'最近一次告警':death?'最近一次死亡':'观察结论';
    if(!now&&event) note=`${time(event.t)}，`;
    if(now||event) {
      if(cause==='oxygen') {
        note+=`溶氧 ${(now?s.water.o2:event.value).toFixed(2)} mg/L，低于 3 mg/L 警戒线。`;
        if(event?.id==='o2') {
          const sinks=[['动物呼吸',event.animal],['植物和藻类呼吸',event.resp],['分解',event.decay],['硝化',event.nitrify]].sort((a,b)=>b[1]-a[1]);
          note+=`告警当步${event.light<.01?'几乎没有灯光，':''}${event.lid>.5?'瓶口密封，气体交换受限。':'瓶口敞开。'}`;
          if(sinks[0][1]>0) note+=`记录的四项耗氧中，${sinks[0][0]}最多。`;
          if(event.photo<sinks.reduce((v,p)=>v+p[1],0)) note+='光合产氧未能抵消这四项耗氧。';
        }
      } else if(cause==='ammonia') note+=`游离氨 ${((now?gas:event.value)*1000).toFixed(1)} µg/L，高于 50 µg/L 警戒线，可能造成急性应激。`;
      else if(cause==='ph') note+=`pH ${(now?s.water.ph:event.value).toFixed(2)}，偏离 6.4–8.6 的参考范围。仅凭 pH 无法判定死亡原因。`;
      if(!now) note+='当前三项读数已回到参考范围。';
    } else if(death) {
      note=`${time(death.t)}，${species[death.sp].name}离去。`;
      if(!death.aged&&!death.predator) note+='这里列出的是该个体累计损伤最大的因素，不代表整个生态瓶已经崩溃。';
    } else note=s.stats.deaths?'此存档中没有对应的死亡快照。':'尚未记录水质告警或动物死亡。';
    return {cause,scope,title,note,advice};
  }
  function chart(engine,s) {
    const points=engine.hist.filter(p=>p.t<s.t).concat({t:s.t,o2:s.water.o2});
    const start=points[0].t;
    if(start===s.t) return '<p>暂无连续采样，运行一段时间后再查看。</p>';
    const ceiling=Math.max(12,...points.map(p=>p.o2),...(s.autopsies||[]).map(r=>r.o2));
    const x=t=>((t-start)/(s.t-start)*300).toFixed(2),y=n=>(86-n/ceiling*80).toFixed(2);
    const path=points.map(p=>`${x(p.t)},${y(p.o2)}`).join(' ');
    const marks=(s.autopsies||[]).filter(r=>r.t>=start).map(r=>`<circle cx="${x(r.t)}" cy="${y(r.o2)}" r="3" fill="#ecac71"/>`).join('');
    return `<svg viewBox="-4 0 308 92" role="img" aria-label="保留时段的溶氧曲线，红色虚线为 3 mg/L，圆点表示个体死亡"><path d="M0 86H300M0 46H300M0 6H300" stroke="#bdd9c82a"/><path d="M0 ${y(3)}H300" stroke="#fb996b" stroke-dasharray="3 4"/><polyline points="${path}" stroke="#99dbc1" stroke-width="1.8" fill="none"/>${marks}</svg><div class="rp-times">${time(start)}<span>${time(s.t)}</span></div>`;
  }
  function timeline(engine,s) {
    const events=[];
    for(const r of s.incidents||[]) {
      const label=r.id==='o2'?`溶氧告警 · ${r.value.toFixed(2)} mg/L`:r.id==='nh3'?`游离氨告警 · ${(1000*r.value).toFixed(1)} µg/L`:`酸碱告警 · pH ${r.value.toFixed(2)}`;
      events.push({t:r.t,label});
    }
    for(const r of s.autopsies||[]) events.push({t:r.t,label:`${r.nickname||species[r.sp].name} #${r.uid} 离去 · ${causes[primary(r)][0]}`});
    if(!events.length) return '';
    const latest=events.sort((a,b)=>a.t-b.t).slice(-5);
    const at=latest[0].t;
    const earlier=engine.hist.find(p=>p.t>=at-21600 && p.t<at);
    const describe=p=>`溶氧 ${p.o2.toFixed(2)} mg/L · pH ${p.ph.toFixed(2)}`;
    if(earlier) latest.unshift({t:earlier.t,label:'此前采样 · '+describe(earlier)});
    const lastAction=engine.logs.findLast(l=>l.t<at&&l.t>=at-21600&&l.type==='act');
    if(s.t>latest.at(-1).t) latest.push({t:s.t,label:'结算时 · '+describe(s.water)});
    if(lastAction) latest.push({t:lastAction.t,label:lastAction.text});
    return `<h3>失稳时间线</h3><ol class="rp-history">${latest.sort((a,b)=>a.t-b.t).map(e=>`<li><time>${time(e.t)}</time>${escape(e.label)}</li>`).join('')}</ol><small>按模拟时间排列。先后发生不等于存在因果关系。</small>`;
  }
  function caseFile(r) {
    const key=primary(r),sp=species[r.sp],loss=rank(r);
    const reason=r.predator?`模拟记录：被${species[r.predator].name}捕食。`:r.aged?`日龄超过该物种的 ${sp.lifespan} 天寿命上限。`:
      loss.length?`主要应激：${loss.map(([k,v])=>`${causes[k][0]} ${v.toFixed(1)} 点`).join('，')}。`:'无完整损伤记录。';
    return `<details><summary><span>${escape(r.nickname||sp.name)} · #${Number(r.uid)}</span><b>${causes[key][0]}</b></summary>
      <p>${time(r.t)}　${sp.name} · ${r.age.toFixed(1)} 日龄</p><p>${reason}</p>
      <dl class="rp-measures"><div><dt>溶氧</dt><dd>${r.o2.toFixed(2)} mg/L</dd></div><div><dt>游离氨</dt><dd>${(r.nh3*1000).toFixed(1)} µg/L</dd></div><div><dt>水温</dt><dd>${r.temp.toFixed(1)} ℃</dd></div><div><dt>能量</dt><dd>${Math.round(r.energy*100)}%</dd></div></dl>
      <p>${causes[key][1]}</p></details>`;
  }
  function page(engine,s,run=null) {
    const {scope,title,note,advice,cause}=analyze(s);
    const records=(s.autopsies||[]).slice().reverse();
    const start=s.startedAt??engine.hist[0]?.t??s.t;
    const duration=Math.max(0,s.t-start), stats=s.stats;
    const first=run?run.phase==='won'?'第三次日出':'封瓶中断':'阶段结算';
    const log=engine.logs.filter(e=>e.t<=s.t && e.type!=='nature').slice(-6).reverse();
    const min=Math.min(stats.minO2,s.water.o2);
    return `<div class="rp-sheet"><div class="rp-cover">
      <small>${run?'三夜守瓶 · '+(run.phase==='won'?'挑战完成':'挑战未通过'):'自由模式 · '+time(s.t)}</small>
      <h2 id="rp-title">${first}</h2><p>${s.startedAt==null?'当前记录跨度':'运行时长'}　${Math.floor(duration/3600)} 小时 ${pad(duration/60%60)} 分钟</p>
      <dl class="rp-counts"><div><dt>现存</dt><dd>${s.animals.length}</dd></div><div><dt>出生</dt><dd>${stats.births}</dd></div><div><dt>死亡</dt><dd>${stats.deaths}</dd></div></dl>
      <h3>溶氧轨迹 · mg/L</h3>${chart(engine,s)}<p>虚线：警戒值 3　圆点：死亡记录</p>
      <p>最低溶氧 ${min.toFixed(2)} mg/L<br>游离氨峰值 ${(stats.maxNH3*1000).toFixed(1)} µg/L</p>
      ${run?`<h3>挑战记录</h3><p>${run.phase==='won'?'连续守住 72 小时':escape(run.reason)} · 余电 ${run.energy} 格</p><p>${run.days.map((v,i)=>`第 ${i+1} 日最低溶氧 · ${v.toFixed(2)} mg/L`).join('<br>')}</p><p>共生 ${new Set(s.animals.map(a=>a.sp)).size} / 3 种 · 溶氧保底 ${min>=5?'达到 5':'低于 5'} mg/L</p>`:''}
      </div><div class="rp-record">
      <h3>失稳分析</h3><h2 class="${cause==='stable'?'rp-ok':''}">${scope} · ${title}</h2>
      <p>${note}</p><p class="rp-tip">${advice}</p>
      ${timeline(engine,s)}
      <h3>尸检报告 <small>${records.length} 份</small></h3>
      ${records.length?`<p>点击个体查看死亡时读数。损伤点为模型自上次满健康或记录开始以来的累计扣分，未扣除恢复量。</p>${records.map(caseFile).join('')}`:`<p>${stats.deaths?'旧记录缺少个体读数，无法追溯死因。':'没有动物死亡，不生成个体尸检。'}</p>`}
      ${stats.deaths>records.length?'<p>仅展示已保留的个体记录，最多 24 份。</p>':''}
      ${log.length?`<h3>近期记录</h3>${log.map(e=>`<p class="rp-line"><time>${time(e.t)}</time>${escape(e.text)}</p>`).join('')}`:''}
      </div></div>`;
  }
  function open(engine,s) {
    if(document.getElementById('settlement')) return;
    const dialog=document.createElement('dialog'); dialog.id='settlement';dialog.className='rp';dialog.setAttribute('aria-labelledby','rp-title');
    dialog.innerHTML=page(engine,s)+'<footer><button autofocus>返回研究</button></footer>';
    const paused=engine.paused;engine.paused=true;
    dialog.querySelector('button').onclick=()=>dialog.close();
    dialog.onclose=()=>{engine.paused=paused;dialog.remove();};
    dialog.onkeydown=e=>e.stopPropagation();
    document.body.append(dialog);dialog.showModal();
  }
  ECO.report={primary,analyze,page,open};
})(globalThis.ECO);
