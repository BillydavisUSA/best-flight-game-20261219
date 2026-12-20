// Glacier Rush — 3D canyon time trial. WebGL, no libraries, no network.
import{Renderer,M,clamp,lerp,hex,Geo}from'./gl.js';
import{buildWorld,terrainH,riverX,GATES,BRIDGES,SUPPLY,FINISH_S,COURSE,ENVS,surfaceH}from'./world.js';
import{buildJet}from'./jet.js';
import{drawHUD,MISSIONS}from'./hud.js';

const glc=document.getElementById('gl'),hud=document.getElementById('hud');
let R,world,jet;
try{R=new Renderer(glc);world=buildWorld(R.gl);jet=buildJet(R.gl);}
catch(e){const c=hud.getContext('2d');c.fillStyle='#07111d';c.fillRect(0,0,1280,720);
 c.fillStyle='#f4f8fa';c.font='700 30px system-ui';c.textAlign='center';
 c.fillText('WebGL is unavailable in this browser.',640,330);
 c.font='500 19px system-ui';c.fillText('Try a current Chrome, Edge, Firefox or Safari with hardware acceleration on.',640,372);
 throw e;}
const hc=hud.getContext('2d');
glc.addEventListener('webglcontextlost',e=>{e.preventDefault();if(st.mode==='fly')st.mode='pause';
 say('GRAPHICS CONTEXT LOST — RELOAD TO RECOVER','#ff5a4a');});
const shadowGeo=new Geo();for(let i=0;i<20;i++){const a=i/20*6.283,b=(i+1)/20*6.283;
 shadowGeo.tri([0,0,0],[Math.cos(a),0,Math.sin(a)*.45],[Math.cos(b),0,Math.sin(b)*.45],hex('#0a1418'));}
const shadowMesh=shadowGeo.build(R.gl);
const q=new URLSearchParams(location.search),shot=q.get('shot');
const bestStore=(()=>{try{return JSON.parse(localStorage.getItem('glacier-rush-best')||'[0,0,0]')}catch(e){return[0,0,0]}})();

const st={mode:'title',sel:0,mission:MISSIONS[0],best:bestStore,touch:matchMedia('(pointer:coarse)').matches,
 x:riverX(900),y:175,s:900,heading:0,pitch:0,roll:0,speed:88,throttle:.66,effThrottle:.66,
 fuel:.92,hull:1,gate:0,hits:0,misses:0,centres:0,results:[],chain:0,chainCentre:0,bestChain:0,
 score:0,time:0,vs:0,agl:160,gforce:1,msg:'',msgT:0,msgCol:'#ff9a2a',cam:0,finished:false,
 grade:'—',gradeCol:'#ffd27a',reason:'',windNow:0,stall:false,supply:[],ceilingT:0,
 joy:{bx:150,by:540,dx:0,dy:0,on:false},headingRel:0,mouse:{on:false,dx:0,dy:0}};
let envName='day',shake=0,invuln=0;
const keys={};
function toMenu(){st.mode='title';clearInput();silenceEngine();}
function clearInput(){for(const k in keys)keys[k]=false;touches.clear();
 st.joy.on=false;st.joy.dx=st.joy.dy=0;st.mouse.on=false;st.mouse.dx=st.mouse.dy=0;}
addEventListener('keydown',e=>{if(e.repeat){if(['KeyP','KeyC','KeyM','KeyR','Escape'].includes(e.code))e.preventDefault();return}
 keys[e.code]=true;initAudio();
 if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code))e.preventDefault();
 if(st.mode==='title'){if(e.code==='ArrowLeft')st.sel=(st.sel+2)%3;
  if(e.code==='ArrowRight')st.sel=(st.sel+1)%3;
  if(e.code==='Enter'||e.code==='Space')launch(st.sel);}
 else if(st.mode==='fly'){if(e.code==='KeyP'||e.code==='Escape')pauseGame();
  if(e.code==='KeyC')st.cam=(st.cam+1)%3;if(e.code==='KeyR')launch(st.sel);}
 else if(st.mode==='pause'){if(e.code==='KeyP'||e.code==='Enter')st.mode='fly';
  if(e.code==='KeyR')launch(st.sel);if(e.code==='Escape')toMenu();}
 else if(st.mode==='end'){if(e.code==='Enter'||e.code==='KeyR')launch(st.sel);
  if(e.code==='Escape')toMenu();}
 if(e.code==='KeyM')toggleMute();});
