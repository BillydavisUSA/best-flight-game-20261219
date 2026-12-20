// 2D HUD overlay in the reference style: tapes, compass, minimap, attitude.
import{clamp}from'./gl.js';
import{riverX,GATES}from'./world.js';
const F=(w,s)=>`${w} ${s}px Inter,system-ui,sans-serif`;
function rr(c,x,y,w,h,r){c.beginPath();c.moveTo(x+r,y);c.arcTo(x+w,y,x+w,y+h,r);
 c.arcTo(x+w,y+h,x,y+h,r);c.arcTo(x,y+h,x,y,r);c.arcTo(x,y,x+w,y,r);c.closePath()}
function panel(c,x,y,w,h){rr(c,x,y,w,h,10);c.fillStyle='rgba(8,20,32,.62)';c.fill();
 c.strokeStyle='rgba(140,200,220,.35)';c.lineWidth=1;c.stroke()}
export function drawHUD(c,st,W=1280,H=720){
 c.clearRect(0,0,W,H);
 const teal='#5fe3d0',orange='#ff9a2a',white='#f4f8fa',dim='rgba(220,238,245,.75)';
 // vignette
 const vg=c.createRadialGradient(W/2,H/2,H*.42,W/2,H/2,H*.95);
 vg.addColorStop(0,'rgba(0,0,0,0)');vg.addColorStop(1,'rgba(4,12,20,.38)');
 c.fillStyle=vg;c.fillRect(0,0,W,H);
 if(st.mode==='title'){drawTitle(c,st,W,H);return}
 // mission title
 c.fillStyle=orange;c.fillRect(34,30,5,52);
 c.font=F(600,15);c.fillStyle=orange;c.textAlign='left';
 c.fillText(st.mission.tag,52,48);
 c.font=F(800,31);c.fillStyle=white;c.fillText(st.mission.name,50,82);
 // flight-data strip
 panel(c,34,96,300,30);c.font=F(700,13);c.fillStyle=teal;c.textAlign='left';
 c.fillText('WIND '+(st.windNow>=0?'→':'←')+Math.abs(st.windNow||0).toFixed(1)+' M/S  •  HITS '+st.hits+'/'+st.mission.need+'  •  CENTRE '+st.centres,46,116);
 // score / time
 c.textAlign='right';c.font=F(700,17);c.fillStyle=teal;
 c.fillText('SCORE  '+String(Math.round(st.score)).padStart(6,'0'),W-36,44);
 c.font=F(800,34);c.fillStyle=white;c.fillText(fmtTime(st.time),W-36,82);
 // compass tape
 const cx=W/2,hdg=((st.heading*180/Math.PI)%360+360)%360;
 c.textAlign='center';
 for(let d=-50;d<=50;d+=10){const v=Math.round((hdg+d)/10)*10,x=cx+(v-hdg)*4.4;
  if(x<cx-230||x>cx+230||Math.abs(x-cx)<58)continue;
  c.strokeStyle=dim;c.beginPath();c.moveTo(x,34);c.lineTo(x,46);c.stroke();
  c.font=F(600,14);c.fillStyle=dim;
  c.fillText(v%360===0?'N':String(((v%360)+360)%360).padStart(3,'0'),x,64);}
 panel(c,cx-46,26,92,44);c.font=F(800,28);c.fillStyle=white;
 c.fillText(String(Math.round(hdg)%360).padStart(3,'0')+'°',cx,58);
 c.fillStyle=orange;c.beginPath();c.moveTo(cx-7,18);c.lineTo(cx+7,18);c.lineTo(cx,27);c.fill();
 c.font=F(600,12);c.fillStyle=dim;c.fillText('HDG',cx,86);
 // next gate banner + reticle
 const gt=GATES[st.gate];
 if(gt){const dist=Math.round(Math.hypot(gt.s-st.s,gt.x-st.x,gt.y-st.y));
  panel(c,cx-92,108,184,34);
  c.fillStyle=orange;rr(c,cx-92,108,92,34,8);c.fill();
  c.font=F(800,16);c.fillStyle='#1a1206';c.fillText('GATE '+String(st.gate+1).padStart(2,'0'),cx-46,130);
  c.fillStyle=white;c.fillText(dist+' M '+(gt.y>st.y+8?'▲':gt.y<st.y-8?'▼':'•'),cx+46,130);}
 // centre reticle (chase cam only; side view gets no false aim point)
 if(st.cam===0){c.strokeStyle='rgba(140,240,225,.9)';c.lineWidth=2;
 c.beginPath();c.arc(cx,H/2-40,17,0,7);c.stroke();
 c.beginPath();c.moveTo(cx-42,H/2-40);c.lineTo(cx-20,H/2-40);
 c.moveTo(cx+20,H/2-40);c.lineTo(cx+42,H/2-40);c.stroke();}
 if(st.cam===1&&st.mode==='fly'){ // cockpit frame + glareshield
  c.fillStyle='rgba(10,16,22,.92)';
  c.beginPath();c.moveTo(0,H);c.lineTo(0,H-120);c.quadraticCurveTo(W/2,H-215,W,H-120);c.lineTo(W,H);c.fill();
  c.strokeStyle='rgba(120,180,200,.5)';c.lineWidth=3;
  c.beginPath();c.moveTo(0,H-120);c.quadraticCurveTo(W/2,H-215,W,H-120);c.stroke();
  c.fillStyle='rgba(10,16,22,.85)';c.fillRect(0,0,90,H);c.fillRect(W-90,0,90,H);
  c.font=F(700,14);c.fillStyle=teal;c.textAlign='center';
  c.fillText('K-17  HUD',cx,H-58);}
 if(st.cam===2&&st.mode==='fly'){c.font=F(700,14);c.fillStyle=dim;c.textAlign='center';
  c.fillText('SIDE VIEW — C FOR CHASE',cx,150);}
 // speed tape (left)
 tape(c,64,H/2-150,st.speed,'AIRSPEED','M/S',10,teal,white,dim,1);
 c.font=F(700,15);c.fillStyle=dim;c.textAlign='left';
 c.fillText('THR  '+Math.round(st.throttle*100)+'%',44,H/2+118);
 // altitude tape (right)
 tape(c,W-64,H/2-150,st.y,'ALTITUDE','M',20,teal,white,dim,-1);
 c.textAlign='right';c.font=F(700,15);c.fillStyle=white;
 c.fillText('VS '+(st.vs>=0?'+':'')+st.vs.toFixed(1),W-44,H/2+92);
 c.fillStyle=teal;c.fillText('AGL '+Math.max(0,Math.round(st.agl))+' M',W-44,H/2+116);
 // aircraft panel
 panel(c,34,H-158,238,124);
 c.textAlign='left';c.font=F(800,17);c.fillStyle=white;c.fillText('K-17  /  VESPER',52,H-128);
 c.textAlign='right';c.fillStyle=orange;c.font=F(700,14);c.fillText('JET',254,H-128);
 bar(c,52,H-108,'THR',st.throttle,teal);bar(c,52,H-78,'FUEL',st.fuel,orange);
 bar(c,52,H-48,'HULL',st.hull,teal);
 // gates progress
 panel(c,cx-190,H-52,380,42);
 c.textAlign='center';c.font=F(700,15);c.fillStyle=white;
 c.fillText(`HITS ${st.hits}/${GATES.length} (NEED ${st.mission.need})  •  CHAIN ${st.chain}`,cx,H-32);
 for(let i=0;i<GATES.length;i++){const x=cx-(GATES.length*26)/2+i*26;
  const r=(st.results||[])[i];
  c.fillStyle=r==='centre'?'#ffd27a':r==='hit'?teal:r==='miss'?'#ff5a4a':i===st.gate?orange:'rgba(220,238,245,.35)';
  rr(c,x,H-24,19,5,2.5);c.fill();}
 // attitude + G
 attitude(c,st.touch?W-372:W-252,H-108,46,st.roll,st.pitch);
 c.font=F(700,15);c.fillStyle=white;c.textAlign='center';
 c.fillText(st.gforce.toFixed(1)+' G',st.touch?W-372:W-252,H-172);
 minimap(c,st.touch?W-228:W-108,H-108,74,st);
 // warnings / messages
 if(st.msg&&st.msgT>0){c.font=F(800,26);c.fillStyle=st.msgCol||orange;
  c.globalAlpha=clamp(st.msgT,0,1);c.fillText(st.msg,cx,168);c.globalAlpha=1;}
 if(st.hull<.35){c.font=F(800,18);c.fillStyle='#ff5a4a';c.fillText('⚠ HULL CRITICAL',cx,196);}
 if(st.stall){c.font=F(800,18);c.fillStyle='#ff5a4a';c.fillText('⚠ STALL — NOSE DOWN',cx,244);}
 if(st.mission.ceiling&&st.y>st.mission.ceiling-30){c.font=F(800,18);c.fillStyle=orange;
  c.fillText('⚠ CEILING '+st.mission.ceiling+' M',cx,268);}
 if(st.fuel<=0){c.font=F(800,18);c.fillStyle='#ff5a4a';c.fillText('⚠ FUEL EMPTY — GLIDING',cx,292);}
 if(st.fuel<.18&&st.fuel>0){c.font=F(800,18);c.fillStyle=orange;c.fillText('⚠ LOW FUEL',cx,220);}
 if(st.mode==='pause'){shade(c,W,H);c.font=F(800,44);c.fillStyle=white;
  c.fillText('PAUSED',cx,300);
  for(const b of[{y:392,t:'RESUME  (P)'},{y:460,t:'RESTART  (R)'},{y:528,t:'MISSIONS  (ESC)'}]){
   panel(c,440,b.y,400,56);c.font=F(800,20);c.fillStyle=white;c.fillText(b.t,cx,b.y+37);}}
 if(st.mode==='end'){drawEnd(c,st,W,H);}
 if(st.touch)drawTouch(c,st,W,H);
}
function fmtTime(t){const tenths=Math.round(t*10),m=Math.floor(tenths/600),
 s=(tenths-m*600)/10;
 return String(m).padStart(2,'0')+':'+s.toFixed(1).padStart(4,'0')}
