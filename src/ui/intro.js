/* 星潮：星环在鱼尾划过时散开，月亮变成一颗气泡。镜头退到玻璃之外。 */
(function (root) {
  'use strict';
  const ECO = root.ECO;
  const query = new URLSearchParams(location.search);
  const freeze = query.get('intro') ? Math.max(0, Number(query.get('intro')) || 0) : null;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const end = 9.75, strike = 3.85, version = '3';
  const {sin, cos, PI} = Math;
  const mix = (a,b,k) => a+(b-a)*k;
  const ease = (x,a,b) => {
    const p = Math.max(0,Math.min(1,(x-a)/(b-a)));
    return p*p*(3-2*p);
  };
  let t, last, raf, c, menu, hint, done, sky, room;
  let active = false, menuOpen = false, index = 0;
  let seed = 82;
  const rand = () => (seed = seed*16807 % 2147483647)/2147483647;
  const stars = Array.from({length:700}, () => [rand()-.5, rand()-.5, rand()**5,rand()*6.28]);
  const stems = Array.from({length:42}, (_,i) => {
    const x = (i%2 ? 1 : -1)*(42+rand()*169);
    return [x, (35+rand()*Math.abs(x)*1.49), rand()*6.28, rand()*36-18];
  });
  const jar = new Path2D('M-122 -283 L-122 -242 C-122 -198 -236 -200 -236 -103 L-236 226 Q-236 275 -194 282 Q0 309 194 282 Q236 275 236 226 L236 -103 C236 -200 122 -198 122 -242 L122 -283 Z');
  function oval(x,y,w,h,fill,stroke,lw=1) {
    c.beginPath(); c.ellipse(x,y,w,h,0,0,PI*2);
    if(fill) { c.fillStyle=fill; c.fill(); }
    if(stroke) { c.lineWidth=lw; c.strokeStyle=stroke; c.stroke(); }
  }
  function path(d,fill,stroke,lw=1) {
    const p = new Path2D(d);
    if(fill) { c.fillStyle=fill; c.fill(p); }
    if(stroke) { c.lineWidth=lw; c.strokeStyle=stroke; c.stroke(p); }
  }
  function gradient(g,colors) {
    colors.forEach((color,i)=>g.addColorStop(i/(colors.length-1),color)); return g;
  }
  const vertical = (a,b,...s) => gradient(c.createLinearGradient(0,a,0,b),s);
  const horizontal = (a,b,...s) => gradient(c.createLinearGradient(a,0,b,0),s);
  function glow(x,y,w,h,color) {
    c.save(); c.translate(x,y); c.scale(w,h);
    const g=c.createRadialGradient(0,0,0,0,0,1);
    g.addColorStop(0,color); g.addColorStop(1,'transparent');
    c.fillStyle=g; c.fillRect(-1,-1,2,2); c.restore();
  }

  // The same disc and inclined orbit stay in frame through the change of scale.
  function moon(k) {
    c.save();
    c.translate(9*sin(t*1.42)*k, -150*ease(t,4.05,6.88));
    c.scale(1-.78*k,1-.78*k);
    glow(0,0,83,83,'#94fdf98c');
    c.save(); c.rotate(-.32); c.globalAlpha*=1-k;
    for(let i=0;i<16;i++) oval(0,0,49+i*.94,7+i*.23,null,i===3?'#ffefc9eb':'#ceeaff43',i===3?.33:.14);
    c.restore();
    const g=c.createRadialGradient(-9,-7,1,-6,-5,28);
    gradient(g,['#122443','#162c48','#245070','#9bf7f5','#ffedbb']);
    c.save(); c.globalAlpha*=1-k; oval(0,0,21,21,g);
    c.clip();
    for(let j=0;j<22;j++) {
      const y=-24+j*2+sin(j*37+t)*.48;
      path(`M-24 ${y} Q0 ${y+8} 24 ${y-14}`,null,j%4?'#74d9ff19':'#f6f0ce20',.35+j%3*.44);
    }
    c.restore();
    oval(0,0,21,21,null,'#c7ffffd9',.38+k*.6);
    path('M-20 6 Q-11 28 10 18 Q-7 24 -20 6','#fff9ca');
    c.save(); c.rotate(-.32); c.globalAlpha*=1-k;
    for(let i=0;i<220;i++) {
      const a=i*2.4+t*.25, r=47+16*sin(i*34)**2+19*k;
      if(sin(a)<0 && Math.abs(cos(a)*r)<21) continue;
      oval(r*cos(a),(.16*r+sin(i*16)*1.5)*sin(a)+k*27*sin(i),.07+i%6*.025,.13,'#ffe8b6');
    }
    c.restore();
    c.globalAlpha*=k; oval(-9,-13,4,2.5,'#fff9df'); glow(-10,-13,7,7,'#f4ffffa0');
    c.restore();
  }

  // Sample concentric strips of the same nebula at different magnifications.
  // The gravitational lens becomes an outward travelling water wave.
  function lens(w,age) {
    if(!sky.naturalWidth || age>1.65) return;
    const wave=ease(age,-.18,.25), radius=23+age*116;
    c.save(); c.globalAlpha*=1-ease(age,1,1.65);
    for(let i=0;i<18;i++) {
      const r=mix(19+i*2.45,radius+(i-9)*2.3,wave);
      if(r<=1) continue;
      const factor=1+mix(.26*(1-i/18)**3,.047*sin(i*.85)*sin(i*PI/18),wave);
      const d=(r+3)/factor;
      c.save(); c.beginPath(); c.arc(0,0,r+2.6,0,2*PI); c.arc(0,0,r,0,2*PI,true); c.clip();
      const sw=sky.naturalWidth*d/w;
      c.drawImage(sky,sky.naturalWidth/2-sw,sky.naturalHeight/2-sw,2*sw,2*sw,-r-3,-r-3,2*r+6,2*r+6);
      c.restore();
    }
    c.restore();
  }
  function breakOrbit(age) {
    if(age<-.3 || age>2.45) return;
    const open=ease(age,-.3,.14), fade=1-ease(age,.95,2.45);
    c.save(); c.rotate(-.32); c.globalCompositeOperation='lighter';
    c.globalAlpha=open*(1-ease(age,.05,.66));
    glow(0,0,105,24,'#ffa954ae'); glow(0,0,130,1.4,'#ffdd8eee');
    for(let i=0;i<4;i++) {
      const u=age-i*.106;
      if(u<0) continue;
      const r=21+116*u;
      c.globalAlpha=(1-ease(u,.08,1.42))*(.68-i*.125);
      oval(0,0,r,r,null,'#b5fffccc',.24+u*.55);
      oval(0,0,r+1,r+1,null,'#87edff58',1.35);
    }
    for(let i=0;i<220;i++) {
      const a=i*2.4+strike*.25, r=47+16*sin(i*34)**2;
      const u=Math.max(0,age+.09-.16*cos(a)), speed=24+94*sin(i*42)**2;
      const x=r*cos(a)+u*speed*cos(i*73), y=.16*r*sin(a)+u*speed*sin(i*73)-u*u*49;
      const size=.18+ease(u,0,.94)*(1.9+.9*cos(i*19));
      c.globalAlpha=open*fade*(.55+.38*cos(i*11+age*3));
      if(u<.32) {
        const tail=6*sin(PI*u/.32);
        c.beginPath(); c.moveTo(x-tail*cos(i*73),y-tail*sin(i*73)); c.lineTo(x,y);
        c.strokeStyle='#ffd492'; c.lineWidth=.32; c.stroke();
      }
      oval(x,y,size,size,null,'#adf9ff',.18);
      oval(x-size*.4,y-size*.55,size*.32+.11,size*.21+.1,'#fff1cb');
    }
    c.restore();
  }

  function wake(x,y) {
    if(t<2.1 || t>4.95) return;
    c.save(); c.translate(x,y); c.globalCompositeOperation='lighter';
    const alpha=ease(t,2.1,3.2)*(1-ease(t,3.8,4.95));
    for(let i=0;i<14;i++) {
      c.globalAlpha=alpha*(.14+.15*cos(i)**2);
      c.strokeStyle=horizontal(-176,-27,'#ffd27300','#ff8530','#fffec1'); c.lineWidth=i%4?.32:1.18;
      c.beginPath();
      for(let j=0;j<=66;j++) {
        const u=j/66;
        c.lineTo(-27-150*u,2+u*(i-7)*2.3+(6+u*17)*sin(u*6+t*5+i*.14));
      }
      c.stroke();
    }
    c.restore();
  }

  // Translucent silk fins follow the tail with a phase lag.
  function fish(x,y,size,phase) {
    c.save(); c.translate(x,y); c.rotate(-.11+.085*sin(phase)); c.scale(size,size);
    glow(-3,1,74,27,'#ffb45c39');
    const beat=sin(phase*2.2), drift=sin(phase*2.2-1.3);
    for(const side of [-1,1]) {
      c.save(); c.scale(1,side);
      const dy=side*drift*6;
      const fin=horizontal(-79,-17,'#ffdf9220','#ff8349ae','#ffda89');
      path(`M-17 0 C-35 3 -49 ${30+dy} -81 ${19+dy} Q-68 ${18+dy} -61 ${9+dy} Q-49 ${-2+dy} -17 -2`,fin);
      for(let i=0;i<14;i++) {
        const v=i/14;
        path(`M-18 0 Q-39 ${v*13+beat*3} ${-54-v*23} ${v*20+dy+sin(v*PI)*5}`,null,'#fff5c067',.27);
      }
      path(`M11 6 Q-12 ${23+beat*3} -29 ${16+beat*3} Q-16 14 -11 4`,fin);
      c.restore();
    }
    path('M32 -1 C27 -12 10 -14 -4 -10 Q-23 -2 -33 0 Q-17 4 3 10 Q25 15 32 1Z',vertical(-12,12,'#ffffdf','#ffcb6a','#e56c37','#a54235','#ffd896'));
    for(let j=0;j<5;j++) for(let i=0;i<10;i++) {
      const xx=14-i*3-j%2*1.5, yy=(j-2)*3*(xx+26)/35;
      oval(xx,yy,1.3,.92,`rgba(255,245,189,${.24+.18*sin(i+j+phase)})`);
    }
    path(`M13 3 Q1 ${9+beat} -14 ${14+beat*3} Q-3 2 13 3`,'#ffe19cba');
    path('M18 -8 Q13 0 18 8',null,'#fff0b7ab',.6);
    oval(24,-3,2.3,2.3,'#242135','#fff8be',.8); oval(24.5,-3.6,.65,.65,'white');
    c.restore();
  }
  function garden(front) {
    for(let i=front?26:0; i<(front?42:26);i++) {
      const [x,len,p,bend]=stems[i];
      c.save(); c.translate(x,266); c.rotate((bend+sin(t*.88+p)*4)/115);
      const tint=front?'#0c4247':'#116064';
      path(`M0 2 Q${bend} ${-len*.53} 0 ${-len}`,null,tint,1.7);
      const leaf=vertical(-1,0,front?'#93b674':'#63b6a8',tint);
      for(let j=0;j<14;j++) {
        const u=(j+1)/15, w=(j%2?-1:1)*(8+sin(u*PI)*15);
        c.save();c.translate(2*bend*u*(1-u),-len*u); c.scale(w,len*.13);
        path('M0 0 Q.12 -.75 1 -1 Q.72 -.14 0 0',leaf);
        c.restore();
      }
      c.restore();
    }
  }
  function water(z) {
    const age=t-strike, k=ease(age,-.12,.72), dive=ease(age,-.15,1.97);
    c.save(); c.clip(jar);
    c.fillStyle=vertical(-220,300,'#abcdbb44','#38778491','#102b30'); c.fillRect(-240,-290,480,600);
    c.beginPath(); c.rect(-240,-155,480,460); c.clip();
    c.fillStyle=vertical(-155,290,'#a8f5cf','#227f83','#124158','#021926'); c.fillRect(-240,-155,480,470);
    const w=405-77*ease(t,0,3.6)+545*dive;
    c.globalAlpha=1-.83*dive;
    if(sky.naturalWidth) {
      c.save(); c.rotate((.16-.105*t)*(1-dive));
      c.drawImage(sky,-w/2,-w*.28125,w,w*.5625);
      lens(w,age); c.restore();
    }
    c.globalAlpha=(1-dive)*.55;
    c.fillStyle='#03122b'; c.fillRect(-240,-155,480,470);
    c.globalAlpha=1;
    for(const [u,v,r,p] of stars) {
      const dx=u*w+sin(t*.75+p)*r*10, dy=v*w*.5625-r*Math.min(8,t)*dive*3+sin(t+p)*r;
      const dist=Math.sqrt(dx*dx+dy*dy);
      const angle=(1-dive)*(.16-t*(.075+r*.082)+22/(dist+15));
      const zoom=1+(1-dive)*(480/(dist*dist+225)+r*.11*t);
      const x=zoom*(dx*cos(angle)-dy*sin(angle)), y=zoom*(dy*cos(angle)+dx*sin(angle));
      const a=(.58+.36*sin(t*1.5+p))*(1-.5*dive);
      const radius=(.48+1.88*r)/Math.sqrt(z);
      c.globalAlpha=a;
      oval(x,y,radius,radius,p<2?'#ffd795':'#e3ffff');
      if(r>.88) glow(x,y,radius*6,radius*6,'#b1ffef7f');
    }
    // A solitary glint chases its own orbit before the fish interrupts it.
    if(k<1) {
      c.save(); c.globalAlpha=1-k; c.rotate(-.32);
      const a=t*1.94-.96, x=56*cos(a), y=9*sin(a);
      glow(x,y,10,10,'#ffbb6fa1'); glow(x,y,11,.34,'#fff4b9');
      glow(x,y,.36,5,'#fff4b9'); oval(x,y,.64,.64,'#fffdea'); c.restore();
    }
    c.globalAlpha=dive;
    for(let i=0;i<10;i++) {
      const x=124-i*26;
      path(`M${x} -155 l${5+i%3*6} 0 l${-78+sin(t+i)*14} 340 l-64 0Z`,vertical(-155,180,'#edffb82b','#d2ffff00'));
    }
    c.globalAlpha=1;
    if(t<7.15) { c.globalAlpha=1-ease(t,6.8,7.15); moon(k); c.globalAlpha=1; }
    breakOrbit(age);
    if(t>4) { c.globalAlpha=ease(t,4,5.22); garden(false); c.globalAlpha=1; }
    const pass=ease(t,1.38,4.45), swim=t-4.45;
    const x=-231+301*pass+61*(cos(Math.max(0,swim)*.51)-1);
    const turn=swim>0 ? -Math.tanh(4*sin(swim*.51-.69)) : 1;
    const y=mix(4-12*sin((t-3.45)*2.6),14+16*sin(t*1.48),ease(t,4,5.5));
    wake(x,y);
    c.save(); c.translate(x,y); c.scale(Math.sign(turn||1)*(.31+.69*Math.abs(turn)),1);
    fish(0,0,1.06,t*1.48+2.7*ease(t,3.36,4.24)); c.restore();
    if(t>4) {
      for(let i=0;i<9;i++) {
        const y=218-(t*19+i*103)%365;
        oval(112+sin(y*.051+i)*8+i*3,y,1+i%4,1+i%4,null,'#d8ffef9c',.65);
      }
      c.globalAlpha=ease(t,4,5.22); garden(true); c.globalAlpha=1;
      for(let j=0;j<65;j++) {
        const x=211*sin(j*2.3),y=260+19*sin(j*21);
        oval(x,y,18+9*sin(j),14,vertical(y-14,y+9,'#546954','#0d3032','#071923'));
      }
      c.fillStyle=vertical(247,299,'#081e2400','#071822','#07131a'); c.fillRect(-240,247,480,55);
    }
    c.restore();
  }

  function glass() {
    c.save(); c.clip(jar);
    for(const s of [-1,1]) {
      c.save(); c.scale(s,1);
      c.fillStyle=horizontal(170,237,'#0a303000','#061e3038','#11485525','#87efca42','#0a354985','#ccffeab3');
      c.fillRect(168,-211,70,495);
      path('M83 -204 C175 -175 224 -168 224 -65 L221 207 Q212 244 175 250 C211 199 197 -76 193 -108 Q186 -174 83 -204',s===1?'#fff5c531':'#a5feff24');
      path('M147 -196 Q226 -161 222 -97 L220 82 Q218 -110 213 -119 Q208 -160 147 -196',s===1?'#fff7d8ce':'#c6ffffa1');
      path('M155 -187 Q195 -169 201 -135 L186 -143 Q177 -169 155 -187','#ffffff6b');
      path('M172 -134 L189 -124 L189 -12 L176 -22Z','#f5fffd1e');
      path('M230 162 Q244 270 184 276 Q230 256 230 162','#c7ffffbd');
      c.restore();
    }
    oval(0,-155,211,12,'#d8ffdc42','#ddfff5c4',1.4);
    oval(0,-155,205,8,null,'#fffce387',.65);
    oval(0,270,218,19,'#07122055','#bcfff48c',2);
    oval(0,267,208,14,null,'#9ef9cf50',3);
    c.restore();
    c.strokeStyle='#dcffffb0'; c.lineWidth=2; c.stroke(jar);
    // Pitted cork, double lip and the thin caustic along the base.
    path('M-118 -313 L-108 -239 Q0 -223 108 -239 L118 -313Z',horizontal(-119,119,'#472921','#985d36','#75402d','#a96939','#e4a662'));
    for(let i=0;i<410;i++) {
      const x=110*sin(i*62), y=-308+(i*73.57)%63;
      oval(x,y,.4+i%5,.46+i%2*.44,i%4?'#34161865':'#ffdd9480');
    }
    oval(0,-313,118,9,'#bc8551','#ffd794b3',1.3);
    oval(0,-312,108,6,null,'#8a542fa8',.8);
    path('M-134 -283 Q0 -269 134 -283 L134 -256 Q0 -238 -134 -256Z',horizontal(-134,134,'#bdfffda6','#0e435087','#17373572','#133539a8','#fff1acc4'),'#dafff7ca',1.3);
    oval(0,-283,134,10,null,'#ffecc78c',2);
    oval(0,-255,134,11,null,'#c9f9f48c',1);
    path('M-100 -276 L-87 -274 L-87 -254 L-100 -256Z M-83 -274 L-80 -274 L-80 -253 L-83 -254Z','#ffffff87');
    path('M-197 281 Q-12 306 171 283 Q-10 314 -197 281','#dbffebbc');
    glow(186,-151,44,27,'#ffefb278'); glow(185,-151,36,2,'#ffefb29c');
  }
  // 菜单像一幅会动的自然图谱。窗外的星轨穿过瓶后，瓶颈上系着与标题相同的鱼印。
  let aimX=0, aimY=0, driftX=0, driftY=0;
  function parallax(e) {
    if(!menuOpen||reduced||e.pointerType==='touch') return;
    aimX=e.clientX/innerWidth-.5; aimY=e.clientY/innerHeight-.5;
  }
  function orbit() {
    c.save(); c.rotate(-.28);
    oval(0,0,353,339,null,'#ffdfa04a',1);
    oval(0,0,366,352,null,'#fff1c12b',.8);
    for(let i=0;i<120;i++) {
      c.save(); c.rotate(i*PI/60);c.translate(0,346+7*sin(i*PI/60)**2);
      c.fillStyle=i%10?'#fff0cd65':'#ffe6accc';c.fillRect(-.5,-2,1,i%10?4:14); c.restore();
    }
    for(let i=0;i<4;i++) {
      const a=t*.045+i*PI/2,x=353*cos(a),y=339*sin(a);
      glow(x,y,24,24,'#ffc28185');oval(x,y,3,3,'#fff1c9');
      glow(x,y,14,1,'#fff0ae');glow(x,y,1,14,'#fff0ae');
    }
    c.restore();
  }
  function pendant() {
    path('M-120 -245 Q-42 -220 119 -240 M-119 -241 Q5 -218 119 -244',null,'#5a3724',4);
    path('M-120 -246 Q-42 -221 119 -241 M-119 -242 Q5 -219 119 -245',null,'#efc478',1.3);
    c.save(); c.translate(86,-237);c.rotate(-.22+sin(t*1.45)*.04+driftX*.16);
    path('M0 0 Q-5 30 0 56 M4 0 Q9 18 2 55',null,'#65381f',2.7);
    path('M0 0 Q-5 30 0 56',null,'#efc583',1);
    c.translate(1,72);oval(2,4,21,21,'#26141277');
    oval(0,0,21,21,vertical(-21,21,'#d27746','#983c29','#67231b'),'#f6bc7c',1.5);
    oval(0,0,16,16,null,'#f2b978',.8);
    path('M-10 -6 L-4 -2 Q5 -8 12 0 Q5 7 -4 2 L-10 6 L-8 0 Z','#ffdfa0');oval(7,-.6,1.2,1.2,'#943421');c.restore();
  }
  function frond(x,y,dir,angle,scale) {
    c.save(); c.translate(x,y); c.scale(dir*scale,scale); c.rotate(angle+.023*sin(t*.65+x));
    path('M0 0 Q28 -164 182 -249',null,'#0b2527',3);
    for(let j=1;j<18;j++) {
      const u=j/18, len=18+69*sin(PI*u);
      c.save(); c.translate(56*u+126*u*u,-328*u+79*u*u); c.rotate(.15+u*.92);
      for(const side of [-1,1]) {
        c.save(); c.scale(side*len,len);
        path('M0 0 Q.14 -.4 .79 -.61 Q.44 -.07 0 0',j%3?'#0a2021':'#102c2c','#38534b',.006);
        path('M0 0 Q.32 -.27 .68 -.54',null,'#7096754f',.009);c.restore();
      }
      c.restore();
    }
    c.restore();
  }
  function render() {
    const W=c.canvas.width,H=c.canvas.height, ratio=W/H;
    const pull=.78*ease(t,3.98,7.1)+.22*ease(t,5.18,8.86);
    const z=Math.exp(mix(Math.log(6.46)+.17*ease(t,0,3.7),0,pull));
    const scale=Math.min(W/1600,H/900);
    const compact=ratio<=1;
    const destX=compact?W*.5:W*.5+scale*277;
    const destY=compact?H*.355:H*.5+scale*18;
    const size=compact?Math.min(W/750,H/1140):scale;
    const mag=mix(Math.max(W/1600,H/900),size,pull)*z;
    c.save(); c.setTransform(1,0,0,1,0,0);
    c.fillStyle='#12293b'; c.fillRect(0,0,W,H);
    const reveal=ease(t,7.3,9.6);
    const px=mix(W/2,destX,pull)+driftX*mag*16*reveal, py=mix(H/2,destY,pull)+mag*29*sin(pull*PI)+driftY*mag*10*reveal;
    c.translate(px,py); c.scale(mag,mag);
    if(t>4.4) {
      if(room.naturalWidth) {
        const left=Math.max(1077,px/mag), right=Math.max(523,(W-px)/mag);
        const top=Math.max(468,py/mag), bottom=Math.max(432,(H-py)/mag);
        c.drawImage(room,-left-18+driftX*15,-top-10+driftY*8,left+right+36,top+bottom+20);
      }
      for(let i=0;i<86;i++) {
        const x=510-(i*187.751)%1580,y=-541+(i*327.5+t*(82+i%37))%774;
        path(`M${x} ${y}l-1 ${10+i%21}`,null,'#caf3ff23',.65);
      }
      if(!reduced && t>6.7 && t<7.65) {
        c.save(); c.globalAlpha=ease(t,6.7,6.87)*(1-ease(t,6.87,7.65));
        glow(-305,-304,570,610,'#c4edff84');
        path('M-187 -482 l-54 97 16 -7 -47 67 23 -9 -77 118 48 -92 -19 8 55 -81 -12 5Z','#e5faffaa');
        c.restore();
      }
      glow(80,273,429,59,'#ffb56b96'); glow(-75,298,271,42,'#69e7beac');
      oval(0,281,260,25,'#03131abf');
      for(let i=0;i<19;i++) {
        oval(47*sin(i*33+t*.27),300+i*3.3,140-i*5+24*sin(i+t*.35),.4+i%3*.24,'#b4ffe536');
      }
    }
    if(reveal>0) {
      c.save();c.globalAlpha=reveal; orbit();
      if(!compact) {
        frond((W-px)/mag+5,290,-1,-.15,1.17);
        frond((W-px)/mag-20,300,-1,-.72,.9);
      }
      c.restore();
    }
    water(z);
    if(t>4.4) {
      glass();
      if(reveal>0) {
        c.save();c.globalAlpha=reveal;pendant();
        c.globalCompositeOperation='lighter';
        for(let i=0;i<42;i++) {
          const x=455*sin(i*6.81)+28*sin(t*.29+i),y=323*cos(i*2.52)+26*cos(t*.43+i);
          if(Math.abs(x)<230) continue;
          c.globalAlpha=reveal*(.5+.44*sin(t*1.25+i));
          glow(x,y,10,10,'#ffbb5c88');oval(x,y,1.35,1.35,'#ffeaa3');
        }
        c.restore();
      }
      if(t<8.5) {
        c.save(); c.clip(jar); c.globalAlpha=ease(t,5.5,6.2)*(1-ease(t,7,8.5));
        const glint=218-443*ease(t,5.4,8.3);
        c.transform(1,0,-.22,1,glint,0);
        c.fillStyle=horizontal(-37,37,'#fffcec00','#fffae935','#c9fffa00');
        c.fillRect(-37,-290,74,590); c.fillStyle='#fffacd44'; c.fillRect(-31,-290,2,590);
        c.restore();
      }
    }
    c.restore();
    if(reveal>0&&!compact) {
      c.save();c.resetTransform();c.globalAlpha=reveal;
      c.fillStyle=horizontal(0,W*.55,'#02151ebd','#04182680','#09172200');c.fillRect(0,0,W*.55,H);
      c.scale(scale,scale);c.translate(-driftX*24,-driftY*18);
      frond(W/scale+40,H/scale+44,-1,.26,1.31);
      frond(-65,H/scale+24,1,-.35,1.22);c.restore();
    }
    if(compact && pull>.5) {
      c.save(); c.resetTransform(); c.globalAlpha=ease(pull,.5,.95); c.fillStyle=vertical(H*.49,H*.75,'#081d2b00','#081d2b'); c.fillRect(0,H*.49,W,H); c.restore();
    }
    if(t>=8.08 && !menuOpen) {
      menu.hidden=false;
      menu.style.opacity=ease(t,8.08,9.18);
      menu.querySelector('nav').style.opacity=ease(t,8.93,end);
      if(t>=end) {
        menuOpen=true; hint.hidden=true; menu.inert=false;
        menu.style.opacity=1; menu.querySelector('nav').style.opacity=1;
        document.body.classList.add('intro-menu-open');
      }
    }
  }

  function select(i) {
    const n=menu.querySelectorAll('.im-item').length;
    index=(i+n)%n;
    menu.querySelectorAll('.im-item').forEach((b,j)=>b.classList.toggle('sel',j===index));
    menu.querySelector('.im-caption').textContent=menu.querySelector('.sel').dataset.caption;
  }
  function replay() {
    t=0; last=performance.now(); menuOpen=false; menu.hidden=true; menu.inert=true; select(0);
    document.body.classList.remove('intro-menu-open'); hint.hidden=false;
    render();
  }
  function skip(e) {
    if(menuOpen || freeze!==null) return;
    e.preventDefault(); e.stopImmediatePropagation();
    t=end; render();
  }
  function key(e) {
    if(!menuOpen) return skip(e);
    if(e.repeat && (e.key==='Enter'||e.key===' ')) { e.preventDefault(); return; }
    if(e.key==='ArrowDown' || e.key==='ArrowUp') {
      e.preventDefault(); select(index+(e.key==='ArrowDown'?1:-1));
      menu.querySelector('.sel').focus({preventScroll:true});
    } else if((e.key==='Enter'||e.key===' ') && !menu.contains(document.activeElement)) {
      e.preventDefault(); menu.querySelector('.sel').click();
    }
  }
  function makeMenu() {
    hint=document.createElement('div'); hint.className='intro-hint show'; hint.textContent='点击或按任意键跳过';
    menu=document.createElement('section'); menu.className='intro-menu'; menu.hidden=true; menu.inert=true;
    const saved=ECO.free.resume();
    const entries=[
      ['free','自由模式','亲手布景，观察一瓶生命的昼夜变化。','M12 21V10Q13 3 21 3Q21 12 12 13 M12 18Q3 17 3 9Q10 9 12 16M7 21H17'],
      ['new','三夜守瓶','只剩六格灯力，守住三个昼夜。','M18 16A9 9 0 0 1 8 3A9.2 9.2 0 1 0 21 15ZM17 3V9M14 6H20'],
      ['tutorial','新手教程','从一只空瓶开始，亲手点亮第一盏灯。','M12 6Q7 2 2 5V19Q7 16 12 20Q17 16 22 19V5Q17 2 12 6V20'],
      ['demo','稳态示例','打开第九天的瓶子，看一个已成形的世界。','M7 3H17V6L20 9V20Q20 22 17 22H7Q4 22 4 20V9L7 6ZM7 6H17M4 12Q8 9 12 12T20 12']
    ];
    menu.innerHTML=`<div class="im-title"><h1>密封之后</h1><p>AFTER SEAL</p></div>
      <nav aria-label="主菜单">${entries.map(([act,title,caption,d])=>`<button class="im-item" data-act="${act}" data-caption="${caption}"><svg aria-hidden="true" viewBox="0 0 24 24"><path d="${d}"/></svg>${title}</button>`).join('')}</nav>
      <p class="im-caption" aria-live="polite"></p>
      <footer>${saved?`<button data-act="resume">继续上次 · 第 ${1+Math.floor(saved.state.t/86400)} 天</button>`:''}<button data-act="replay">重看序幕</button><button data-act="sound">声景</button></footer>`;
    document.body.append(hint,menu);
    const audio=menu.querySelector('[data-act=sound]');
    menu.querySelectorAll('.im-item').forEach((b,i)=>{
      b.onpointerenter=b.onfocus=()=>select(i);
    });
    select(0);
    menu.onclick=e=>{
      if(!menuOpen) return;
      const act=e.target.closest('button')?.dataset.act;
      if(act==='replay') replay();
      if(['free','new','demo','tutorial','resume'].includes(act)) finish(act);
      if(act==='sound') audio.textContent=ECO.sound.toggle()?'声景 · 开':'声景 · 关';
    };
  }
  function frame(now) {
    if(!active) return;
    const dt=(now-last)/1000;
    if(dt>=(menuOpen?1/31:0)) {
      last=now;
      const f=1-Math.exp(-dt*3.6);driftX+=(aimX-driftX)*f;driftY+=(aimY-driftY)*f;
      if(!menuOpen || !reduced) { t+=Math.min(.15,dt); render(); }
    }
    raf=requestAnimationFrame(frame);
  }
  function finish(choice) {
    if(!active) return;
    active=false; menuOpen=false; cancelAnimationFrame(raf);
    root.removeEventListener('keydown',key,true); root.removeEventListener('pointerdown',skip,true);
    root.removeEventListener('resize',render);
    root.removeEventListener('pointermove',parallax);
    menu.remove(); hint.remove(); document.body.classList.remove('intro-menu-open');
    menu=hint=sky=room=null;
    try { localStorage.setItem('eco.intro.v1',version); } catch {}
    done(choice);
  }
  function play(opts) {
    c=document.getElementById('scene').getContext('2d'); done=opts.onDone;
    active=true; makeMenu();
    let seen=false;
    try { seen=localStorage.getItem('eco.intro.v1')===version; } catch {}
    t=freeze??((seen||reduced)&&!query.has('intro')?end:0);
    hint.hidden=freeze!==null;
    room=new Image(); sky=new Image();
    room.src='src/assets/rainfall.webp'; sky.src='src/assets/stardust.webp';
    root.addEventListener('resize',render);
    root.addEventListener('pointermove',parallax);
    root.addEventListener('keydown',key,true); root.addEventListener('pointerdown',skip,true);
    render();
    Promise.allSettled([room.decode(),sky.decode()]).then(()=>{
      if(!active) return;
      render(); last=performance.now();
      if(freeze===null) raf=requestAnimationFrame(frame);
    });
  }
  ECO.intro={play,finish,freeze,shouldPlay:()=>!['no-intro','shot','ui','demo'].some(k=>query.has(k)),
    get t(){return t;},get active(){return active;},get menuOpen(){return menuOpen;}};
})(window);