addEventListener('keyup',e=>keys[e.code]=false);
addEventListener('blur',()=>{if(st.mode==='fly')pauseGame();clearInput();});
document.addEventListener('visibilitychange',()=>{if(document.hidden){if(st.mode==='fly')pauseGame();clearInput();}});
function pauseGame(){st.mode='pause';clearInput();silenceEngine();}

// unified pointer input: cards, buttons, joystick, throttle, mouse-drag flight
const touches=new Map();
const CARD=i=>({x:88+i*376,y:262,w:348,h:196});
const inRect=(x,y,r)=>x>=r.x&&x<=r.x+r.w&&y>=r.y&&y<=r.y+r.h;
const BTN={pause:{x:1188,y:96,w:64,h:56},cam:{x:1112,y:96,w:64,h:56},
 thrUp:{x:1172,y:414,w:92,h:88},thrDn:{x:1172,y:516,w:92,h:88},
 again:{x:340,y:596,w:280,h:64},menu:{x:660,y:596,w:280,h:64},
 resume:{x:440,y:392,w:400,h:56},restart:{x:440,y:460,w:400,h:56},quit:{x:440,y:528,w:400,h:56}};
function pointerPos(e,t){const r=hud.getBoundingClientRect();
 return{x:(t.clientX-r.left)/r.width*1280,y:(t.clientY-r.top)/r.height*720};}
function press(x,y,id,isTouch){
 initAudio();
 if(st.mode==='title'){for(let i=0;i<3;i++)if(inRect(x,y,CARD(i))){launch(i);return}
  return;}
 if(st.mode==='end'){if(inRect(x,y,BTN.again))launch(st.sel);
  else if(inRect(x,y,BTN.menu))toMenu();return;}
 if(st.mode==='pause'){if(inRect(x,y,BTN.resume))st.mode='fly';
  else if(inRect(x,y,BTN.restart))launch(st.sel);
  else if(inRect(x,y,BTN.quit))toMenu();return;}
 if(st.mode==='fly'){
  if(inRect(x,y,BTN.pause)){pauseGame();return}
  if(inRect(x,y,BTN.cam)){st.cam=(st.cam+1)%3;return}
  if(isTouch&&x<460){st.joy.bx=x;st.joy.by=y;st.joy.on=true;st.joy.id=id;st.joy.dx=st.joy.dy=0;}
  else if(!isTouch){st.mouse.on=true;st.mouse.bx=x;st.mouse.by=y;st.mouse.dx=st.mouse.dy=0;}
 }}
hud.addEventListener('touchstart',e=>{e.preventDefault();st.touch=true;
 for(const t of e.changedTouches){const p=pointerPos(e,t);touches.set(t.identifier,p);press(p.x,p.y,t.identifier,true);}}
 ,{passive:false});
hud.addEventListener('touchmove',e=>{e.preventDefault();
 for(const t of e.changedTouches){const p=pointerPos(e,t);
  if(touches.has(t.identifier))touches.set(t.identifier,p);
  if(st.joy.on&&t.identifier===st.joy.id){
   st.joy.dx=clamp((p.x-st.joy.bx)/60,-1,1);st.joy.dy=clamp((p.y-st.joy.by)/60,-1,1);}}}
 ,{passive:false});
const endTouch=e=>{for(const t of e.changedTouches){touches.delete(t.identifier);
 if(t.identifier===st.joy.id){st.joy.on=false;st.joy.dx=st.joy.dy=0;}}};