function tape(c,x,y,val,label,unit,step,teal,white,dim,side){
 c.textAlign=side>0?'left':'right';c.font=F(700,14);c.fillStyle=teal;
 c.fillText(label,x+(side>0?-20:20),y-16);
 const base=Math.round(val/step)*step;
 for(let d=-4;d<=4;d++){const v=base+d*step,yy=y+110-(v-val)*(step===10?3.2:1.7);
  if(yy<y||yy>y+220||Math.abs(yy-(y+110))<34)continue; // keep centre box clear
  c.strokeStyle=dim;c.lineWidth=2;c.beginPath();
  c.moveTo(x-14*side,yy);c.lineTo(x+(d%2?2:10)*side,yy);c.stroke();
  if(d%2===0){c.font=F(600,14);c.fillStyle=dim;c.textAlign=side>0?'left':'right';
   c.fillText(String(v),x+18*side,yy+5);}}
 const bx=side>0?x-46:x-72;
 panel(c,bx,y+82,118,56);
 c.textAlign='center';c.font=F(800,32);c.fillStyle=white;
 c.fillText(String(Math.round(val)),bx+52,y+122);
 c.font=F(700,12);c.fillStyle=teal;c.fillText(unit,bx+96,y+122);
 c.fillStyle=teal;c.beginPath();
 const ax=side>0?bx:bx+118;c.moveTo(ax,y+110);c.lineTo(ax-side*10,y+102);c.lineTo(ax-side*10,y+118);c.fill();
}
function bar(c,x,y,label,v,col){
 c.textAlign='left';c.font=F(600,13);c.fillStyle='rgba(220,238,245,.8)';c.fillText(label,x,y+4);
 rr(c,x+52,y-6,104,8,4);c.fillStyle='rgba(255,255,255,.16)';c.fill();
 rr(c,x+52,y-6,104*clamp(v,0,1),8,4);c.fillStyle=col;c.fill();
 c.textAlign='right';c.fillStyle='#f4f8fa';c.fillText(Math.round(v*100)+'%',x+202,y+4);
}
function attitude(c,x,y,r,roll,pitch){
 c.save();c.beginPath();c.arc(x,y,r,0,7);c.clip();
 c.translate(x,y);c.rotate(-roll);c.translate(0,clamp(pitch,-.6,.6)*r*1.1);
 c.fillStyle='#3d7ab5';c.fillRect(-r*2,-r*2,r*4,r*2);
 c.fillStyle='#b06a34';c.fillRect(-r*2,0,r*4,r*2);
 c.strokeStyle='#fff';c.lineWidth=2;c.beginPath();c.moveTo(-r*2,0);c.lineTo(r*2,0);c.stroke();
 c.lineWidth=1.4;for(const d of[-.3,-.15,.15,.3]){c.beginPath();
  c.moveTo(-r*.35,d*r*2);c.lineTo(r*.35,d*r*2);c.stroke();}
 c.restore();
 c.strokeStyle='rgba(160,215,230,.7)';c.lineWidth=2;
 c.beginPath();c.arc(x,y,r,0,7);c.stroke();
 c.strokeStyle='#ffd27a';c.lineWidth=3;c.beginPath();
 c.moveTo(x-26,y);c.lineTo(x-8,y);c.lineTo(x,y+7);c.lineTo(x+8,y);c.lineTo(x+26,y);c.stroke();
}
function minimap(c,x,y,r,st){
 c.save();c.beginPath();c.arc(x,y,r,0,7);c.clip();
 c.fillStyle='rgba(16,44,40,.88)';c.fillRect(x-r,y-r,r*2,r*2);
 const scale=r/2600,cy=y+r*.45;
 // river ribbon
 c.strokeStyle='rgba(90,190,205,.85)';c.lineWidth=7;c.beginPath();
 for(let s=st.s-600;s<st.s+3200;s+=120){
  const px=x+(riverX(s)-st.x)*scale,py=cy-(s-st.s)*scale;
  s===st.s-600?c.moveTo(px,py):c.lineTo(px,py);}
 c.stroke();
 // gates
 GATES.forEach((g,i)=>{const px=x+(g.x-st.x)*scale,py=cy-(g.s-st.s)*scale;
  if(Math.hypot(px-x,py-y)>r)return;
  const res=(st.results||[])[i];c.strokeStyle=res==='miss'?'#ff5a4a':res?'#5fe3d0':i===st.gate?'#ff9a2a':'rgba(220,238,245,.6)';
  c.lineWidth=2;c.beginPath();c.arc(px,py,5,0,7);c.stroke();});
 // range rings
 c.strokeStyle='rgba(160,220,210,.25)';c.lineWidth=1;
 for(const rr2 of[r*.45,r*.75]){c.beginPath();c.arc(x,cy,rr2,0,7);c.stroke();}
 // jet marker
 c.translate(x,cy);c.rotate(st.headingRel||0);
 c.fillStyle='#fff';c.beginPath();c.moveTo(0,-11);c.lineTo(7,9);c.lineTo(0,4);c.lineTo(-7,9);c.fill();
 c.restore();
 c.strokeStyle='rgba(160,215,230,.7)';c.lineWidth=2;
 c.beginPath();c.arc(x,y,r,0,7);c.stroke();
}
function shade(c,W,H){c.fillStyle='rgba(5,14,24,.55)';c.fillRect(0,0,W,H)}
export const MISSIONS=[
 {tag:'TIME TRIAL  /  01',name:'GLACIER RUSH',env:'day',wind:2,need:8,fuel:.92,burn:1,
  desc:'Day run. Hit at least 8 of 12 gates, then cross the orange finish arch.'},
 {tag:'SUPPLY RUN  /  02',name:'EMBER CANYON',env:'dusk',wind:7,need:8,fuel:.4,burn:2.1,supply:true,
  desc:'Low fuel at golden hour. Thread green supply rings to refuel; hit 8 gates.'},
 {tag:'CEILING  /  03',name:'NIGHT RUN',env:'night',wind:4,need:8,fuel:.92,burn:1,ceiling:320,
  desc:'After dark, stay below 320 m. Bridge lamps and gates guide you; hit 8.'},
];
function drawTitle(c,st,W,H){
 shade(c,W,H);
 c.textAlign='left';c.fillStyle='#ff9a2a';c.fillRect(64,84,6,96);
 c.font=F(700,17);c.fillStyle='#ff9a2a';c.fillText('K-17 VESPER  •  CANYON TIME TRIALS',88,112);
 c.font=F(800,64);c.fillStyle='#f4f8fa';c.fillText('GLACIER RUSH',84,172);
 c.font=F(600,18);c.fillStyle='rgba(220,238,245,.85)';
 c.fillText('Thread the gates down a glacier canyon and cross the finish arch.',88,206);
 MISSIONS.forEach((m,i)=>{const x=88+i*376,y=262,w=348,h=196,sel=st.sel===i;
  panel(c,x,y,w,h);
  if(sel){c.strokeStyle='#ff9a2a';c.lineWidth=3;rr(c,x,y,w,h,10);c.stroke();}
  c.font=F(700,14);c.fillStyle='#ff9a2a';c.fillText(m.tag,x+24,y+40);
  c.font=F(800,30);c.fillStyle='#f4f8fa';c.fillText(m.name,x+24,y+80);
  c.font=F(500,15.5);c.fillStyle='rgba(220,238,245,.85)';
  wrap(c,m.desc,x+24,y+112,w-48,21);
  c.font=F(700,14);c.fillStyle='#5fe3d0';
  c.fillText('WIND '+m.wind+' M/S   •   HIT '+m.need+'/12',x+24,y+h-24);
  if(st.best[i]){c.textAlign='right';c.fillStyle='#ffd27a';
   c.fillText('BEST '+st.best[i],x+w-24,y+h-24);c.textAlign='left';}});
 c.textAlign='center';c.font=F(800,24);c.fillStyle='#ff9a2a';
 c.fillText(st.touch?'TAP A MISSION TO LAUNCH':'CLICK A MISSION    •    ◀ ▶ + ENTER',W/2,540);
 c.font=F(500,16);c.fillStyle='rgba(220,238,245,.8)';
 c.fillText(st.touch?'Left stick flies  -  THR buttons throttle':'Arrows/WASD or mouse-drag fly  -  Q/E throttle  -  C camera  -  P pause',W/2,582);
 c.fillText('Hit 8+ gates and cross the orange finish arch. Centre hits build your chain.',W/2,610);
}
function wrap(c,text,x,y,maxW,lh){const words=text.split(' ');let line='',yy=y;
 for(const w of words){if(c.measureText(line+w).width>maxW){c.fillText(line,x,yy);line='';yy+=lh}line+=w+' '}
 c.fillText(line,x,yy);}
