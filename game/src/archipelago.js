// Storm Archipelago: free-flight island map. Coordinates match map 1:
// x = east, s = north (world z = -s). Sea level y=2, open ocean all round.
import{Geo,hex,mixc,scalec,noise2,rng,clamp,smooth,lerp,norm}from'./gl.js';
import{Forest}from'./forest.js';

export const SEA_Y=2;
// island definitions: centre, radii, peak height. Main island is a C
// opening east into the bay; airport SE, lighthouse NE, sea-arch NW.
export const ISLANDS=[
 {name:'MAIN ISLAND',x:-500,s:0,rx:1380,rs:1120,peak:390,rot:.12,wobble:.15,phase:.7},
 {name:'AIRPORT ISLAND',x:1250,s:-900,rx:860,rs:390,peak:46,rot:-.62,wobble:.05,phase:2.1},
 {name:'LIGHTHOUSE ISLAND',x:1400,s:850,rx:430,rs:380,peak:150,rot:.4,wobble:.22,phase:1.3},
 {name:'SEA-ARCH ISLAND',x:-1450,s:1100,rx:480,rs:420,peak:230,rot:-.3,wobble:.2,phase:4.0},
 {name:'NORTH RIDGE ISLAND',x:-250,s:1780,rx:950,rs:330,peak:220,rot:.22,wobble:.24,phase:2.8},
 {name:'EAST ISLAND',x:2480,s:-200,rx:540,rs:350,peak:170,rot:.7,wobble:.27,phase:.2},
 {name:'SOUTH ISLAND',x:-450,s:-1980,rx:850,rs:370,peak:190,rot:.14,wobble:.25,phase:5.1},
 {name:'WEST ISLAND',x:-2480,s:350,rx:390,rs:660,peak:270,rot:-.18,wobble:.23,phase:3.4},
 {name:'SOUTHWEST ISLAND',x:-2120,s:-1250,rx:580,rs:430,peak:245,rot:.9,wobble:.28,phase:1.9},
 {name:'SOUTHEAST ISLAND',x:1980,s:-1780,rx:680,rs:310,peak:95,rot:-.25,wobble:.26,phase:4.6},
 {name:'NORTHEAST ISLAND',x:2320,s:1520,rx:450,rs:270,peak:125,rot:-.5,wobble:.3,phase:2.4},
 {name:'NORTHWEST ISLAND',x:-2320,s:1980,rx:520,rs:310,peak:160,rot:.35,wobble:.29,phase:.9},
];
const BAY={x:250,s:60,rx:760,rs:640};
function ellipse(x,s,c){const dx=x-c.x,ds=s-c.s,rot=c.rot||0;
 const ca=Math.cos(rot),sa=Math.sin(rot);
 const u=(dx*ca-ds*sa)/c.rx,v=(dx*sa+ds*ca)/c.rs;
 const d=Math.hypot(u,v);
 if(!c.wobble||d<1e-6)return d;
 // angular harmonics: bays, headlands and peninsulas instead of a
 // plain ellipse, so no two islands share the same round outline
 const th=Math.atan2(v,u),ph=c.phase||0;
 return d*(1+c.wobble*Math.sin(3*th+ph)+c.wobble*.55*Math.sin(5*th+ph*2.7)
  +c.wobble*.3*Math.sin(8*th+ph*1.3));}