hud.addEventListener('touchend',endTouch);hud.addEventListener('touchcancel',endTouch);
hud.addEventListener('mousedown',e=>{if(e.button!==0)return;const p=pointerPos(e,e);press(p.x,p.y,'mouse',false);});
addEventListener('mousemove',e=>{if(!st.mouse.on)return;const p=pointerPos(e,e);
 st.mouse.dx=clamp((p.x-st.mouse.bx)/140,-1,1);st.mouse.dy=clamp((p.y-st.mouse.by)/120,-1,1);});
addEventListener('mouseup',()=>{st.mouse.on=false;st.mouse.dx=st.mouse.dy=0;});
hud.addEventListener('wheel',e=>{e.preventDefault();if(st.mode==='fly')
 st.throttle=clamp(st.throttle-Math.sign(e.deltaY)*.07,0,1);},{passive:false});

function launch(i){st.sel=i;st.mission=MISSIONS[i];envName=st.mission.env;clearInput();
 Object.assign(st,{mode:'fly',x:riverX(900),y:175,s:900,heading:0,pitch:0,roll:0,
  speed:88,throttle:.66,effThrottle:.66,fuel:st.mission.fuel,hull:1,gate:0,hits:0,misses:0,
  centres:0,results:[],chain:0,chainCentre:0,bestChain:0,score:0,time:0,finished:false,
  reason:'',vs:0,gforce:1,stall:false,ceilingT:0,cam:0,supply:SUPPLY.map(()=>false),
  msg:'GO!',msgT:1.6,msgCol:'#5fe3d0'});
 st.agl=st.y-surfaceH(st.x,st.s);shake=0;invuln=0;initAudio();beep(880,.18,'sine',.12);}
function say(m,col='#ff9a2a'){st.msg=m;st.msgT=1.8;st.msgCol=col}
function finish(ok,reason=''){if(st.mode==='end')return;st.mode='end';st.finished=ok;st.reason=reason;
 const sc=st.score,hitRate=st.hits/GATES.length;
 st.grade=!ok?'DNF':(st.hits>=11&&st.centres>=6&&sc>5200)?'S':sc>3800&&hitRate>=.75?'A':
  sc>2600?'B':sc>1500?'C':'D';
 st.gradeCol=st.grade==='S'?'#ffd27a':st.grade==='A'?'#5fe3d0':'#f4f8fa';
 if(ok&&sc>st.best[st.sel]){st.best[st.sel]=Math.round(sc);
  try{localStorage.setItem('glacier-rush-best',JSON.stringify(st.best))}catch(e){}}
 silenceEngine();beep(ok?660:220,.4,'triangle',.14);}

// audio: tiny synth engine + chimes
let AC=null,eng=null,muted=false;
function initAudio(){if(AC||shot)return;try{AC=new(window.AudioContext||window.webkitAudioContext)();
 eng=AC.createOscillator();const g=AC.createGain(),f=AC.createBiquadFilter();
 eng.type='sawtooth';f.type='lowpass';f.frequency.value=420;g.gain.value=0;
 eng.connect(f).connect(g).connect(AC.destination);eng.start();eng.gainNode=g;}catch(e){}}
function silenceEngine(){if(eng&&AC)eng.gainNode.gain.setTargetAtTime(0,AC.currentTime,.08);}
function beep(fr,dur,type='sine',vol=.1){if(!AC||muted)return;
 const o=AC.createOscillator(),g=AC.createGain();o.type=type;o.frequency.value=fr;
 g.gain.setValueAtTime(vol,AC.currentTime);
 g.gain.exponentialRampToValueAtTime(.0001,AC.currentTime+dur);
 o.connect(g).connect(AC.destination);o.start();o.stop(AC.currentTime+dur);}
function toggleMute(){muted=!muted;if(muted)silenceEngine();}

function damage(amount,label){
 if(invuln>0)return false;
 st.hull-=amount;shake=1;invuln=1.2;st.chain=0;st.chainCentre=0;
 say(label,'#ff5a4a');beep(90,.4,'square',.16);
 if(st.hull<=0){st.hull=0;finish(false,label.replace('!',''));return true}
 return false;}