function drawEnd(c,st,W,H){
 shade(c,W,H);const cx=W/2;
 panel(c,cx-300,110,600,470);
 c.textAlign='center';c.font=F(700,15);c.fillStyle='#ff9a2a';
 c.fillText(st.mission.tag,cx,168);
 c.font=F(800,44);c.fillStyle='#f4f8fa';
 c.fillText(st.finished?'RUN COMPLETE':'RUN OVER',cx,218);
 c.font=F(800,72);c.fillStyle=st.gradeCol||'#ffd27a';c.fillText(st.grade,cx,300);
 const rows=[['SCORE',String(Math.round(st.score))],['TIME',fmtTime(st.time)],
  ['GATES HIT',st.hits+' / '+GATES.length],['MISSED',String(st.misses)],['CENTRE HITS',String(st.centres)],
  ['BEST CHAIN',st.bestChain+'×'],['HULL',Math.round(st.hull*100)+'%']];
 if(st.reason){c.font=F(700,17);c.fillStyle='#ff8a7a';c.fillText(st.reason,cx,332);}
 rows.forEach((r,i)=>{const y=350+i*28;
  c.textAlign='left';c.font=F(600,16);c.fillStyle='rgba(220,238,245,.8)';c.fillText(r[0],cx-210,y);
  c.textAlign='right';c.font=F(800,19);c.fillStyle='#f4f8fa';c.fillText(r[1],cx+210,y);});
 c.textAlign='center';c.font=F(800,20);c.fillStyle='#ff9a2a';
 const medals=[];if(st.finished&&st.bestChain>=4)medals.push('ACE CHAIN');if(st.finished&&st.hull>=.99)medals.push('CLEAN HULL');
 if(st.finished&&st.centres>=4)medals.push('THREAD THE NEEDLE');if(st.mission.env==='night'&&st.finished)medals.push('NIGHT HAWK');
 if(st.time<105&&st.finished)medals.push('MACH RUN');
 c.font=F(700,15);c.fillStyle='#ffd27a';
 c.fillText(medals.length?'★ '+medals.join('   ★ '):'★ NO MEDALS YET — CHAIN CENTRE HITS',cx,548);
 for(const b of[{x:340,t:'FLY AGAIN'},{x:660,t:'MISSIONS'}]){
  panel(c,b.x,596,280,64);c.font=F(800,20);c.fillStyle='#ff9a2a';c.fillText(b.t,b.x+140,637);}
}
function drawTouch(c,st,W,H){
 if(st.mode!=='fly')return;
 const j=st.joy;
 c.strokeStyle='rgba(160,220,235,.5)';c.lineWidth=2;
 c.beginPath();c.arc(j.bx,j.by,64,0,7);c.stroke();
 c.fillStyle='rgba(120,210,225,.35)';
 c.beginPath();c.arc(j.bx+j.dx*44,j.by+j.dy*44,28,0,7);c.fill();
 for(const b of[{y:414,t:'THR +'},{y:516,t:'THR −'}]){
  panel(c,1172,b.y,92,88);c.font=F(800,17);c.fillStyle='#f4f8fa';
  c.textAlign='center';c.fillText(b.t,1218,b.y+52);}
 for(const b of[{x:1112,t:'CAM'},{x:1188,t:'❚❚'}]){
  panel(c,b.x,96,64,56);c.font=F(800,15);c.fillStyle='#f4f8fa';
  c.textAlign='center';c.fillText(b.t,b.x+32,131);}
}