export function islandH(x,s){
 let h=-26; // seabed
 for(let i=0;i<ISLANDS.length;i++){const c=ISLANDS[i],d=ellipse(x,s,c);
  if(d>1.55)continue;
  const coast=1-smooth(.48,1.08,d);
  const ridge=noise2(x*0.0016+i*17,s*0.0016)*.55+noise2(x*0.006,s*0.006)*.3+noise2(x*0.02,s*0.02)*.15;
  let ih=-14+coast*(c.peak*(0.5+0.55*ridge)+18);
  if(i===0){ // carve the east-opening bay + raise the western ridge
   const bd=ellipse(x,s,BAY);
   ih=lerp(-16,ih,smooth(.55,1.05,bd));
   ih+=smooth(150,-850,x)*70*coast;
   ih=lerp(ih,Math.min(ih,26),smooth(520,180,Math.abs(s+620))*smooth(-250,80,x)); // south port flat
  }
  if(i===1)ih=Math.min(ih,31.2); // airport plateau cap
  h=Math.max(h,ih);
 }
 // Airport plateau: a rounded-rectangle bench in runway-local coords
 // (u along the 960 m runway, v across it) held at deck height, so the
 // whole strip -- both thresholds, edge lights, hangar and tower apron
 // -- sits flush on land instead of floating past the island's edge.
 // The 190 m feathered rim slopes down to the natural shore.
 {const c=ISLANDS[1],ca=Math.cos(c.rot),sa=Math.sin(c.rot);
  const dx=x-c.x,ds=s-c.s,u=dx*ca-ds*sa,v=dx*sa+ds*ca;
  const qx=Math.max(Math.abs(u)-545,0),qv=Math.max(Math.abs(v)-135,0);
  const mask=1-smooth(0,190,Math.hypot(qx,qv));
  if(mask>0)h=lerp(h,31.2,mask);}

 // carve a sea channel through the rock arch (x=-1120, s=980) so the
 // arch actually stands in water and can be threaded; without this the
 // island mound (170 m) buried the whole arch (lintel at y=112)
 const archCarve=smooth(170,70,Math.abs(x+1120))*
  smooth(600,820,s)*(1-smooth(1140,1380,s));
 h=lerp(h,-14,archCarve);
 return h;
}
export function archSurfaceH(x,s){return Math.max(islandH(x,s),SEA_Y);}
// Landing strip (airport island): 960 x 68 m, deck 31.5. Local coords
// u along the strip (+u heading ~054deg), v across it. Both directions
// are landable; thresholds at u=+-480.
export const RUNWAY={x:1250,s:-900,rot:-.62,deckY:31.5,halfLen:480,halfWid:34,
 heading:Math.atan2(Math.cos(-.62),-Math.sin(-.62))};
export function runwayLocal(x,s){const ca=Math.cos(RUNWAY.rot),sa=Math.sin(RUNWAY.rot);
 const dx=x-RUNWAY.x,ds=s-RUNWAY.s;
 return{u:dx*ca-ds*sa,v:dx*sa+ds*ca};}
export function runwayPoint(u,v){const ca=Math.cos(RUNWAY.rot),sa=Math.sin(RUNWAY.rot);
 return{x:RUNWAY.x+u*ca+v*sa,s:RUNWAY.s-u*sa+v*ca};}
export function nearestShore(x,s){ // approx distance to island centres minus radius
 let best=1e9;for(const c of ISLANDS)
  best=Math.min(best,Math.hypot(x-c.x,s-c.s)-Math.min(c.rx,c.rs));
 return best;}
export const ARCH_COLLIDERS=[]; // filled at build

const ARCHC={grass:hex('#2c5a2e'),meadow:hex('#4d7434'),forest:hex('#173a20'),
 rock:hex('#4e4c48'),rock2:hex('#767168'),sand:hex('#c2b28a'),snow:hex('#e8eef2'),
 shallow:hex('#2e9db0'),foam:hex('#cfe8e2'),trunk:hex('#4a3826'),
 pine:hex('#14301b'),pine2:hex('#1f4a26'),white:hex('#e8ecee'),red:hex('#c23b2a'),
 lamp:hex('#ffd9a0'),road:hex('#3c4147'),conc:hex('#8b9299')};