function step(dt){
 if(st.mode!=='fly')return;
 st.time+=dt;st.msgT=Math.max(0,st.msgT-dt);invuln=Math.max(0,invuln-dt);
 shake=Math.max(0,shake-dt*2.5);
 let rollIn=0,pitchIn=0;
 if(keys.ArrowLeft||keys.KeyA)rollIn-=1;
 if(keys.ArrowRight||keys.KeyD)rollIn+=1;
 if(keys.ArrowUp||keys.KeyW)pitchIn+=1;
 if(keys.ArrowDown||keys.KeyS)pitchIn-=1;
 if(st.joy.on){rollIn+=st.joy.dx;pitchIn-=st.joy.dy;}
 if(st.mouse.on){rollIn+=st.mouse.dx;pitchIn-=st.mouse.dy;}
 if(keys.ShiftLeft||keys.ShiftRight||keys.KeyE)st.throttle=clamp(st.throttle+dt*.55,0,1);
 if(keys.KeyQ)st.throttle=clamp(st.throttle-dt*.55,0,1);
 for(const t of touches.values()){
  if(inRect(t.x,t.y,BTN.thrUp))st.throttle=clamp(st.throttle+dt*.6,0,1);
  if(inRect(t.x,t.y,BTN.thrDn))st.throttle=clamp(st.throttle-dt*.6,0,1);}
 // fuel: lever vs effective thrust. Empty tank = no thrust, no flame.
 st.fuel=Math.max(0,st.fuel-dt*(.0022+st.throttle*.0045)*st.mission.burn);
 st.effThrottle=st.fuel>0?st.throttle:0;
 const targetRoll=clamp(rollIn,-1,1)*1.05;
 st.roll=lerp(st.roll,targetRoll,1-Math.exp(-dt*4.2));
 const ceil=st.mission.ceiling||760;
 let pitchTarget=clamp(pitchIn,-1,1)*.5;
 if(st.y>ceil-60)pitchTarget=Math.min(pitchTarget,Math.max(-.1,(ceil-st.y)/300));
 st.pitch=lerp(st.pitch,pitchTarget,1-Math.exp(-dt*3.4));
 st.heading+=Math.sin(st.roll)*dt*0.62*(110/Math.max(60,st.speed));
 st.heading=clamp(st.heading,-1.15,1.15);
 st.stall=st.speed<64&&st.pitch>.12;
 const targetSpeed=st.fuel>0?52+st.effThrottle*118-Math.sin(st.pitch)*36:44;
 st.speed=lerp(st.speed,targetSpeed,1-Math.exp(-dt*.7));
 // wind: displayed value is the real lateral drift (m/s, signed)
 st.windNow=Math.sin(st.time*.55+st.s*.0004)*st.mission.wind;
 const prev={s:st.s,x:st.x,y:st.y};
 const horiz=Math.cos(st.pitch)*st.speed;
 st.s+=Math.cos(st.heading)*horiz*dt;
 st.x+=Math.sin(st.heading)*horiz*dt+st.windNow*dt;
 st.y+=Math.sin(st.pitch)*st.speed*dt-(st.stall?26*dt:0);
 st.y=Math.min(st.y,780);
 st.vs=lerp(st.vs,(st.y-prev.y)/Math.max(dt,.001),1-Math.exp(-dt*6));
 st.gforce=1+Math.abs(Math.sin(st.roll))*1.4;
 st.headingRel=st.heading;
 // --- collisions first (segment order): fatal impact beats any gate/finish
 const surf=surfaceH(st.x,st.s);
 if(st.y<surf+5){
  const overWater=Math.abs(st.x-riverX(st.s))<190&&surf<=4.5;
  if(damage(.34,overWater?'WATER IMPACT!':'TERRAIN STRIKE!'))return;
  st.y=surf+26;st.pitch=Math.max(st.pitch,.18);
 }
 for(const b of BRIDGES){
  const xc=riverX(b.s);
  if(Math.abs(st.s-b.s)<20&&Math.abs(st.x-xc)<b.half&&
     st.y>b.deckY-9&&st.y<b.deckY+13){
   if(damage(.3,'BRIDGE DECK!'))return;
   st.y=b.deckY+30;st.pitch=Math.max(st.pitch,.15);}
  for(const tx of[xc-b.towerOff,xc+b.towerOff])
   if(Math.abs(st.s-b.s)<17&&Math.abs(st.x-tx)<15&&st.y<b.topY){
    if(damage(.3,'BRIDGE TOWER!'))return;
    st.x=tx+(st.x<tx?-26:26);}
 }
 st.agl=Math.max(0,st.y-surfaceH(st.x,st.s));
 // mission ceiling (night): sustained breach fails the run
 if(st.mission.ceiling){
  if(st.y>st.mission.ceiling){st.ceilingT+=dt;
   if(st.ceilingT>3){finish(false,'CEILING BREACH');return}}
  else st.ceilingT=Math.max(0,st.ceilingT-dt);}
 // --- supply rings (mission 2)
 if(st.mission.supply)SUPPLY.forEach((sp,i)=>{
  if(!st.supply[i]&&prev.s<sp.s&&st.s>=sp.s){
   const f=(sp.s-prev.s)/Math.max(.001,st.s-prev.s);
   const ix=lerp(prev.x,st.x,f),iy=lerp(prev.y,st.y,f);
   if(Math.hypot(ix-sp.x,iy-sp.y)<sp.r){st.supply[i]=true;
    st.fuel=clamp(st.fuel+.38,0,1);st.score+=150;say('SUPPLY +FUEL','#5fe3d0');beep(1040,.25,'sine',.13);}}});
 // --- gate crossing, interpolated to the gate plane (frame-rate proof)
 const gt=GATES[st.gate];
 if(gt&&prev.s<gt.s&&st.s>=gt.s){
  const f=(gt.s-prev.s)/Math.max(.001,st.s-prev.s);
  const ix=lerp(prev.x,st.x,f),iy=lerp(prev.y,st.y,f);
  const d=Math.hypot(ix-gt.x,iy-gt.y);
  if(d<gt.r){const centre=d<gt.r*.34;
   st.hits++;st.chain++;st.bestChain=Math.max(st.bestChain,st.chain);
   if(centre){st.centres++;st.chainCentre++;}else st.chainCentre=0;
   const mult=1+Math.min(st.chain-1,4)*.25;
   const pts=Math.round((centre?260:160)*mult);
   st.score+=pts;st.results.push(centre?'centre':'hit');
   say((centre?'CENTRE! +':'GATE +')+pts,centre?'#ffd27a':'#5fe3d0');
   beep(centre?1180:880,.22,'sine',.13);if(centre)setTimeout(()=>beep(1560,.25,'sine',.1),90);
  }else{st.misses++;st.chain=0;st.chainCentre=0;st.results.push('miss');
   say('MISSED GATE','#ff5a4a');beep(240,.3,'square',.06);}
  st.gate++;
 }
 // --- finish arch: only here is the run judged
 if(st.s>=FINISH_S){
  const need=st.mission.need;
  if(st.hits>=need){
   st.score+=Math.max(0,Math.round((150-st.time)*22))+Math.round(st.hull*300)+Math.round(st.fuel*150);
   finish(true);
  }else finish(false,'ONLY '+st.hits+'/'+GATES.length+' GATES — NEED '+need);
  return;
 }
 if(eng&&AC){const g=muted||st.mode!=='fly'?0:.012+st.effThrottle*.038;
  eng.frequency.value=55+st.effThrottle*95+st.speed*.25;
  eng.gainNode.gain.setTargetAtTime(g,AC.currentTime,.06);}
}

