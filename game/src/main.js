// Glacier Rush — 3D canyon time trial. WebGL, no libraries, no network.
import{Renderer,M,clamp,lerp,hex,Geo}from'./gl.js';
import{buildWorld,terrainH,riverX,GATES,BRIDGES,SUPPLY,FINISH_S,COURSE,ENVS,surfaceH,WORLD_COLLIDERS,FIRE_STATION,HELIPAD}from'./world.js';
import{buildJet}from'./jet.js';
import{drawHUD,MISSIONS,MENU,MAPS,PERIODS,WEATHERS}from'./hud.js';
import{buildArchipelago,islandH,archSurfaceH,nearestShore,SEA_Y,ARCH_COLLIDERS,RUNWAY,runwayLocal,runwayPoint}from'./archipelago.js';

const glc=document.getElementById('gl'),hud=document.getElementById('hud');
let R,world,arch,jet,rainMesh,snowMesh,splashMesh;
try{R=new Renderer(glc);world=buildWorld(R.gl);arch=buildArchipelago(R.gl);jet=buildJet(R.gl);
 // precipitation: REAL CPU particles in world space (not a translating
 // texture volume). Rain streaks fall fast and slanted and splash on the
 // actual surface; snowflakes fall slowly, flutter, and settle as fading
 // white patches. Every particle travels from cloud height to the ground
 // before recycling -- nothing vanishes halfway.
 // rain streak geometry is vertical; the shader rotates every streak
 // by this session's single rain angle (st.rainAngle), and particle
 // velocity uses the same angle, so streak and motion always agree
 const rg=new Geo();rg.strut([0,8,0],[0,-8,0],.16,hex('#d7ecfa'),3);
 const sg=new Geo();sg.sphere(0,0,0,1,.72,1,hex('#ffffff'),6,4);
 const pg=new Geo();pg.ring(0,0,0,.55,1,hex('#eaf6ff'),14);
 rainMesh=rg.build(R.gl);snowMesh=sg.build(R.gl);splashMesh=pg.build(R.gl);
 WORLD_COLLIDERS.sort((a,b)=>a.s-b.s);ARCH_COLLIDERS.sort((a,b)=>a.s-b.s);}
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
// bucket water: instanced droplets (parabolic stream + splash), mode 11
const dropGeo=new Geo();dropGeo.sphere(0,0,0,.5,.85,.5,hex('#bfe6f7'),6,4);
const dropMesh=dropGeo.build(R.gl);
const MAXDROPS=2600;
const dropBuf={inst:(()=>{const b=R.gl.createBuffer();R.gl.bindBuffer(R.gl.ARRAY_BUFFER,b);
 R.gl.bufferData(R.gl.ARRAY_BUFFER,MAXDROPS*16,R.gl.DYNAMIC_DRAW);return b})(),
 inst2:(()=>{const b=R.gl.createBuffer();R.gl.bindBuffer(R.gl.ARRAY_BUFFER,b);
 R.gl.bufferData(R.gl.ARRAY_BUFFER,MAXDROPS*16,R.gl.DYNAMIC_DRAW);return b})(),count:0};
const dropData=new Float32Array(MAXDROPS*4),dropData2=new Float32Array(MAXDROPS*4);
let waterDrops=[]; // {x,y,s,vx,vy,vs,size,alpha,splash,age}
const waterStats={spawned:0,landed:0,killed:0,splashes:0};
const q=new URLSearchParams(location.search),shot=q.get('shot');
const bestStore=(()=>{try{return JSON.parse(localStorage.getItem('glacier-rush-best2')||'{}')}catch(e){return{}}})();

const st={mode:'title',sel:0,mission:MISSIONS[0],best:bestStore,map:0,period:0,weatherSel:0,weather:'clear',envLabel:'DAY • CLEAR',mapName:'GLACIER CANYON',mapTag:'MAP 01  •  GATE RUN',mapSettings:[{period:0,weather:0},{period:0,weather:0}],flown:0,returnDist:0,returnArrow:'',crashT:0,crashKind:'land',seed:1,touch:matchMedia('(pointer:coarse)').matches,
 x:riverX(900),y:175,s:900,heading:0,pitch:0,roll:0,speed:88,throttle:.66,effThrottle:.66,
 fuel:.92,hull:1,gate:0,hits:0,misses:0,centres:0,results:[],chain:0,chainCentre:0,bestChain:0,
 score:0,time:0,vs:0,agl:160,gforce:1,msg:'',msgT:0,msgCol:'#ff9a2a',cam:0,finished:false,
 grade:'—',gradeCol:'#ffd27a',reason:'',windNow:0,rainAngle:0,stall:false,supply:[],ceilingT:0,
 joy:{bx:150,by:540,dx:0,dy:0,on:false},headingRel:0,mouse:{on:false,dx:0,dy:0},
 gear:0,gearTarget:0,grounded:false,braking:false,approach:null,touchdown:'',landings:0};
let shake=0,invuln=0;
const keys={};
// environment = period (day/night) x weather (clear/rain/blizzard)
function currentEnv(){
 const night=st.period===1,w=st.weather;
 const base=night?ENVS.night:ENVS.day;
 const e={...base,gateNext:base.gateNext,gate:base.gate};
 if(w==='rain'){e.fogD=base.fogD*2.5;e.amb=base.amb*.82;
  e.skyA=night?hex('#0a1420'):hex('#4a6076');e.skyB=night?hex('#1c2c3e'):hex('#8fa5b2');
  e.fog=night?hex('#14222f'):hex('#7e95a4');}
 if(w==='blizzard'){e.fogD=base.fogD*4.6;e.amb=night?.34:.52;
  e.skyA=night?hex('#101c2a'):hex('#7d92a6');e.skyB=night?hex('#2a3c4e'):hex('#cfd9de');
  e.fog=night?hex('#1c2c3c'):hex('#c3d0d6');}
 return e;}
function envLabel(){return PERIODS[st.period]+' • '+st.weather.toUpperCase();}
const activeForest=()=>st.map?arch.forest:world.forest;
function resetFires(){world.forest.reset();arch.forest.reset();heli.active=false;st.heliStatus='';waterDrops=[];}
function toMenu(){st.mode='title';clearInput();silenceEngine();} // crash site persists until a fresh start from menu
function clearInput(){for(const k in keys)keys[k]=false;touches.clear();
 st.joy.on=false;st.joy.dx=st.joy.dy=0;st.mouse.on=false;st.mouse.dx=st.mouse.dy=0;}