function archTerrainGeo(){
 const g=new Geo(),X0=-3300,X1=3300,DX=34,S0=-2800,S1=2800,DS=34;
 const colAt=(x,s,h)=>{
  const n=noise2(x*0.008,s*0.008),n2=noise2(x*0.002+5,s*0.002);
  let c=mixc(ARCHC.grass,ARCHC.meadow,n);
  c=mixc(c,ARCHC.forest,smooth(.45,.75,n2)*.75);
  c=mixc(c,ARCHC.sand,smooth(16,5,h)*.9);            // beach
  c=mixc(c,hex('#7d8f7a'),smooth(2,-8,h));       // submerged shelf
  c=mixc(c,mixc(ARCHC.rock,ARCHC.rock2,n),smooth(80,165,h)*.78); // rocky mountain flanks
  c=mixc(c,ARCHC.snow,smooth(235,330,h+(n-.5)*70)*.92); // snow caps restored
  return scalec(c,.85+n*.28);
 };
 const nx=Math.round((X1-X0)/DX),ns=Math.round((S1-S0)/DS),H=[],COL=[];
 for(let j=0;j<=ns;j++){H.push([]);COL.push([]);
  for(let i=0;i<=nx;i++){const x=X0+i*DX,s=S0+j*DS,h=islandH(x,s);
   H[j].push(h);COL[j].push(colAt(x,s,h));}}
 const norAt=(i,j)=>norm([-(H[j][Math.min(nx,i+1)]-H[j][Math.max(0,i-1)])/(2*DX),1,
  (H[Math.min(ns,j+1)][i]-H[Math.max(0,j-1)][i])/(2*DS)]);
 for(let j=0;j<ns;j++)for(let i=0;i<nx;i++){
  const x=X0+i*DX,s0=S0+j*DS,s1=S0+(j+1)*DS;
  g.quadC([x,H[j][i],-s0],[x+DX,H[j][i+1],-s0],[x+DX,H[j+1][i+1],-s1],[x,H[j+1][i],-s1],
   [COL[j][i],COL[j][i+1],COL[j+1][i+1],COL[j+1][i]],
   [norAt(i,j),norAt(i+1,j),norAt(i+1,j+1),norAt(i,j+1)]);}
 return g;
}
function archSeaGeo(){
 // open ocean to the horizon: dense near the islands (wave sparkle in the
 // water shader), coarse far out. Vertex colour: shallow near shore.
 const g=new Geo();
 const quad=(x0,s0,x1,s1)=>{
  const cAt=(x,s)=>{const d=nearestShore(x,s);
   return mixc(ARCHC.shallow,hex('#0a3d56'),smooth(-60,420,d));};
  g.quadC([x0,SEA_Y,-s0],[x1,SEA_Y,-s0],[x1,SEA_Y,-s1],[x0,SEA_Y,-s1],
   [cAt(x0,s0),cAt(x1,s0),cAt(x1,s1),cAt(x0,s1)],[[0,1,0],[0,1,0],[0,1,0],[0,1,0]]);};
 for(let s=-3000;s<3000;s+=100)for(let x=-3400;x<3400;x+=100)quad(x,s,x+100,s+100);
 const R=15000; // far skirt, 4 big slabs around the detailed sea
 quad(-R,-R,R,-3000);quad(-R,3000,R,R);quad(-R,-3000,-3400,3000);quad(3400,-3000,R,3000);
 return g;
}
// Dense instanced island forest (~8 m jittered grid on land, crowns
// overlap like the canyon). Rocks stay merged geometry.
export function generateIslandTrees(){
 const trees=[],R=rng(99173);
 for(let s=-2520;s<2520;s+=8.2)for(let x=-3020;x<3020;x+=8.2){
  const xx=x+(R()-.5)*5,ss=s+(R()-.5)*5,h=islandH(xx,ss);
  if(h<6||h>225)continue; // below island snowline
  // feathered natural edges everywhere: shore, snowline, clearings
  const shoreP=smooth(6,36,h+(noise2(xx*.004,ss*.004)-.5)*22);
  if(R()>shoreP)continue;
  if(h>140&&R()>(225-h)/85)continue; // treeline fade
  if(noise2(xx*.0011,ss*.0011)<.10)continue;
  if(Math.abs(islandH(xx+16,ss)-h)>19)continue;
  const airD=ellipse(xx,ss,ISLANDS[1])+(noise2(xx*.006,ss*.006+4)-.5)*.34;
  if(R()>smooth(.86,1.18,airD))continue;            // airport clearing, soft rim
  const portD=Math.hypot((xx-290)/560,(ss+590)/300)
    +(noise2(xx*.004,ss*.004+8)-.5)*.45;
  if(R()>smooth(.8,1.22,portD))continue;            // port town clearing, soft rim
  let kind=R();if(kind>.86&&h>150)kind=.5;
  trees.push({x:xx,s:ss,y:h-.6,scale:(.58+R()*.66)*(.65+.35*shoreP),rot:R()*6.283,
   tint:.70+R()*.58,kind});
 }
 return trees;
}
function archRockGeo(){
 const g=new Geo(),R=rng(99174);
 for(let i=0;i<320;i++){ // shore rocks with foam collars
  const c=ISLANDS[i%ISLANDS.length],a=R()*6.283;
  const x=c.x+Math.cos(a)*c.rx*(.92+R()*.25),s=c.s+Math.sin(a)*c.rs*(.92+R()*.25);
  const h=islandH(x,s);if(h>26)continue;const r=3+R()*8;
  g.sphere(x,Math.max(h,0)+r*.14,-s,r,r*.68,r,mixc(ARCHC.rock,ARCHC.rock2,R()),7,5);
  g.ring(x,SEA_Y+.25,-s,r*.8,r*1.9,ARCHC.foam,20);
  ARCH_COLLIDERS.push({x,s,r:r+2,top:Math.max(h,0)+r*.85,label:'ROCK STRIKE!'});
 }
 return g;
}
function archPropsGeo(){
 const g=new Geo(),lamps=new Geo(),R=rng(5150);
 const house=(x,s,wall,roofC,sc=1)=>{const h=islandH(x,s),z=-s,w=13*sc,d=12*sc,hh=9*sc;
  g.box(x,h+1,z,w/2+.7,1.1,d/2+.7,hex('#7a7d7c'));
  g.box(x,h+hh/2+1.4,z,w/2,hh/2,d/2,wall);
  g.quad([x-w/2-1.6,h+hh+1.6,z-d/2-1.6],[x,h+hh+7*sc,z-d/2-1.6],[x,h+hh+7*sc,z+d/2+1.6],[x-w/2-1.6,h+hh+1.6,z+d/2+1.6],roofC);
  g.quad([x,h+hh+7*sc,z-d/2-1.6],[x+w/2+1.6,h+hh+1.6,z-d/2-1.6],[x+w/2+1.6,h+hh+1.6,z+d/2+1.6],[x,h+hh+7*sc,z+d/2+1.6],scalec(roofC,.88));
  g.tri([x-w/2,h+hh+1.6,z-d/2],[x+w/2,h+hh+1.6,z-d/2],[x,h+hh+6.6*sc,z-d/2],wall);
  g.tri([x+w/2,h+hh+1.6,z+d/2],[x-w/2,h+hh+1.6,z+d/2],[x,h+hh+6.6*sc,z+d/2],scalec(wall,.92));
  for(const side of[-1,1])for(let k=-1;k<=1;k+=2){
   lamps.box(x+side*(w/2+.25),h+hh*.58+1.4,z+k*d*.28,.18,1.3,1.05,ARCHC.lamp);
   g.box(x+side*(w/2+.18),h+hh*.58+1.4,z+k*d*.28-1.5,.14,1.55,.32,hex('#4a5a52')); // shutters
   g.box(x+side*(w/2+.18),h+hh*.58+1.4,z+k*d*.28+1.5,.14,1.55,.32,hex('#4a5a52'));}
  g.box(x,h+hh+7*sc+.5,z,.55,.55,d/2+1.9,scalec(roofC,.7));       // ridge beam
  g.box(x+w*.28,h+hh+6.4*sc,z-d*.22,1.1,2.6*sc,1.1,hex('#8a5a48')); // chimney
  g.box(x+w*.28,h+hh+9.2*sc,z-d*.22,1.45,.35,1.45,hex('#6e4638'));
  g.box(x,h+3.4*sc,z+d/2+.22,1.5,3.4*sc,.22,hex('#5d4030'));       // door
  lamps.box(x+2.6*sc,h+4.6*sc,z+d/2+.3,.5,.7,.18,ARCHC.lamp);      // porch lamp
  g.quad([x-4.6*sc,h+7.6*sc,z+d/2],[x+4.6*sc,h+7.6*sc,z+d/2],
         [x+4.6*sc,h+6.7*sc,z+d/2+4.2*sc],[x-4.6*sc,h+6.7*sc,z+d/2+4.2*sc],scalec(roofC,.92)); // porch roof
  for(const px of[-4.2,4.2])g.box(x+px*sc,h+3.3*sc,z+d/2+3.9*sc,.32,3.3*sc,.32,ARCHC.trunk);
  ARCH_COLLIDERS.push({x,s,r:Math.max(w,d)/2+3,top:h+hh+8*sc,label:'BUILDING STRIKE!'});
 };
 // port town on the bay's south shore: colourful roofs, warehouses, quay
 const walls=[hex('#e6ddcb'),hex('#d8c6a8'),hex('#c9d2d6'),hex('#e3c9b8')];
 const roofs=[hex('#b8431f'),hex('#2e6e8e'),hex('#c9862a'),hex('#5d646b'),hex('#3f7a52')];
 for(let i=0;i<30;i++){const x=-60+R()*620,s=-700+R()*300;
  if(islandH(x,s)<6||islandH(x,s)>60)continue;
  house(x,s,walls[i%4],roofs[i%5],.85+R()*.7);}
 for(let i=0;i<5;i++){const x=40+i*110,s=-760; // warehouses by the quay
  const h=Math.max(islandH(x,s),6);
  g.box(x,h+7,-s,26,7,17,hex('#9aa3a8'));
  g.quad([x-28,h+14,-s-19],[x,h+21,-s-19],[x,h+21,-s+19],[x-28,h+14,-s+19],hex('#6b4a34'));
  g.quad([x,h+21,-s-19],[x+28,h+14,-s-19],[x+28,h+14,-s+19],[x,h+21,-s+19],hex('#5d3f2c'));
  for(let k=-1;k<=1;k++){g.box(x+k*16,h+6,-s+17.3,5.5,6,.35,hex('#5d6a72')); // shutter doors
   g.box(x+k*16,h+12.6,-s+17.3,5.5,.5,.35,hex('#e8c85a'));}
  g.box(x,h+21.6,-s,3,1.2,10,hex('#8a9299'));                       // roof vent
  for(let k=0;k<4;k++)g.box(x-20+k*11,h+1.6,-s+24,2.2,1.6,2.2,hex('#a07a4a')); // crates
  ARCH_COLLIDERS.push({x,s,r:30,top:h+22,label:'WAREHOUSE!'});}
 for(let i=0;i<7;i++){const x=-20+i*95; // moored boats
  g.box(x,4.5,795,13,2.6,4.4,i%2?ARCHC.red:hex('#2e6e8e'));
  g.box(x-2,8.5,795,5,3.4,3.4,ARCHC.white);
  g.strut([x+6,6,795],[x+6,20,795],.4,ARCHC.trunk,4);
  g.tri([x+13,7,790.6],[x+13,7,799.4],[x+21,5.4,795],i%2?ARCHC.red:hex('#2e6e8e')); // bow
  g.box(x-8,7.6,795,4,1.6,3.6,hex('#7a5a38'));                      // cargo
  lamps.sphere(x+6,21,795,.8,.8,.8,ARCHC.lamp,6,4);}               // mast light
 // airport: runway along island axis, hangar, tower, edge lights
 {const c=ISLANDS[1],rot=c.rot,ca=Math.cos(rot),sa=Math.sin(rot);
  const P=(u,v,y)=>[c.x+u*ca+v*sa,y,-(c.s-u*sa+v*ca)];
  const deckY=31.5; // plateau terrain is 31.2: strip seated on it
  const quad2=(u0,v0,u1,v1,y,col)=>g.quad(P(u0,v0,y),P(u1,v0,y),P(u1,v1,y),P(u0,v1,y),col);
  quad2(-545,-58,545,58,31.35,ARCHC.conc);          // apron slab under strip
  quad2(-340,58,200,132,31.35,ARCHC.conc);          // hangar/tower apron
  quad2(-480,-34,480,34,deckY,ARCHC.road);
  for(let u=-440;u<=440;u+=80)quad2(u,-2.2,u+42,2.2,deckY+.3,ARCHC.white);
  for(const v of[-30,30])quad2(-480,v-1.6,480,v+1.6,deckY+.3,hex('#e8c85a'));
  for(let u=-480;u<=480;u+=96)for(const v of[-40,40]){
   const p=P(u,v,deckY+2.2);lamps.sphere(p[0],p[1],p[2],2,2,2,ARCHC.lamp,7,5);}
  for(const e of[-1,1]){ // threshold piano keys + touchdown-zone bars
   for(let v=-27;v<=27;v+=9)quad2(e*478-16,v-2.4,e*478+16,v+2.4,deckY+.32,ARCHC.white);
   for(const du of[120,190,260])for(const v of[-13,13])
    quad2(e*(480-du)-26,v-3,e*(480-du)+26,v+3,deckY+.32,ARCHC.white);
   for(let k=0;k<4;k++){const pp=P(e*430,-46-k*7,deckY+2.4); // PAPI row
    lamps.sphere(pp[0],pp[1],pp[2],1.7,1.7,1.7,k<2?hex('#ffffff'):hex('#ff4030'),7,5);}}
  for(const u of[-520,520])for(let v=-24;v<=24;v+=12){ // threshold greens
   const p=P(u,v,deckY+2);lamps.sphere(p[0],p[1],p[2],2.2,2.2,2.2,hex('#3fe08a'),7,5);}
  const hp=P(-260,95,deckY);
  g.box(hp[0],deckY+13,hp[2],44,13,30,hex('#7d8a91'));
  g.sphere(hp[0],deckY+26,hp[2],44,13,30,hex('#5d6a72'),12,5);
  const tp=P(120,95,deckY);
  g.box(tp[0],deckY+24,tp[2],7,24,7,ARCHC.white);
  g.box(tp[0],deckY+52,tp[2],12,6,12,hex('#274b5e'));
  lamps.sphere(tp[0],deckY+60,tp[2],2.6,2.6,2.6,ARCHC.lamp,8,5);
  for(let k=-3;k<=3;k++){const dp=P(-260+k*11,64.5,deckY+11);     // hangar door panels
   g.box(dp[0],deckY+11,dp[2],4.6,11,.5,hex('#5d6a72'));}
  const wb=P(120,83,deckY+52);lamps.box(wb[0],deckY+52,wb[2],11,3.4,.6,ARCHC.lamp); // tower cab glass
  g.box(tp[0],deckY+30,tp[2]+7.2,3,9,.4,hex('#3a4a55'));            // tower door
  ARCH_COLLIDERS.push({x:hp[0],s:-hp[2],r:46,top:deckY+40,label:'HANGAR!'});
  ARCH_COLLIDERS.push({x:tp[0],s:-tp[2],r:15,top:deckY+62,label:'CONTROL TOWER!'});
 }
 // lighthouse island: striped tower, rotating-look lamp, cottages
 {const c=ISLANDS[2],x=c.x-60,s=c.s+40,h=islandH(x,s),z=-s;
  g.tube(x,h,z,'y',[[0,11],[30,8.4],[58,6.8]],ARCHC.white,12);
  g.tube(x,h,z,'y',[[14,9.8],[28,8.7]],ARCHC.red,12);
  g.tube(x,h,z,'y',[[40,7.9],[52,7.2]],ARCHC.red,12);
  g.tube(x,h+58,z,'y',[[0,8],[7,5.4]],hex('#33424e'),12);
  lamps.sphere(x,h+61,z,4.6,4.6,4.6,ARCHC.lamp,10,7);
  g.cone(x,h+65,z,6.4,9,ARCHC.red,10);
  ARCH_COLLIDERS.push({x,s,r:13,top:h+76,label:'LIGHTHOUSE!'});
  house(c.x+90,c.s-70,walls[0],roofs[0],.9);
  house(c.x+150,c.s-10,walls[1],roofs[1],.8);
 }
 // sea-arch island: natural rock arch you can thread
 {const c=ISLANDS[3],x=c.x+330,s=c.s-120,z=-s;
  for(const dx of[-52,52]){ // arch legs
   g.sphere(x+dx,34,z,30,52,34,ARCHC.rock,9,6);
   g.sphere(x+dx,74,z,24,34,28,scalec(ARCHC.rock,1.12),9,6);
   g.ring(x+dx,SEA_Y+.25,z,24,44,ARCHC.foam,24);}
  g.sphere(x,112,z,86,26,36,mixc(ARCHC.rock,ARCHC.rock2,.5),12,6); // lintel
  g.sphere(x-30,128,z,40,16,28,scalec(ARCHC.rock,1.08),9,5);
  g.sphere(x+42,124,z,34,14,24,ARCHC.rock,9,5);
  for(const dx of[-52,52])ARCH_COLLIDERS.push(
   {x:x+dx,s,r:27,top:104,label:'SEA ARCH!'});
  ARCH_COLLIDERS.push({x,s,y:112,r:34,label:'SEA ARCH!'});
  ARCH_COLLIDERS.push({x:x-30,s,y:128,r:24,label:'SEA ARCH!'});
  ARCH_COLLIDERS.push({x:x+42,s,y:124,r:22,label:'SEA ARCH!'});
  for(let i=0;i<6;i++){const rx=x-190+R()*380,rs=s-160+R()*320;
   const rr=8+R()*14;
   g.sphere(rx,6,-rs,rr,7+R()*8,8+R()*12,ARCHC.rock,8,5);
   g.ring(rx,SEA_Y+.25,-rs,10,24,ARCHC.foam,20);
   ARCH_COLLIDERS.push({x:rx,s:rs,r:rr+2,top:20,label:'ROCK STRIKE!'});}
 }
 {const c=ISLANDS[2],x=c.x-60,s=c.s+40,h=islandH(x,s),z=-s;      // lighthouse gallery
  g.ring(x,h+58,z,6.2,8.6,hex('#33424e'),18);
  for(let i=0;i<10;i++){const a=i/10*6.283;
   g.box(x+Math.cos(a)*8.2,h+60,z+Math.sin(a)*8.2,.28,2,.28,hex('#33424e'));}
  g.box(x,h+4,z+10.6,2,4,.4,hex('#4a3428'));                        // door
  for(const wy of[22,44])lamps.box(x,h+wy,z+8.2,1.1,1.7,.4,ARCHC.lamp);}
 // channel buoys around the bay entrance
 for(let i=0;i<8;i++){const x=700+i*130,s=420-i*150;
  g.ring(x,SEA_Y+.25,-s,3,8,ARCHC.foam,16);
  g.cone(x,SEA_Y,-s,3.6,8,i%2?ARCHC.red:hex('#2e8b6e'),8);
  lamps.sphere(x,SEA_Y+10,-s,1.4,1.4,1.4,ARCHC.lamp,7,5);}
 return{g,lamps};
}
function archCloudGeo(){
 const g=new Geo(),R=rng(777001);
 const top=hex('#ffffff'),mid=hex('#eef4f9'),base=hex('#aebfd0');
 const puff=(x,y,z,rx,ry,rz,k)=>g.sphere(x,y,z,rx,ry,rz,mixc(base,mixc(mid,top,k),k),10,6);
 for(let i=0;i<40;i++){
  const x=-3600+R()*7200,s=-3000+R()*6000,y=950+R()*420,sc=.8+R()*1.1,n=5+(R()*5|0);
  for(let j=0;j<n;j++){const t=n===1?.5:j/(n-1),arc=Math.sin(t*Math.PI);
   puff(x+(t-.5)*340*sc,y+arc*52*sc,-s+(R()-.5)*120*sc,
    (52+arc*44+R()*24)*sc,(34+arc*32+R()*14)*sc,(42+R()*26)*sc,.25+arc*.7);}
  puff(x,y-20*sc,-s,140*sc,24*sc,72*sc,.08);
 }
 for(let i=0;i<18;i++){const x=-4200+R()*8400,s=-3400+R()*6800;
  puff(x,1650+R()*380,-s,300+R()*320,9+R()*7,34+R()*26,.85);}
 return g;
}
export function buildArchipelago(gl){
 ARCH_COLLIDERS.length=0;
 const terrain=archTerrainGeo().build(gl),sea=archSeaGeo().build(gl),
  rocks=archRockGeo().build(gl),clouds=archCloudGeo().build(gl);
 const forest=new Forest(gl,generateIslandTrees(),
  t=>Math.floor((t.x+2800)/700)+Math.floor((t.s+2800)/700)*16,
  k=>[(k%16)*700-2450,Math.floor(k/16)*700-2450]);
 const p=archPropsGeo();
 return{terrain,sea,forest,rocks,clouds,props:p.g.build(gl),lamps:p.lamps.build(gl)};
}