function render(t){
 const env=ENVS[envName];
 const fwd=[Math.sin(st.heading),Math.sin(st.pitch)*.55,-Math.cos(st.heading)];
 // camera roll compensation: the horizon stays (nearly) level while the
 // aircraft banks -- only a hint of roll is passed to the camera up vector
 let cam,look,up=[Math.sin(st.roll)*.07,1,0];
 const jetPos=[st.x,st.y,-st.s];
 if(st.mode==='title'){
  const a=t*.07;cam=[riverX(1250)+Math.sin(a)*330,225,-1250+Math.cos(a)*330];
  look=[riverX(1500),130,-1500];up=[0,1,0];
  st.x=riverX(1400);st.y=175;st.s=1400;st.heading=.1;st.roll=.16;st.pitch=.03;
 }else if(st.cam===1){
  cam=[jetPos[0]+fwd[0]*14,jetPos[1]+4.5,jetPos[2]+fwd[2]*14];
  look=[jetPos[0]+fwd[0]*300,jetPos[1]+fwd[1]*300,jetPos[2]+fwd[2]*300];
 }else if(st.cam===2){
  cam=[jetPos[0]+Math.cos(st.heading)*95,jetPos[1]+16,jetPos[2]+Math.sin(st.heading)*95];
  look=jetPos;
 }else{
  const back=44,upOff=13.5;
  cam=[jetPos[0]-fwd[0]*back,jetPos[1]+upOff,jetPos[2]-fwd[2]*back];
  look=[jetPos[0]+fwd[0]*190,jetPos[1]+fwd[1]*190-6,jetPos[2]+fwd[2]*190];
 }
 if(shake>0){cam=[cam[0]+(Math.random()-.5)*shake*3,cam[1]+(Math.random()-.5)*shake*3,cam[2]];}
 R.frame({cam,look,up,fov:1.12,sun:env.sun,fog:env.fog,fogD:env.fogD,amb:env.amb,
  time:t,skyA:env.skyA,skyB:env.skyB});
 const I=M.ident();
 const wt=envName==='night'?[.34,.42,.58]:envName==='dusk'?[.98,.86,.78]:[1,1,1];
 R.draw(world.far,I,null,4,wt);
 R.draw(world.terrain,I,null,4,wt);
 R.draw(world.water,I,null,1);
 for(const chunk of world.forest)if(Math.abs(chunk.s-st.s)<3400)R.draw(chunk.mesh,I,null,0,wt);
 R.draw(world.props,I,null,0,wt);
 R.draw(world.clouds,I,null,5,envName==='night'?[.25,.3,.4]:envName==='dusk'?[.95,.8,.72]:[.96,.98,1]);
 for(const b of world.bridges){R.draw(b.mesh,I,null,0,wt);R.draw(b.lamps,I,null,2,[1.7,1.45,1.05]);}
 GATES.forEach((g,i)=>{if(i<st.gate||i>st.gate+3)return;
  const pulse=i===st.gate?1+Math.sin(t*4)*.035:1;
  const fade=i===st.gate?1:i===st.gate+1?.75:.45;
  const tint=(i===st.gate?env.gateNext:env.gate).map(v=>v*fade);
  const model=M.mul(M.trans(g.x,g.y,-g.s),M.scale(pulse,pulse,pulse));
  R.draw(world.gates[i],model,null,2,tint);});
 if(st.mission&&st.mission.supply)SUPPLY.forEach((sp,i)=>{if(st.supply[i])return;
  R.draw(world.supply[i],M.trans(sp.x,sp.y,-sp.s),null,2,hex('#3fe08a'));});
 // finish arch lamps: warm emissive, gentle pulse, brightest at night
 {const fp=(envName==='night'?2.1:envName==='dusk'?1.65:1.25)*(1+Math.sin(t*3.2)*.1);
  R.draw(world.finishLamps,I,null,2,[fp,fp*.72,fp*.38]);}
 {const gy=surfaceH(st.x,st.s)+1.6,alt=st.y-gy;
  const sc=clamp(26-alt*.05,9,26),fade=clamp(1-alt/420,.15,1);
  R.draw(shadowMesh,M.mul(M.trans(st.x+14,gy,-st.s+8),M.scale(sc,1,sc)),null,2,
   [.55*fade,.6*fade,.62*fade]);}
 if(st.cam!==1||st.mode!=='fly'){
  const jm=M.mul(M.trans(jetPos[0],jetPos[1],jetPos[2]),
    M.mul(M.rotY(-st.heading),M.mul(M.rotX(st.pitch),M.rotZ(-st.roll))));
  R.draw(jet.body,jm,null,6,envName==='night'?[.55,.6,.72]:[1,1,1]);
  R.draw(jet.glow,jm,null,2);
  if(st.effThrottle>0.25&&st.mode!=='title'){
   const fl=(0.1+st.effThrottle*0.5)*(1+Math.sin(t*43)*0.045+Math.sin(t*71)*0.03);
   const fw=0.55+st.effThrottle*0.3;
   const fm=M.mul(jm,M.mul(M.trans(0,-0.35,15.5),M.scale(fw,fw,fl)));
   R.draw(jet.flame,fm,null,2);
  }
 }
 drawHUD(hc,st);
}