addEventListener('keydown',e=>{if(e.repeat){if(['KeyP','KeyC','KeyM','KeyR','Escape'].includes(e.code))e.preventDefault();return}
 keys[e.code]=true;initAudio();
 if(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code))e.preventDefault();
 if(st.mode==='title'){
  if(e.code==='Digit1')st.map=0; if(e.code==='Digit2')st.map=1;
  if(e.code==='ArrowLeft'||e.code==='ArrowRight')st.map=1-st.map;
  if(e.code==='KeyT')st.mapSettings[st.map].period=1-st.mapSettings[st.map].period;
  if(e.code==='KeyW')st.mapSettings[st.map].weather=(st.mapSettings[st.map].weather+1)%4;
  if(e.code==='Enter'||e.code==='Space')launch(true);}
 else if(st.mode==='crash'){if(e.code==='KeyR')launch(false,!e.shiftKey);if(e.code==='Escape')toMenu();}
 else if(st.mode==='fly'){if(e.code==='KeyP'||e.code==='Escape')pauseGame();
  if(e.code==='KeyB'&&st.map===1)returnToBay();
  if(e.code==='KeyG'&&st.map===1&&!st.grounded){st.gearTarget=st.gearTarget?0:1;
   say(st.gearTarget?'GEAR DOWN':'GEAR UP','#5fe3d0');beep(520,.15,'sine',.09);}
  if(e.code==='KeyC')st.cam=(st.cam+1)%3;if(e.code==='KeyR')launch(false);}
 else if(st.mode==='pause'){if(e.code==='KeyP'||e.code==='Enter')st.mode='fly';
  if(e.code==='KeyR')launch(false);if(e.code==='Escape')toMenu();}
 else if(st.mode==='end'){if(e.code==='Enter'||e.code==='KeyR')launch(false);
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
 revive:{x:175,y:512,w:280,h:58},restartFull:{x:500,y:512,w:280,h:58},crashMenu:{x:825,y:512,w:280,h:58},
 resume:{x:440,y:392,w:400,h:56},restart:{x:440,y:460,w:400,h:56},quit:{x:440,y:528,w:400,h:56},
 ret:{x:864,y:96,w:232,h:56},gear:{x:864,y:160,w:232,h:48}};
function pointerPos(e,t){const r=hud.getBoundingClientRect();
 return{x:(t.clientX-r.left)/r.width*1280,y:(t.clientY-r.top)/r.height*720};}
function press(x,y,id,isTouch){
 initAudio();
 if(st.mode==='title'){
  for(let i=0;i<2;i++)if(inRect(x,y,MENU.map[i])){st.map=i;return}
  for(let i=0;i<2;i++)if(inRect(x,y,MENU.period[i])){st.mapSettings[st.map].period=i;return}
  for(let i=0;i<4;i++)if(inRect(x,y,MENU.weather[i])){st.mapSettings[st.map].weather=i;return}
  if(inRect(x,y,MENU.start))launch(true);
  return;}
 if(st.mode==='crash'){ // REVIVE keeps the crash site burning/working;
  // RESTART is the separate full reset
  if(inRect(x,y,BTN.revive))launch(false,true);
  else if(inRect(x,y,BTN.restartFull))launch(false,false);
  else if(inRect(x,y,BTN.crashMenu))toMenu();return;}
 if(st.mode==='end'){if(inRect(x,y,BTN.again))launch(false);
  else if(inRect(x,y,BTN.menu))toMenu();return;}
 if(st.mode==='pause'){if(inRect(x,y,BTN.resume))st.mode='fly';
  else if(inRect(x,y,BTN.restart))launch(false);
  else if(inRect(x,y,BTN.quit))toMenu();return;}
 if(st.mode==='fly'){
  if(inRect(x,y,BTN.pause)){pauseGame();return}
  if(inRect(x,y,BTN.cam)){st.cam=(st.cam+1)%3;return}
  if(st.map===1&&inRect(x,y,BTN.ret)){returnToBay();return}
  if(st.map===1&&inRect(x,y,BTN.gear)){if(!st.grounded){st.gearTarget=st.gearTarget?0:1;
   say(st.gearTarget?'GEAR DOWN':'GEAR UP','#5fe3d0');}return}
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

function returnToBay(){if(st.map!==1)return;
 Object.assign(st,{x:1750,y:240,s:-1450,heading:Math.atan2(0-1750,0+1450),pitch:0,roll:0,speed:100});
 say('RETURNING TO THE BAY','#5fe3d0');}
function launch(fromMenu=true,keepFire=false){
 const cfg=st.mapSettings[st.map];
 st.period=cfg.period;st.weatherSel=cfg.weather;
 if(fromMenu){ // random weather is drawn once per menu start; quick
  // retry keeps the actual weather and seed of the current run
  st.weather=cfg.weather===3?['clear','rain','blizzard'][Math.floor(Math.random()*3)]
   :['clear','rain','blizzard'][cfg.weather];
  st.seed=1+Math.floor(Math.random()*1e9);
  // one rain direction per session: a single angle drawn at menu
  // start, uniform within +-15deg of vertical (75..105deg measured
  // from horizontal). Every drop this session shares it; quick
  // retry / revive (launch(false)) keep it, next menu start redraws.
  st.rainAngle=(Math.random()*2-1)*15*Math.PI/180;}
 st.envLabel=envLabel();
 st.mapName=MAPS[st.map].name;st.mapTag=MAPS[st.map].tag;
 st.mission={...MISSIONS[0],env:st.period?'night':'day',need:8,
  wind:st.weather==='blizzard'?11:st.weather==='rain'?6:2.5};
 st.sel=0;clearInput();if(!keepFire){resetFires();st.wreckPos=null;}
 const spawn=st.map===0?{x:riverX(900),y:175,s:900,heading:0}
  :{x:1750,y:240,s:-1450,heading:Math.atan2(-1750,1450)};
 Object.assign(st,{mode:'fly',...spawn,pitch:0,roll:0,
  speed:st.map?100:88,throttle:.66,effThrottle:.66,fuel:.92,hull:1,gate:0,hits:0,misses:0,
  centres:0,results:[],chain:0,chainCentre:0,bestChain:0,score:0,time:0,flown:0,finished:false,
  reason:'',vs:0,gforce:1,stall:false,ceilingT:0,cam:0,supply:SUPPLY.map(()=>false),
  crashT:0,gear:0,gearTarget:0,grounded:false,braking:false,approach:null,touchdown:'',msg:keepFire?'REVIVED — FIRE CREW STILL WORKING THE CRASH SITE':MAPS[st.map].name+' • '+st.envLabel,msgT:2.4,msgCol:'#5fe3d0'});
 st.agl=st.y-(st.map?archSurfaceH(st.x,st.s):surfaceH(st.x,st.s));
 shake=0;invuln=0;initAudio();beep(880,.18,'sine',.12);}
function say(m,col='#ff9a2a'){st.msg=m;st.msgT=1.8;st.msgCol=col}
function finish(ok,reason=''){if(st.mode==='end')return;st.mode='end';st.finished=ok;st.reason=reason;
 const sc=st.score,hitRate=st.hits/GATES.length;
 st.grade=!ok?'DNF':(st.hits>=11&&st.centres>=6&&sc>5200)?'S':sc>3800&&hitRate>=.75?'A':
  sc>2600?'B':sc>1500?'C':'D';
 st.gradeCol=st.grade==='S'?'#ffd27a':st.grade==='A'?'#5fe3d0':'#f4f8fa';
 const key=st.map+'-'+st.period+'-'+st.weather;
 if(ok&&st.map===0&&sc>(st.best[key]||0)){st.best[key]=Math.round(sc);
  try{localStorage.setItem('glacier-rush-best2',JSON.stringify(st.best))}catch(e){}}
 silenceEngine();beep(ok?660:220,.4,'triangle',.14);}
// crash: fire rules by weather/surface. Rain/blizzard douse the fire and
// no rescue is dispatched; water never burns; clear land burns.
function crash(label){
 const overWater=st.map===1?islandH(st.x,st.s)<SEA_Y
  :(Math.abs(st.x-riverX(st.s))<190&&surfaceH(st.x,st.s)<=4.5);
 st.crashKind=overWater?'water':(st.weather==='clear'?'land':'doused');
 st.mode='crash';st.crashT=0;st.finished=false;st.grade='DNF';
 st.reason=label.replace('!','');st.effThrottle=0;
 // clear-weather land crash: wreck fire ignites the forest and spreads
 // tree to tree until crowns char to black trunks. Rain/blizzard: brief
 // flame, doused by precipitation, no ignition, no rescue dispatch.
 // Water: no fire at all.
 const surfY=st.map?archSurfaceH(st.x,st.s):surfaceH(st.x,st.s);
 st.crashY=surfY;st.wreckPos={x:st.x,y:surfY,s:st.s,heading:st.heading,map:st.map};
 if(st.crashKind==='land'){
  st.fireIgnited=activeForest().ignite(st.x,surfY,st.s,st.windNow||0);
  // bucket helicopter only for a clear-weather land fire on map 1
  // (rain/blizzard/water: no dispatch, per spec)
  if(st.map===0)startHeli();}
 else if(st.crashKind==='doused'){
  const f=activeForest();f.wreck={x:st.x,y:surfY,s:st.s};f.fireT=0;f.windX=st.windNow||0;
  st.fireIgnited=0;}
 else st.fireIgnited=0;
 if(st.crashKind!=='land'||st.map!==0){heli.active=false;st.heliStatus='';}
 silenceEngine();beep(70,.7,'square',.18);clearInput();}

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

// ANY contact is immediately fatal: terrain, water, bridge, tree or
// building -- the jet explodes (land) or splashes down (water) on the
// first touch. There is no hull attrition and no bouncing off.
function impact(label){
 st.hull=0;shake=1.6;st.chain=0;st.chainCentre=0;
 say(label,'#ff5a4a');crash(label);return true;}
function hitColliders(){
 if(activeForest().collides(st.x,st.s,st.y))return impact('TREE STRIKE!');
 const list=st.map?ARCH_COLLIDERS:WORLD_COLLIDERS;
 let lo=0,hi=list.length;
 while(lo<hi){const mid=(lo+hi)>>1;if(list[mid].s<st.s-60)lo=mid+1;else hi=mid;}
 for(let i=lo;i<list.length&&list[i].s<st.s+60;i++){const c=list[i];
  const dx=st.x-c.x,ds=st.s-c.s;
  if(c.y!==undefined){if(Math.hypot(dx,ds,st.y-c.y)<c.r)return impact(c.label);}
  else if(Math.abs(dx)<c.r&&Math.abs(ds)<c.r&&st.y<c.top)return impact(c.label);}
 return false;}

// ---- landing system (map 2 airport runway; map 1 has no runway) ----
// Gentle, aligned, gear-down touchdown on the strip = safe rollout.
// Anything else touching the ground anywhere still explodes on contact.
const GEAR_Y=RUNWAY.deckY+5; // jet origin height resting on its wheels
const angDiff=a=>Math.atan2(Math.sin(a),Math.cos(a));
function approachInfo(){
 if(st.map!==1||st.grounded)return null;
 const{u,v}=runwayLocal(st.x,st.s);
 // pick the runway direction the jet is roughly heading along
 const dPlus=Math.abs(angDiff(st.heading-RUNWAY.heading));
 const dir=dPlus<=Math.PI/2?1:-1;
 const align=Math.abs(angDiff(st.heading-(dir>0?RUNWAY.heading:RUNWAY.heading+Math.PI)));
 const along=dir*u;                    // >-480 once past the threshold
 const distToThr=-RUNWAY.halfLen-along; // metres before the threshold
 const centreDist=Math.hypot(u,v);
 if(centreDist>3600||st.y>460||align>1.05)return null;
 // 4-degree glide to a touchdown point 180 m past the threshold
 const glideY=GEAR_Y+Math.max(0,distToThr+180)*.07;
 return{dir,u,v,align,distToThr,glideDev:st.y-glideY,
  onFinal:align<.35&&Math.abs(v)<260&&distToThr>-RUNWAY.halfLen*2};
}
function tryTouchdown(prev){
 // returns true if the contact was handled (landed or crashed)
 const{u,v}=runwayLocal(st.x,st.s);
 if(Math.abs(u)>RUNWAY.halfLen||Math.abs(v)>RUNWAY.halfWid)return false;
 const dir=Math.abs(angDiff(st.heading-RUNWAY.heading))<=Math.PI/2?1:-1;
 const align=Math.abs(angDiff(st.heading-(dir>0?RUNWAY.heading:RUNWAY.heading+Math.PI)));
 const sink=-st.vs;
 if(st.gear<.95)return impact('GEAR-UP LANDING!');
 if(align>.24)return impact('NOT ALIGNED WITH RUNWAY!');
 if(Math.abs(st.roll)>.30)return impact('WING DOWN ON TOUCHDOWN!');
 if(st.pitch<-.10)return impact('NOSE-FIRST IMPACT!');
 if(sink>12)return impact('HARD IMPACT — SINK '+sink.toFixed(0)+' M/S!');
 if(st.speed>118)return impact('TOO FAST — '+Math.round(st.speed)+' M/S!');
 // safe touchdown: flare absorbed, wheels on, rollout begins
 st.grounded=true;st.y=GEAR_Y;st.vs=0;st.roll=0;
 st.pitch=Math.min(st.pitch,.06);st.landings++;
 st.touchdown=sink<3.5&&Math.abs(v)<10?'BUTTER-SMOOTH TOUCHDOWN'
  :sink<7?'SMOOTH TOUCHDOWN':'FIRM TOUCHDOWN';
 if(sink>=9){st.hull=Math.max(.25,st.hull-.3);st.touchdown='HARD LANDING — GEAR STRAINED';}
 shake=Math.max(shake,.25+sink*.05);
 say(st.touchdown,'#5fe3d0');
 beep(392,.3,'triangle',.13);setTimeout(()=>beep(587,.35,'triangle',.11),140);
 return true;
}
function groundStep(dt,rollIn,pitchIn){
 // rollout / taxi / takeoff roll on the airport plateau
 st.braking=!!keys.Space||pitchIn<-.5;
 for(const t of touches.values())if(inRect(t.x,t.y,BTN.thrDn))st.braking=true;
 st.effThrottle=st.fuel>0?st.throttle:0;
 const thrust=st.effThrottle*30;
 const drag=st.speed*.055+(st.speed>1?1.2:0);
 const brake=st.braking?15:0;
 st.speed=Math.max(0,st.speed+(thrust-drag-brake)*dt);
 if(st.speed<.4&&st.throttle<.08)st.speed=0;
 // nosewheel steering, stronger with speed, dead when stopped
 st.heading+=clamp(rollIn,-1,1)*dt*.38*clamp(st.speed/45,0,1);
 st.heading=Math.atan2(Math.sin(st.heading),Math.cos(st.heading));
 st.s+=Math.cos(st.heading)*st.speed*dt;
 st.x+=Math.sin(st.heading)*st.speed*dt;
 st.flown+=st.speed*dt;st.y=GEAR_Y;st.vs=0;st.agl=5;st.gforce=1;
 st.roll=lerp(st.roll,0,1-Math.exp(-dt*6));
 const{u,v}=runwayLocal(st.x,st.s);
 const onStrip=Math.abs(u)<=RUNWAY.halfLen&&Math.abs(v)<=RUNWAY.halfWid;
 const onPlateau=Math.abs(u)<=545&&Math.abs(v)<=135;
 // rotate: pull up at flying speed while still on the strip
 if(onStrip&&st.speed>=66&&pitchIn>.3){
  st.grounded=false;st.pitch=.14;st.y=GEAR_Y+2;
  say('AIRBORNE — G = GEAR UP','#5fe3d0');beep(740,.25,'sine',.12);return;}
 if(!onPlateau){ // ran off the plateau edge
  if(st.speed>14){impact('RAN OFF THE AIRFIELD!');return;}
  st.speed=0; // slow taxi: stopped at the edge, turn back
  const back=runwayPoint(clamp(u,-540,540),clamp(v,-130,130));
  st.x=back.x;st.s=back.s;say('EDGE OF AIRFIELD — TURN BACK','#ff9a2a');return;}
 if(onStrip&&st.speed>=66&&pitchIn<=.3){
  const remain=RUNWAY.halfLen-Math.abs(u);
  if(remain<260)say('ROTATE — PULL UP!','#ffd27a');}
 else if(st.speed===0&&st.msgT<=0)
  say('STOPPED — THROTTLE UP, PULL UP AT 66 M/S TO TAKE OFF','#5fe3d0');
 st.pitch=lerp(st.pitch,st.speed>55?.045:.015,1-Math.exp(-dt*4));
}

function step(dt){
 if(st.mode==='crash'){st.crashT+=dt;shake=Math.max(0,shake-dt*2);
  activeForest().update(dt);updateHeli(dt);
  if(st.crashKind==='doused'&&st.crashT>3)activeForest().wreck=null;
  const fs=activeForest().stats();
  st.fireBurning=fs.burning;st.fireCharred=fs.charred;
  return;} // stay on the wreck: watch the fire spread, retry any time
 if(st.mode==='title'){activeForest().update(dt);updateHeli(dt);return;}
 if(st.mode!=='fly')return;
 activeForest().update(dt);updateHeli(dt); // crash-site fire/heli persist after revive
 {const fs=activeForest().stats();st.fireBurning=fs.burning;st.fireCharred=fs.charred;}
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
 // landing gear transit (~1.4 s) and approach guidance
 st.gear=clamp(st.gear+Math.sign(st.gearTarget-st.gear)*dt/1.4,0,1);
 st.approach=approachInfo();
 if(st.grounded){groundStep(dt,rollIn,pitchIn);
  if(eng&&AC){eng.frequency.value=55+st.effThrottle*95+st.speed*.25;
   eng.gainNode.gain.setTargetAtTime(muted?0:.012+st.effThrottle*.038,AC.currentTime,.06);}
  return;}
 // fuel: lever vs effective thrust. Empty tank = no thrust, no flame.
 if(st.map===0)st.fuel=Math.max(0,st.fuel-dt*(.0022+st.throttle*.0045));
 else st.fuel=Math.max(.55,st.fuel-dt*.0006); // free flight never strands you
 st.effThrottle=st.fuel>0?st.throttle:0;
 const targetRoll=clamp(rollIn,-1,1)*1.05;
 st.roll=lerp(st.roll,targetRoll,1-Math.exp(-dt*4.2));
 const ceil=st.map===0?760:1500;
 let pitchTarget=clamp(pitchIn,-1,1)*.5;
 // hands-off glide trim on final with gear down: gentle descent the
 // player flares out of with W, instead of pitch springing to level
 if(pitchIn===0&&st.approach&&st.approach.onFinal&&st.gear>.5)pitchTarget=-.045;
 if(st.y>ceil-60)pitchTarget=Math.min(pitchTarget,Math.max(-.1,(ceil-st.y)/300));
 st.pitch=lerp(st.pitch,pitchTarget,1-Math.exp(-dt*3.4));
 st.heading+=Math.sin(st.roll)*dt*0.62*(110/Math.max(60,st.speed));
 if(st.map===0)st.heading=clamp(st.heading,-1.15,1.15); // gate course
 else st.heading=Math.atan2(Math.sin(st.heading),Math.cos(st.heading)); // free 360
 st.stall=st.speed<64&&st.pitch>.12;
 const targetSpeed=st.fuel>0?52+st.effThrottle*118-Math.sin(st.pitch)*36-st.gear*11:44;
 st.speed=lerp(st.speed,targetSpeed,1-Math.exp(-dt*.7));
 // wind: displayed value is the real lateral drift (m/s, signed).
 // Rain wind follows this session's single rain angle (sign and
 // strength), gusting only in magnitude -- it never reverses, so
 // HUD arrow, jet drift and rain slant always agree.
 st.windNow=st.weather==='rain'
  ?Math.tan(st.rainAngle)*22*(.72+.28*Math.sin(st.time*.55+st.s*.0004+st.seed%7))
  :Math.sin(st.time*.55+st.s*.0004+st.seed%7)*st.mission.wind*(st.weather==='blizzard'?.75+.45*Math.sin(st.time*1.7):1);
 const prev={s:st.s,x:st.x,y:st.y};
 const horiz=Math.cos(st.pitch)*st.speed;
 st.s+=Math.cos(st.heading)*horiz*dt;
 st.x+=Math.sin(st.heading)*horiz*dt+st.windNow*dt;
 st.y+=Math.sin(st.pitch)*st.speed*dt-(st.stall?26*dt:0);
 st.y=Math.min(st.y,st.map?1500:780);
 st.flown+=st.speed*dt;
 st.vs=lerp(st.vs,(st.y-prev.y)/Math.max(dt,.001),1-Math.exp(-dt*6));
 st.gforce=1+Math.abs(Math.sin(st.roll))*1.4;
 st.headingRel=st.heading;
 // --- collisions first (segment order): fatal impact beats any gate/finish
 const surf=st.map?archSurfaceH(st.x,st.s):surfaceH(st.x,st.s);
 if(st.map===1&&st.y<=GEAR_Y+.4&&prev.y>GEAR_Y-6){
  // wheel-height contact: safe only as a proper runway touchdown;
  // tryTouchdown handles the strip, anything else falls through to
  // the fatal ground-contact rule below
  if(tryTouchdown(prev))return;
 }
 if(st.y<surf+5){
  const overWater=st.map?islandH(st.x,st.s)<SEA_Y
   :(Math.abs(st.x-riverX(st.s))<190&&surf<=4.5);
  impact(overWater?'WATER IMPACT!':'TERRAIN STRIKE!');return;
 }
 if(hitColliders())return;
 if(st.map===1){
  // return-to-islands guidance over open sea
  st.returnDist=Math.max(0,nearestShore(st.x,st.s));
  const rel=Math.atan2(0-st.x,0-st.s)-st.heading;
  st.returnArrow=Math.abs(Math.atan2(Math.sin(rel),Math.cos(rel)))<.35?'▲ AHEAD'
   :(Math.atan2(Math.sin(rel),Math.cos(rel))>0?'▶ TURN RIGHT':'◀ TURN LEFT');
 }
 for(const b of st.map===0?BRIDGES:[]){
  const xc=riverX(b.s);
  if(Math.abs(st.s-b.s)<20&&Math.abs(st.x-xc)<b.half&&
     st.y>b.deckY-9&&st.y<b.deckY+13){
   impact('BRIDGE DECK!');return;}
  for(const tx of[xc-b.towerOff,xc+b.towerOff])
   if(Math.abs(st.s-b.s)<17&&Math.abs(st.x-tx)<15&&st.y<b.topY){
    impact('BRIDGE TOWER!');return;}
 }
 st.agl=Math.max(0,st.y-(st.map?archSurfaceH(st.x,st.s):surfaceH(st.x,st.s)));
 // mission ceiling (night): sustained breach fails the run
 if(false){
  if(st.y>st.mission.ceiling){st.ceilingT+=dt;
   if(st.ceilingT>3){finish(false,'CEILING BREACH');return}}
  else st.ceilingT=Math.max(0,st.ceilingT-dt);}
 // --- supply rings (mission 2)
 if(false)SUPPLY.forEach((sp,i)=>{
  if(!st.supply[i]&&prev.s<sp.s&&st.s>=sp.s){
   const f=(sp.s-prev.s)/Math.max(.001,st.s-prev.s);
   const ix=lerp(prev.x,st.x,f),iy=lerp(prev.y,st.y,f);
   if(Math.hypot(ix-sp.x,iy-sp.y)<sp.r){st.supply[i]=true;
    st.fuel=clamp(st.fuel+.38,0,1);st.score+=150;say('SUPPLY +FUEL','#5fe3d0');beep(1040,.25,'sine',.13);}}});
 // --- gate crossing, interpolated to the gate plane (frame-rate proof)
 const gt=st.map===0?GATES[st.gate]:null;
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
 if(st.map===0&&st.s>=FINISH_S){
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


// Fire helicopter bucket dispatch; trips by distance (100m=1,700m=3,2400m=7).
function heliTripsForDistance(d){
 let t;
 if(d<=100)t=1;
 else if(d<=700)t=1+(d-100)/300;
 else if(d<=2400)t=3+(d-700)/425;
 else t=7+(d-2400)/425;
 return clamp(Math.round(t),1,12);
}
const heli={active:false,phase:'',t:0,trip:0,trips:0,dist:0,
 x:HELIPAD.x,y:HELIPAD.y+8,s:HELIPAD.s,heading:0,roll:0,pitch:0,
 vx:0,vy:0,vs:0,rotor:0,bucketFull:false,cable:18,dropLeft:0,
 dropTotal:0,dropAcc:0,scoopS:0,status:'',clock:0,swingX:0,swingZ:0,
 bucket:{x:HELIPAD.x,y:HELIPAD.y,s:HELIPAD.s},dropTarget:null,dropRadius:70,
 dropBudget:0,killCredit:0,spawned:0,releaseT:0,dropHeading:0,wreckFrom:1,wreckTo:0};
function startHeli(){
 const d=Math.hypot(st.x-HELIPAD.x,st.s-HELIPAD.s);
 Object.assign(heli,{active:true,phase:'wait',t:0,trip:1,
  trips:heliTripsForDistance(d),dist:d,x:HELIPAD.x,y:HELIPAD.y+8,
  s:HELIPAD.s,heading:Math.atan2(st.x-HELIPAD.x,st.s-HELIPAD.s),
  vx:0,vy:0,vs:0,bucketFull:false,cable:18});
 st.heliTrips=heli.trips;st.heliDist=Math.round(d);
 heli.status='FIRE HELICOPTER DISPATCHED — '+Math.round(d)+' M • '+heli.trips+
  (heli.trips===1?' TRIP':' TRIPS')+' PLANNED';
 st.heliStatus=heli.status;
}
function heliMove(tx,ty,ts,speed,dt){
 const dx=tx-heli.x,dy=ty-heli.y,ds=ts-heli.s;
 const dist=Math.hypot(dx,dy,ds);
 const want=Math.min(speed,14+dist*.55);
 const k=dist>1?want/dist:0;
 const a=1-Math.exp(-dt*1.5);
 heli.vx=lerp(heli.vx,dx*k,a);heli.vy=lerp(heli.vy,dy*k,a);
 heli.vs=lerp(heli.vs,ds*k,a);
 heli.x+=heli.vx*dt;heli.y+=heli.vy*dt;heli.s+=heli.vs*dt;
 if(Math.hypot(dx,ds)>18){
  const target=Math.atan2(dx,ds);
  let err=target-heli.heading;
  err=Math.atan2(Math.sin(err),Math.cos(err));
  heli.heading+=clamp(err,-dt*.85,dt*.85);
  heli.roll=lerp(heli.roll,clamp(err*1.15,-.42,.42),1-Math.exp(-dt*3));
 }else heli.roll=lerp(heli.roll,0,1-Math.exp(-dt*3));
 const spd=Math.hypot(heli.vx,heli.vs);
 heli.pitch=lerp(heli.pitch,clamp(spd/260,0,.3),1-Math.exp(-dt*2.5));
 return dist;
}
function heliBucketPos(){
 heli.swingX=Math.sin(heli.clock*1.35)*.07+heli.roll*.35;
 heli.swingZ=Math.sin(heli.clock*1.1+1)*.05-heli.pitch*.4;
 heli.bucket={x:heli.x+Math.sin(heli.swingX)*heli.cable,
  y:heli.y-3.4-Math.cos(heli.swingX)*heli.cable,
  s:heli.s-Math.sin(heli.swingZ)*heli.cable};
 return heli.bucket;
}
const gauss=()=>(Math.random()+Math.random()+Math.random()-1.5)*.82;
function spawnDrop(x,y,s,vx,vy,vs,size,splash=false){
 if(waterDrops.length>=MAXDROPS)return;
 waterDrops.push({x,y,s,vx,vy,vs,size,alpha:splash?.7:.62,splash,age:0});
 waterStats.spawned++;
}
// Real bucket water: droplets leave the bucket with the helicopter's
// velocity plus spread, arc under gravity, splash where they land, and
// only trees inside each landed footprint go out. Kill credit is the
// trip's proportional share spread over the whole release, so the fire
// shrinks evenly through the drop instead of collapsing at the end.
function updateWater(dt){
 if(!waterDrops.length)return;
 const f=world.forest;
 for(let i=waterDrops.length-1;i>=0;i--){
  const d=waterDrops[i];d.age+=dt;
  d.vy-=42*dt;                       // gravity: the parabola
  const drag=Math.exp(-dt*.12);d.vx*=drag;d.vs*=drag;
  d.x+=d.vx*dt;d.y+=d.vy*dt;d.s+=d.vs*dt;
  const gy=surfaceH(d.x,d.s);
  const landY=Math.max(gy,4.4)+9;    // canopy / ground / river surface
  if(d.y<=landY&&d.vy<0){
   waterDrops.splice(i,1);waterStats.landed++;
   if(d.splash)continue;
   // splash crown: droplets thrown up and out of the impact point
   for(let k=0;k<3;k++){const a=Math.random()*6.283,sp=3+Math.random()*7;
    spawnDrop(d.x,landY+1,d.s,Math.cos(a)*sp,7+Math.random()*9,Math.sin(a)*sp,
     .45+Math.random()*.5,true);waterStats.splashes++;}
   // area extinguishing: this footprint only, budget-paced
   let kills=0;
   if(heli.dropBudget>0){
    heli.killCredit+=heli.dropBudget/Math.max(1,(heli.dropParticles||900)*.5);
    const allow=Math.min(6,Math.floor(heli.killCredit));
    if(allow>0){kills=f.soakArea(d.x,d.s,27,allow);
     heli.killCredit-=kills;heli.dropBudget-=kills;waterStats.killed+=kills;}
    else f.soakArea(d.x,d.s,27,0); // wet, but no kill credit yet
   }else f.soakArea(d.x,d.s,27,0);
   // wreck fire: knocked down in the same proportion as the trip,
   // only by water actually landing on/near the wreck
   if(f.wreck&&Math.hypot(d.x-f.wreck.x,d.s-f.wreck.s)<42){
    const step=(heli.wreckFrom-heli.wreckTo)/Math.max(1,(heli.dropParticles||900)*.16);
    f.wreck.intensity=Math.max(heli.wreckTo,f.wreck.intensity-step);
    if(f.wreck.intensity<=.001)f.wreck=null;
   }
  }else if(d.age>6)waterDrops.splice(i,1);
 }
}
function drawWater(){
 if(!waterDrops.length)return;
 let n=0;
 for(const d of waterDrops){
  if(n>=MAXDROPS)break;
  dropData.set([d.x,d.y,-d.s,d.size],n*4);
  dropData2.set([0,1,d.alpha,0],n*4);n++;
 }
 dropBuf.count=n;
 const gl=R.gl;
 gl.bindBuffer(gl.ARRAY_BUFFER,dropBuf.inst);
 gl.bufferSubData(gl.ARRAY_BUFFER,0,dropData.subarray(0,n*4));
 gl.bindBuffer(gl.ARRAY_BUFFER,dropBuf.inst2);
 gl.bufferSubData(gl.ARRAY_BUFFER,0,dropData2.subarray(0,n*4));
 gl.enable(gl.BLEND);gl.depthMask(false);gl.disable(gl.CULL_FACE);
 gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
 R.drawInstanced(dropMesh,dropBuf,11,[1,1,1]);
 gl.disable(gl.BLEND);gl.depthMask(true);gl.enable(gl.CULL_FACE);
}
// Choose this trip's sector + proportional share. Every trip removes
// roughly 1/(trips remaining) of the CURRENT fire (area and wreck
// alike), so the patch shrinks evenly and the final trip finishes it.
function planDrop(f){
 const b=f.burningBounds()||{x:st.x,s:st.s,r:40};
 const burning=f.stats().burning;
 const remaining=Math.max(1,heli.trips-heli.trip+1);
 const final=heli.trip>=heli.trips;
 heli.dropBudget=final?Math.ceil(burning*1.6)+20:Math.ceil(burning/remaining); // exact proportional share
 heli.dropTotal=heli.dropBudget;heli.dropLeft=heli.dropBudget;
 heli.killCredit=0;heli.spawned=0;heli.releaseT=0;
 heli.dropParticles=980;
 // sector centre walks around the fire; final trip centres on what is left
 const ang=heli.trip*2.35+.7;
 const off=final?0:Math.min(b.r*.42,55);
 heli.dropTarget={x:b.x+Math.cos(ang)*off,s:b.s+Math.sin(ang)*off};
 heli.dropRadius=final?clamp(b.r+26,48,150):clamp(b.r*.72,46,105);
 heli.wreckFrom=f.wreck?(f.wreck.intensity===undefined?1:f.wreck.intensity):0;
 heli.wreckTo=final?0:heli.wreckFrom*(remaining-1)/remaining;
}
function updateHeli(dt){
 updateWater(dt);
 if(!heli.active)return;
 heli.t+=dt;heli.clock+=dt;heli.rotor+=dt*(heli.phase==='wait'?7:30);
 heliBucketPos();
 const f=world.forest;
 const fire=f.fireCentre()||{x:st.x,s:st.s};
 const fireY=surfaceH(fire.x,fire.s);
 const cruiseY=clamp(Math.max(fireY+115,175),175,560);
 const setStatus=t=>{heli.status=t;st.heliStatus=t;};
 switch(heli.phase){
  case 'wait': // rotor spin-up on the pad
   if(heli.t>2.4){heli.phase='takeoff';heli.t=0;
    setStatus('HELICOPTER AIRBORNE — TRIP '+heli.trip+'/'+heli.trips+' • TO THE RIVER');}
   break;
  case 'takeoff':
   if(heliMove(HELIPAD.x,HELIPAD.y+85,HELIPAD.s,26,dt)<16){
    heli.phase='toRiver';heli.t=0;
    heli.scoopS=clamp(fire.s,350,10100);}
   break;
  case 'toRiver':{
   heli.cable=lerp(heli.cable,20,dt*2);
   const sx=riverX(heli.scoopS);
   if(heliMove(sx,Math.max(cruiseY,120),heli.scoopS,118,dt)<42){
    heli.phase='descend';heli.t=0;
    setStatus('TRIP '+heli.trip+'/'+heli.trips+' • LOWERING BUCKET TO THE RIVER');}
   break;}
  case 'descend':{
   heli.cable=lerp(heli.cable,31,dt*1.6);
   const sx=riverX(heli.scoopS);
   if(heliMove(sx,44,heli.scoopS,20,dt)<13&&heli.cable>29){
    heli.phase='scoop';heli.t=0;}
   break;}
  case 'scoop': // bucket drags through the river and fills
   heliMove(riverX(heli.scoopS)+Math.sin(heli.t*2.2)*7,43,heli.scoopS+heli.t*9,12,dt);
   heliBucketPos();
   for(let k=0;k<Math.round(dt*260);k++){const a=Math.random()*6.283,sp=2+Math.random()*8;
    spawnDrop(heli.bucket.x+(Math.random()-.5)*7,6,heli.bucket.s+(Math.random()-.5)*7,
     Math.cos(a)*sp,6+Math.random()*10,Math.sin(a)*sp,.5+Math.random()*.6,true);}
   if(heli.t>2.3){heli.bucketFull=true;heli.phase='climb';heli.t=0;
    setStatus('BUCKET FULL — TRIP '+heli.trip+'/'+heli.trips+' • TO THE FIRE');}
   break;
  case 'climb':
   heli.cable=lerp(heli.cable,24,dt*2);
   if(heliMove(heli.x,cruiseY,heli.s,30,dt)<26){heli.phase='toFire';heli.t=0;}
   break;
  case 'toFire':{
   if(!heli.dropTarget)planDrop(f);
   // approach a release point up-track of the sector: the stream arcs
   // forward from the moving bucket and lands across the sector
   const dx=heli.dropTarget.x-heli.x,ds=heli.dropTarget.s-heli.s;
   heli.dropHeading=Math.atan2(dx,ds);
   const rx=heli.dropTarget.x-Math.sin(heli.dropHeading)*86,
         rs=heli.dropTarget.s-Math.cos(heli.dropHeading)*86;
   if(heliMove(rx,fireY+112,rs,118,dt)<40){
    heli.phase='drop';heli.t=0;
    heli.vx=Math.sin(heli.dropHeading)*30;heli.vs=Math.cos(heli.dropHeading)*30;heli.vy=0;
    setStatus('DROPPING WATER — TRIP '+heli.trip+'/'+heli.trips);}
   break;}
  case 'drop':{
   heli.cable=lerp(heli.cable,27,dt*2);
   // steady forward pass over the sector while the bucket empties
   heli.heading=heli.dropHeading;heli.roll=lerp(heli.roll,0,dt*2);
   heli.pitch=lerp(heli.pitch,.16,dt*2);
   heli.vx=Math.sin(heli.dropHeading)*30;heli.vs=Math.cos(heli.dropHeading)*30;
   heli.vy=lerp(heli.vy,(fireY+110-heli.y)*.7,dt*2);
   heli.x+=heli.vx*dt;heli.s+=heli.vs*dt;heli.y+=heli.vy*dt;
   heliBucketPos();
   const RELEASE=2.5;
   if(heli.releaseT<RELEASE){
    heli.releaseT+=dt;
    // flow profile: opens, full stream, tapers as the bucket empties
    const flow=Math.sin(Math.min(1,heli.releaseT/RELEASE)*Math.PI);
    const want=Math.floor(heli.dropParticles*Math.min(1,heli.releaseT/RELEASE));
    while(heli.spawned<want){
     heli.spawned++;
     const spread=4.5+flow*6.5;
     spawnDrop(heli.bucket.x+gauss()*3.6,heli.bucket.y-4.5,heli.bucket.s+gauss()*3.6,
      heli.vx+gauss()*spread,-3-Math.random()*5,heli.vs+gauss()*spread,
      .5+Math.random()*.75);
    }
    heli.bucketFull=heli.releaseT<RELEASE*.92;
   }
   // phase ends once the stream has landed, not on a fixed timer
   const streamAlive=waterDrops.some(d=>!d.splash);
   if(heli.releaseT>=RELEASE&&(!streamAlive||heli.t>7)){
    heli.bucketFull=false;heli.dropTarget=null;
    const left=f.stats().burning,wreckLeft=!!f.wreck;
    if(left<=0&&!wreckLeft){
     heli.phase='return';heli.t=0;
     setStatus('FIRE OUT AFTER '+heli.trip+(heli.trip===1?' TRIP':' TRIPS')+
      ' — HELICOPTER RETURNING');
    }else{
     heli.trip++;
     if(heli.trip>heli.trips)heli.trips=heli.trip; // fire outran the plan
     heli.phase='toRiver';heli.t=0;
     heli.scoopS=clamp(fire.s,350,10100);
     setStatus('TRIP '+heli.trip+'/'+heli.trips+' • BACK TO THE RIVER FOR WATER');
    }
   }
   break;}
  case 'return':
   heli.cable=lerp(heli.cable,17,dt*2);
   if(heliMove(HELIPAD.x,HELIPAD.y+70,HELIPAD.s,88,dt)<34){
    heli.phase='land';heli.t=0;}
   break;
  case 'land':
   if(heliMove(HELIPAD.x,HELIPAD.y+8,HELIPAD.s,16,dt)<9){
    heli.active=false;heli.phase='done';
    setStatus('FIRE OUT — HELICOPTER BACK ON THE PAD');}
   break;
 }
 st.heliTrip=heli.trip;st.heliTrips=heli.trips;
}


// ---- precipitation particle system -------------------------------------
const PRECIP_N=3400,SPLASH_N=1000,PRECIP_HALF=430;
const precip=[],splashes=[];let precipKey='',precipClock=0;
const precipStats={landed:0,splashes:0,patches:0,respawned:0};
const mkDynBuf=n=>({inst:(()=>{const b=R.gl.createBuffer();R.gl.bindBuffer(R.gl.ARRAY_BUFFER,b);
 R.gl.bufferData(R.gl.ARRAY_BUFFER,n*16,R.gl.DYNAMIC_DRAW);return b})(),
 inst2:(()=>{const b=R.gl.createBuffer();R.gl.bindBuffer(R.gl.ARRAY_BUFFER,b);
 R.gl.bufferData(R.gl.ARRAY_BUFFER,n*16,R.gl.DYNAMIC_DRAW);return b})(),count:0});
const precipBuf=mkDynBuf(PRECIP_N),splashBuf=mkDynBuf(SPLASH_N);
const precipData=new Float32Array(PRECIP_N*4),precipData2=new Float32Array(PRECIP_N*4);
const splashData=new Float32Array(SPLASH_N*4),splashData2=new Float32Array(SPLASH_N*4);
const surfAt=(x,s)=>st.map?archSurfaceH(x,s):surfaceH(x,s);
function spawnPrecip(p,cam,topOnly){
 const rain=st.weather==='rain';
 p.x=cam[0]+(Math.random()-.5)*2*PRECIP_HALF;
 p.s=-cam[2]+(Math.random()-.5)*2*PRECIP_HALF;
 const ground=surfAt(p.x,p.s),top=cam[1]+230;
 p.y=topOnly?top-Math.random()*40:ground+Math.random()*Math.max(30,top-ground);
 p.vy=rain?88+Math.random()*42:6.5+Math.random()*7;      // rain ~110 m/s, snow ~10
 p.vx=rain?p.vy*Math.tan(st.rainAngle):0; // session angle, same for all drops
 p.size=rain?.75+Math.random()*.8:.45+Math.random()*.85;  // streak scale / flake radius
 p.phase=Math.random()*6.283;p.flutter=1.4+Math.random()*2.6;
}
function updatePrecip(dt,cam){
 if(st.weather==='clear'||st.mode==='pause')return;
 const key=st.weather+'/'+st.map;
 if(key!==precipKey){precipKey=key;precip.length=0;splashes.length=0;
  for(let i=0;i<PRECIP_N;i++){const p={};spawnPrecip(p,cam,false);precip.push(p);}
  // pre-roll so the first frame already has fall + ground splashes
  for(let k=0;k<40;k++)updatePrecip(.05,cam);return;}
 precipClock+=dt;
 const rain=st.weather==='rain',wind=st.windNow||(rain?6:11);
 for(const p of precip){
  if(rain){p.vx=p.vy*Math.tan(st.rainAngle);p.x+=p.vx*dt;} // one session direction
  else{p.x+=(wind*2.3+Math.sin(precipClock*p.flutter+p.phase)*7)*dt;
       p.s+=(Math.cos(precipClock*p.flutter*.8+p.phase)*5)*dt;} // flutter
  p.y-=p.vy*dt;
  // wrap horizontally around the camera so density follows the jet,
  // but NEVER recycle vertically except at the ground / cloud top
  if(p.x-cam[0]>PRECIP_HALF)p.x-=2*PRECIP_HALF;else if(p.x-cam[0]<-PRECIP_HALF)p.x+=2*PRECIP_HALF;
  if(p.s+cam[2]>PRECIP_HALF)p.s-=2*PRECIP_HALF;else if(p.s+cam[2]<-PRECIP_HALF)p.s+=2*PRECIP_HALF;
  const ground=surfAt(p.x,p.s);
  if(p.y<=ground+.4){ // reached the actual surface
   precipStats.landed++;
   if(splashes.length<SPLASH_N)splashes.push({x:p.x,y:ground+.35,s:p.s,age:0,
     life:rain?.38:2.8+Math.random()*2.2,rain});
   if(rain)precipStats.splashes++;else precipStats.patches++;
   spawnPrecip(p,cam,true);precipStats.respawned++;}
  else if(p.y>cam[1]+280)p.y=cam[1]+230; // camera descended fast: back to cloud base
 }
 for(let i=splashes.length-1;i>=0;i--){splashes[i].age+=dt;
  if(splashes[i].age>splashes[i].life)splashes.splice(i,1);}
}
function drawPrecip(cam,night){
 if(st.weather==='clear'||st.cam===1)return;
 const rain=st.weather==='rain';let n=0;
 for(const p of precip){
  const dx=p.x-cam[0],dz=-p.s-cam[2],d=Math.hypot(dx,dz);
  if(d>PRECIP_HALF*1.25)continue;
  const fade=Math.min(1,Math.max(0,(PRECIP_HALF*1.2-d)/180))*
             Math.min(1,Math.max(0,(d-14)/40)); // no pop at edges / on lens
  if(fade<=0)continue;
  precipData.set([p.x,p.y,-p.s,p.size],n*4);
  // rain: aInst2.x is the session rain angle (shader rotates streaks
  // in-plane, kind=1 marks rain); identical for every drop, so a
  // session never shows two rain directions. Snow keeps its phase.
  precipData2.set([rain?st.rainAngle:p.phase,1,(rain?.5:.92)*fade,rain?1:0],n*4);n++;}
 precipBuf.count=n;
 const gl=R.gl;
 gl.bindBuffer(gl.ARRAY_BUFFER,precipBuf.inst);
 gl.bufferSubData(gl.ARRAY_BUFFER,0,precipData.subarray(0,n*4));
 gl.bindBuffer(gl.ARRAY_BUFFER,precipBuf.inst2);
 gl.bufferSubData(gl.ARRAY_BUFFER,0,precipData2.subarray(0,n*4));
 gl.enable(gl.BLEND);gl.depthMask(false);gl.disable(gl.CULL_FACE);
 gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
 R.drawInstanced(rain?rainMesh:snowMesh,precipBuf,12,
  night?[.55,.65,.8]:rain?[.8,.9,1]:[1,1,1]);
 // ground contact: rain splash rings expand+fade fast; snow patches
 // linger and melt slowly (accumulation feel)
 let m=0;
 for(const q of splashes){
  const k=q.age/q.life;
  const sc=q.rain?1.2+k*5.5:2.2+k*2.6;
  splashData.set([q.x,q.y,-q.s,sc],m*4);
  splashData2.set([0,1,(q.rain?.75*(1-k):.85*(1-k*k)),0],m*4);m++;}
 splashBuf.count=m;
 gl.bindBuffer(gl.ARRAY_BUFFER,splashBuf.inst);
 gl.bufferSubData(gl.ARRAY_BUFFER,0,splashData.subarray(0,m*4));
 gl.bindBuffer(gl.ARRAY_BUFFER,splashBuf.inst2);
 gl.bufferSubData(gl.ARRAY_BUFFER,0,splashData2.subarray(0,m*4));
 R.drawInstanced(splashMesh,splashBuf,12,night?[.5,.6,.75]:[1,1,1]);
 gl.disable(gl.BLEND);gl.depthMask(true);gl.enable(gl.CULL_FACE);
}
let lastRenderT=null;

function render(t){
 // title preview follows the selected map/time/weather
 if(st.mode==='title'){const cfg=st.mapSettings[st.map];
  st.period=cfg.period;
  st.weather=['clear','rain','blizzard','clear'][cfg.weather];
  st.envLabel=envLabel();}
 const env=currentEnv(),night=st.period===1;
 const fwd=[Math.sin(st.heading),Math.sin(st.pitch)*.55,-Math.cos(st.heading)];
 let cam,look,up=[Math.sin(st.roll)*.07,1,0];
 const jetPos=[st.x,st.y,-st.s];
 if(st.mode==='title'){
  const a=t*.07;up=[0,1,0];
  if(st.map===0){cam=[riverX(1250)+Math.sin(a)*330,225,-1250+Math.cos(a)*330];
   look=[riverX(1500),130,-1500];
   st.x=riverX(1400);st.y=175;st.s=1400;st.heading=.1;st.roll=.16;st.pitch=.03;}
  else{cam=[900+Math.sin(a)*1500,620,1250+Math.cos(a)*500];
   look=[-100,60,0];
   st.x=700;st.y=300;st.s=-700;st.heading=-.7;st.roll=.18;st.pitch=.02;}
 }else if(st.mode==='crash'){
  // pull back and slowly orbit the wreck so the spreading fire is visible
  const a=st.heading+2.6+st.crashT*.045,rad=255+Math.min(st.crashT*4,125);
  const wy=st.crashY!==undefined?st.crashY:st.y;
  cam=[st.x+Math.sin(a)*rad,wy+92+Math.min(st.crashT*2,44),-st.s-Math.cos(a)*rad];
  look=[st.x,wy+30,-st.s];up=[0,1,0];
 }else if(st.cam===1){
  cam=[jetPos[0]+fwd[0]*14,jetPos[1]+4.5,jetPos[2]+fwd[2]*14];
  look=[jetPos[0]+fwd[0]*300,jetPos[1]+fwd[1]*300,jetPos[2]+fwd[2]*300];
 }else if(st.cam===2){
  cam=[jetPos[0]+Math.cos(st.heading)*95,jetPos[1]+16,jetPos[2]+Math.sin(st.heading)*95];
  look=jetPos;
 }else{
  cam=[jetPos[0]-fwd[0]*44,jetPos[1]+13.5,jetPos[2]-fwd[2]*44];
  look=[jetPos[0]+fwd[0]*190,jetPos[1]+fwd[1]*190-6,jetPos[2]+fwd[2]*190];
 }
 if(shake>0){cam=[cam[0]+(Math.random()-.5)*shake*3,cam[1]+(Math.random()-.5)*shake*3,cam[2]];}
 R.frame({cam,look,up,fov:1.12,sun:env.sun,fog:env.fog,fogD:env.fogD,amb:env.amb,
  time:t,skyA:env.skyA,skyB:env.skyB});
 const I=M.ident();
 const wt=night?[.34,.42,.58]:st.weather==='clear'?[1,1,1]:[.72,.78,.84];
 const cloudTint=night?[.25,.3,.4]:st.weather==='clear'?[.96,.98,1]:[.55,.6,.66];
 if(st.map===0){
  R.draw(world.far,I,null,4,wt);
  R.draw(world.terrain,I,null,4,wt);
  R.draw(world.water,I,null,1,wt);
  for(const chunk of world.detail)if(Math.abs(chunk.s-st.s)<3400)R.draw(chunk.mesh,I,null,0,wt);
  world.forest.draw(R,cam[0],-cam[2],wt,st.touch?.5:1,Math.atan2(look[0]-cam[0],-(look[2]-cam[2])));
  R.draw(world.props,I,null,0,wt);
  R.draw(world.clouds,I,null,5,cloudTint);
  for(const b of world.bridges){R.draw(b.mesh,I,null,0,wt);R.draw(b.lamps,I,null,2,[1.7,1.45,1.05]);}
  GATES.forEach((g,i)=>{if(i<st.gate||i>st.gate+3)return;
   const pulse=i===st.gate?1+Math.sin(t*4)*.035:1;
   const fade=i===st.gate?1:i===st.gate+1?.75:.45;
   const tint=(i===st.gate?env.gateNext:env.gate).map(v=>v*fade);
   R.draw(world.gates[i],M.mul(M.trans(g.x,g.y,-g.s),M.scale(pulse,pulse,pulse)),null,2,tint);});
  const fp=(night?2.1:1.3)*(1+Math.sin(t*3.2)*.1);
  R.draw(world.finishLamps,I,null,2,[fp,fp*.72,fp*.38]);
 }else{
  R.draw(arch.terrain,I,null,4,wt);
  R.draw(arch.sea,I,null,1,wt);
  R.draw(arch.rocks,I,null,0,wt);
  arch.forest.draw(R,cam[0],-cam[2],wt,st.touch?.5:1,Math.atan2(look[0]-cam[0],-(look[2]-cam[2])));
  R.draw(arch.props,I,null,0,wt);
  R.draw(arch.lamps,I,null,2,night?[1.9,1.55,1.05]:[1.25,1.1,.85]);
  R.draw(arch.clouds,I,null,5,cloudTint);
 }
 {const gy=(st.map?archSurfaceH(st.x,st.s):surfaceH(st.x,st.s))+1.6,alt=st.y-gy;
  const sc=clamp(26-alt*.05,9,26),fade=clamp(1-alt/420,.15,1);
  R.draw(shadowMesh,M.mul(M.trans(st.x+14,gy,-st.s+8),M.scale(sc,1,sc)),null,2,
   [.55*fade,.6*fade,.62*fade]);}
 if(st.cam!==1||st.mode!=='fly'){
  const wreck=st.mode==='crash';
  const jp=wreck?[st.x,(st.crashY!==undefined?st.crashY:st.y)+3.2,-st.s]:jetPos;
  const jm=M.mul(M.trans(jp[0],jp[1],jp[2]),
    M.mul(M.rotY(-st.heading),M.mul(M.rotX(wreck?-.14:st.pitch),
     M.rotZ(wreck?.72:-st.roll))));
  R.draw(jet.body,jm,null,6,wreck?[.16,.14,.13]:night?[.55,.6,.72]:[1,1,1]);
  R.draw(jet.glow,jm,null,2);
  if(!wreck&&st.gear>.02&&st.map===1)
   R.draw(jet.gear,M.mul(jm,M.trans(0,(1-st.gear)*3.6,0)),null,6,
    night?[.6,.65,.75]:[1,1,1]);
  if(st.effThrottle>0.25&&st.mode!=='title'&&st.mode!=='crash'){
   const fl=(0.1+st.effThrottle*0.5)*(1+Math.sin(t*43)*0.045+Math.sin(t*71)*0.03);
   const fw=0.55+st.effThrottle*0.3;
   R.draw(jet.flame,M.mul(jm,M.mul(M.trans(0,-0.35,15.5),M.scale(fw,fw,fl))),null,2);
  }
 }
 if(st.wreckPos&&st.mode!=='crash'&&st.wreckPos.map===st.map){
  const w=st.wreckPos;
  const wm=M.mul(M.trans(w.x,w.y+3.2,-w.s),
   M.mul(M.rotY(-w.heading),M.mul(M.rotX(-.14),M.rotZ(.72))));
  R.draw(jet.body,wm,null,6,[.16,.14,.13]);R.draw(jet.glow,wm,null,2);}
 activeForest().drawFire(R,t);
 if(!(heli.active&&st.map===0))drawWater();
 if(heli.active&&st.map===0){
  const swingX=heli.swingX,swingZ=heli.swingZ;
  const hm=M.mul(M.trans(heli.x,heli.y,-heli.s),
   M.mul(M.rotY(-heli.heading),M.mul(M.rotX(heli.pitch),M.rotZ(heli.roll))));
  R.draw(world.heli.body,M.mul(hm,M.scale(1.45,1.45,1.45)),null,6,night?[.6,.62,.7]:[1,1,1]);
  R.draw(world.heli.rotor,
   M.mul(hm,M.mul(M.trans(0,7.1,-1.4),M.mul(M.rotY(heli.rotor),M.scale(1.45,1,1.45)))),null,0,[.32,.34,.36]);
  // bucket on its cable, swinging under the belly
  const bx=heli.bucket.x,by=heli.bucket.y,bs=heli.bucket.s;
  R.draw(world.heli.cable,
   M.mul(M.trans(heli.x,heli.y-3.4,-heli.s),
    M.mul(M.rotZ(swingX),M.mul(M.rotX(swingZ),M.scale(1,heli.cable,1)))),
   null,0,[.25,.26,.28]);
  const tilt=heli.phase==='drop'?Math.min(1,heli.releaseT*2.2)*.85:0;
  R.draw(world.heli.bucket,
   M.mul(M.trans(bx,by,-bs),M.mul(M.rotZ(swingX+tilt*.35),M.rotX(swingZ+tilt))),
   null,0,heli.bucketFull?[.75,.85,1]:[1,1,1]);
  drawWater();
 }
 // precipitation particles fall to the real surface (see updatePrecip)
 {const dt=lastRenderT===null?.016:Math.min(.05,Math.max(0,t-lastRenderT));
  lastRenderT=t;
  if(st.mode!=='pause')updatePrecip(dt,cam);
  drawPrecip(cam,night);}
 drawHUD(hc,st);
}

// deterministic screenshot poses, consistent with the real rules
if(shot&&['cover','islands','airport','landing','approach','nightrain','title','blizzard','station','forest','fire','heli'].includes(shot)){
 const poses={
  cover:{mode:'fly',map:0,period:0,weather:'clear',s:1010,x:riverX(1010)+5,y:186,heading:.05,roll:.24,pitch:.04,
   speed:104,throttle:.7,effThrottle:.7,fuel:.9,hull:1,gate:0,hits:0,misses:0,centres:0,
   results:[],chain:0,bestChain:0,score:0,time:1.4,vs:3.4,agl:176,msg:'',msgT:0},
  islands:{mode:'fly',map:1,period:0,weather:'clear',x:1650,y:540,s:-2150,heading:-.55,roll:.24,pitch:-.04,
   speed:112,throttle:.72,effThrottle:.72,fuel:.9,hull:1,flown:4200,time:38,vs:2,agl:520,msg:'',msgT:0},
  airport:{mode:'fly',map:1,period:0,weather:'clear',x:517,y:185,s:-1423,heading:.95,roll:.12,pitch:-.03,
   speed:104,throttle:.68,effThrottle:.68,fuel:.9,hull:1,flown:2600,time:24,vs:0,agl:150,msg:'',msgT:0},
  nightrain:{mode:'fly',map:1,period:1,weather:'rain',rainAngle:clamp(q.has('rain')?parseFloat(q.get('rain')):-12,-15,15)*Math.PI/180,x:420,y:210,s:-1180,heading:-.35,roll:-.2,pitch:.03,
   speed:104,throttle:.7,effThrottle:.7,fuel:.88,hull:1,flown:6800,time:64,vs:1,agl:190,msg:'',msgT:0},
  blizzard:{mode:'fly',map:0,period:1,weather:'blizzard',s:4550,x:riverX(5000)-60,y:196,heading:-.08,roll:-.3,pitch:.05,
   speed:108,throttle:.78,effThrottle:.78,fuel:.7,hull:.94,gate:5,hits:5,misses:0,centres:2,
   results:['hit','centre','hit','hit','centre'],chain:5,bestChain:5,score:2140,time:44,vs:4,agl:188,msg:'',msgT:0},
  station:{mode:'fly',map:0,period:0,weather:'clear',s:1075,x:riverX(1075)+35,y:108,heading:.42,roll:.16,pitch:.02,
   speed:96,throttle:.66,effThrottle:.66,fuel:.9,hull:1,gate:0,hits:0,misses:0,centres:0,
   results:[],chain:0,bestChain:0,score:0,time:2.0,vs:1,agl:98,msg:'',msgT:0},
  title:{mode:'title',map:1,mapSettings:[{period:0,weather:0},{period:1,weather:3}]},
  landing:{mode:'fly',map:1,period:0,weather:'clear',x:1152,y:36.5,s:-970,heading:.95,roll:0,pitch:.03,
   speed:44,throttle:.08,effThrottle:.08,fuel:.9,hull:1,flown:5200,time:52,vs:0,agl:5,
   gear:1,gearTarget:1,grounded:true,touchdown:'SMOOTH TOUCHDOWN',landings:1,
   msg:'SMOOTH TOUCHDOWN',msgT:2,msgCol:'#5fe3d0'},
  approach:{mode:'fly',map:1,period:0,weather:'clear',x:354,y:96,s:-1539,heading:.95,roll:.04,pitch:-.05,
   speed:82,throttle:.3,effThrottle:.3,fuel:.9,hull:1,flown:4600,time:46,vs:-5.5,agl:64,
   gear:1,gearTarget:1,msg:'',msgT:0},
  forest:{mode:'fly',map:0,period:0,weather:'clear',s:2350,x:riverX(2350)-40,y:150,heading:.18,roll:.2,pitch:.02,
   speed:102,throttle:.68,effThrottle:.68,fuel:.9,hull:1,gate:1,hits:1,misses:0,centres:0,
   results:['hit'],chain:1,bestChain:1,score:160,time:12,vs:1,agl:140,msg:'',msgT:0},
  fire:{mode:'crash',map:0,period:0,weather:'clear',s:3600,x:riverX(3600)+330,y:120,heading:.3,roll:0,pitch:0,
   speed:0,throttle:0,effThrottle:0,fuel:.6,hull:0,gate:2,hits:2,misses:0,centres:0,
   results:['hit','hit'],chain:0,bestChain:2,score:320,time:31,vs:0,agl:0,
   reason:'TERRAIN STRIKE',crashKind:'land',crashT:11,msg:'',msgT:0},
 };
 Object.assign(st,poses[shot]);
 st.mapName=MAPS[st.map].name;st.mapTag=MAPS[st.map].tag;st.envLabel=envLabel();
 st.mission={...MISSIONS[0],need:8,wind:st.weather==='blizzard'?11:st.weather==='rain'?6:2.5};
 st.headingRel=st.heading||0;st.windNow=st.mission.wind*.6;st.returnDist=0;st.approach=approachInfo();
 if(shot==='heli'){Object.assign(st,{mode:'crash',map:0,period:0,weather:'clear',
   s:3600,x:riverX(3600)+330,y:120,heading:.3,roll:0,pitch:0,speed:0,
   throttle:0,effThrottle:0,fuel:.6,hull:0,gate:2,hits:2,misses:0,centres:0,
   results:['hit','hit'],chain:0,bestChain:2,score:320,time:58,vs:0,agl:0,
   reason:'TERRAIN STRIKE',crashKind:'land',crashT:26,msg:'',msgT:0});}
 if(shot==='fire'||shot==='heli'){ // ignite the slope and pre-run the spread
  st.mapName=MAPS[0].name;st.mapTag=MAPS[0].tag;st.envLabel=envLabel();
  const f=world.forest,sy=surfaceH(st.x,st.s);st.crashY=sy;st.y=sy+3;st.wreckPos={x:st.x,y:sy,s:st.s,heading:st.heading,map:0};
  st.fireIgnited=f.ignite(st.x,sy,st.s,2.5);
  for(let i=0;i<52;i++)f.update(.25);
  const fs=f.stats();st.fireBurning=fs.burning;st.fireCharred=fs.charred;
  if(shot==='heli'){startHeli();
   const c=f.fireCentre()||{x:st.x,s:st.s};
   planDrop(f);
   Object.assign(heli,{phase:'drop',t:0,trip:1,bucketFull:true,cable:27,
    dropHeading:.85,heading:.85,
    x:heli.dropTarget.x-Math.sin(.85)*86,y:surfaceH(c.x,c.s)+112,
    s:heli.dropTarget.s-Math.cos(.85)*86});
   heliBucketPos();
   for(let i=0;i<62;i++)updateHeli(1/60); // stream mid-arc, splash landing
   st.heliStatus='DROPPING WATER — TRIP 1/'+heli.trips;}}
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
window.__game={st,step,launch,GATES,BRIDGES,FINISH_S,keys,riverX,islandH,archSurfaceH,returnToBay,WORLD_COLLIDERS,ARCH_COLLIDERS,FIRE_STATION,world,arch,forestStats:()=>activeForest().stats(),heli,heliTripsForDistance,updateHeli,waterStats,precipStats,precipCount:()=>precip.length,waterDrops:()=>waterDrops,planDrop,RUNWAY,runwayLocal,runwayPoint,approachInfo,revive:()=>launch(false,true),fullRestart:()=>launch(false,false)};