// deterministic screenshot poses: state consistent with the real rules
// (gate count = gates already passed at that s, hits/centres/chain agree)
if(shot&&['cover','dusk','night','title','end'].includes(shot)){
 const poses={
  cover:{mode:'fly',sel:0,s:1930,x:riverX(2150)+55,y:192,heading:.05,roll:.3,pitch:.04,
   speed:104,throttle:.7,effThrottle:.7,fuel:.88,hull:1,gate:1,hits:1,misses:0,centres:0,
   results:['hit'],chain:1,bestChain:1,score:160,time:11.4,vs:3.4,agl:188,msg:'',msgT:0},
  dusk:{mode:'fly',sel:1,s:4550,x:riverX(5000)-60,y:196,heading:-.08,roll:-.32,pitch:.06,
   speed:118,throttle:.8,effThrottle:.8,fuel:.52,hull:.94,gate:5,hits:5,misses:0,centres:2,
   results:['hit','centre','hit','hit','centre'],chain:5,bestChain:5,score:2140,time:41.2,vs:5.2,agl:188,msg:'',msgT:0,
   supply:[true,false,false]},
  night:{mode:'fly',sel:2,s:6880,x:riverX(7160)-40,y:176,heading:.05,roll:.2,pitch:.02,
   speed:102,throttle:.72,effThrottle:.72,fuel:.55,hull:.94,gate:8,hits:7,misses:1,centres:3,
   results:['hit','centre','hit','miss','hit','centre','hit','centre'],chain:3,bestChain:3,
   score:2960,time:63.8,vs:-1.2,agl:170,msg:'',msgT:0},
  title:{mode:'title',sel:0},
  end:{mode:'end',sel:0,finished:true,grade:'A',gradeCol:'#5fe3d0',score:4980,time:96.4,
   gate:12,hits:11,misses:1,centres:5,bestChain:6,hull:.94,fuel:.31,
   results:['hit','centre','hit','hit','centre','miss','hit','centre','hit','centre','hit','centre'],
   s:10200,x:riverX(10200),y:190,msg:'',msgT:0},
 };
 const p=poses[shot];
 Object.assign(st,p);st.mission=MISSIONS[st.sel];envName=st.mission.env;
 st.headingRel=st.heading||0;st.windNow=st.mission.wind*.6;
 render(12.5);
}else{
 // fixed-step simulation: race time is real time at any frame rate
 let last=performance.now(),acc=0;const STEP=1/60;
 const loop=now=>{let dt=(now-last)/1000;last=now;
  if(dt>.25){if(st.mode==='fly')pauseGame();dt=0;}
  acc+=dt;let n=0;
  while(acc>=STEP&&n<15){step(STEP);acc-=STEP;n++;}
  if(n===15)acc=0;
  render(now/1000);requestAnimationFrame(loop);};
 requestAnimationFrame(loop);
}
window.__game={st,step,launch,GATES,BRIDGES,FINISH_S,keys,riverX};
