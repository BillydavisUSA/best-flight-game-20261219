// Glacier canyon world: river, terrain, forest, bridges, gates, village.
import{Geo,hex,mixc,scalec,noise2,rng,clamp,smooth,lerp,norm}from'./gl.js';
import{Forest}from'./forest.js';

export const COURSE=10500;
export const riverX=s=>Math.sin(s*0.00042)*260+Math.sin(s*0.00113+1.7)*110;
export function terrainH(x,z){
 const s=-z,d=Math.abs(x-riverX(s));
 const rise=Math.pow(Math.max(0,d-330)/780,1.5)*760;
 const ridge=noise2(x*0.0016+9,s*0.0016)*300+noise2(x*0.005,s*0.005)*130+noise2(x*0.016,s*0.016)*58;
 const hills=noise2(x*0.004+3,s*0.004)*36;
 const k=smooth(330,980,d);
 let h=3+hills*smooth(170,480,d)+ (rise+ridge*k)*k;
 h=lerp(3,h,smooth(120,300,d));
 // carved river channel: bed at -5, bank rising through the waterline
 // (y=4.4 at d~160) to a grassy levee, so the shoreline is where the
 // bank crosses the water plane -- irregular, no hard water edge.
 // Small bank noise makes the waterline wobble along the course.
 const bank=-5+14.5*smooth(65,225,d)
   +(noise2(x*0.004+20,s*0.004)-.5)*3.2*smooth(110,230,d);
 h=lerp(bank,Math.max(h,bank),smooth(200,350,d));
 // glacier headwall at far end + start bowl
 h+=smooth(9200,10800,s)*420*(0.4+0.6*k);
 return h;
}
export const GATES=[];
// spawn s=900, first gate 350 m ahead (~4 s). Gate stations are explicit
// and audited against the bridges (s=1700/5400/8600): every gate plane is
// at least 450 m from a bridge plane, so no ring can intersect a tower,
// deck or cable, and the line through a gate never forces a bridge hit.
// (The old 1400+i*720 spacing put gate 11 at s=8600, exactly on bridge 3.)
// Lateral/altitude offsets demand active steering: hands-off straight
// flight cannot collect the required hits.
const GATE_S=[1250,2150,2850,3550,4250,4950,5850,6550,7250,7950,9050,9750];
for(let i=0;i<12;i++){const s=GATE_S[i];
 GATES.push({s,x:riverX(s)+Math.sin(i*1.9+0.6)*265,y:150+Math.sin(i*2.3)*58+(i%3)*30,r:58});}
export const FINISH_S=10150; // orange arch; the run is judged here
// single source of truth for bridge geometry AND collision
export const BRIDGES=[1700,5400,8600].map((s,i)=>{const scale=[1,.85,.75][i];
 return{s,scale,deckY:92*scale,half:560*scale,towerOff:270*scale,topY:92*scale+118*scale};});
// supply rings for mission 2 (refuel), offset from the gate line
export const SUPPLY=[2600,5200,7800].map((s,i)=>({s,x:riverX(s)+(i%2?230:-230),y:150+(i%2)*50,r:64}));
export function surfaceH(x,s){const g=terrainH(x,-s);
 return Math.abs(x-riverX(s))<200?Math.max(g,4.4):g;}
// fire station on the east (right) bank just before the first bridge,
// in plain sight on the approach (past the bridge it hid behind the deck)
export const FIRE_STATION={s:1500,dx:255};
// helipad west apron of the fire station (bucket helicopter home)
export const HELIPAD={x:riverX(1500)+205,s:1460,y:15};
export const WORLD_COLLIDERS=[]; // {x,s,r,top,label} cylinders, filled at build
const nearStation=(x,s)=>Math.abs(s-FIRE_STATION.s)<100&&
 x>riverX(s)+175&&x<riverX(s)+480;

const C={grass:hex('#274d28'),grass2:hex('#40682f'),forest:hex('#16331e'),meadow:hex('#4d7434'),
 rock:hex('#57544e'),rock2:hex('#7b766b'),snow:hex('#eef3f6'),sand:hex('#9b8f74'),
 gravel:hex('#8d867a'),wet:hex('#4a4033'),bed:hex('#2e3d33'),lush:hex('#1d4a24'),
 dry:hex('#6d7a35'),foam:hex('#9fc4b4'),shallow:hex('#2e8b96'),
 water:hex('#0a4356'),water2:hex('#116b80'),trunk:hex('#4a3826'),pine:hex('#14301b'),
 pine2:hex('#1f4a26'),bridge:hex('#b8431f'),bridgeD:hex('#8a3018'),deck:hex('#9c4a2c'),
 road:hex('#3c4147'),white:hex('#e8ecee'),lamp:hex('#ffd9a0'),red:hex('#c23b2a')};

function terrainGeo(){
 // 24 m grid (was 34 m): 62,000 quads = 124,000 triangles, ~2x the old
 // 31,150 quads / 62,300 triangles. Per-vertex colours + smooth normals
 // so grass, gravel, wet bank and rock blend instead of flat facets.
 const g=new Geo(),X0=-1500,X1=1500,DX=24,S0=-500,S1=COURSE+900,DS=24;
 const colAt=(x,z,h)=>{
  const s=-z,d=Math.abs(x-riverX(s)),n=noise2(x*0.01,s*0.01),n2=noise2(x*0.002+7,s*0.002);
  let c=mixc(C.grass,C.meadow,n);
  c=mixc(c,C.grass2,noise2(x*0.03+4,s*0.03)*.6);          // meadow mottling
  c=mixc(c,C.dry,smooth(.6,.85,n2)*.45);                    // dry grass patches
  c=mixc(c,C.forest,smooth(.45,.75,n2)*.8*(1-smooth(230,360,h))); // forest tint only below treeline
  c=mixc(c,C.lush,smooth(310,200,d)*.55);                   // riparian green
  c=mixc(c,mixc(C.sand,C.gravel,n),smooth(212,176,d)*.8);   // gravel shore
  c=mixc(c,C.wet,smooth(186,163,d)*.7);                     // wet soil at waterline
  c=mixc(c,C.bed,smooth(165,130,d)*.85);                    // submerged bed
  const rockK=smooth(280,460,h);
  c=mixc(c,mixc(C.rock,C.rock2,n),rockK);
  c=scalec(c,1+Math.sin(h*.055+n*3)*.07*rockK); // strata bands
  c=mixc(c,C.snow,smooth(580,760,h+n*110));
  return scalec(c,.84+n*.3);
 };
 const nx=Math.round((X1-X0)/DX),ns=Math.round((S1-S0)/DS);
 const H=[],COL=[];
 for(let j=0;j<=ns;j++){H.push([]);COL.push([]);
  for(let i=0;i<=nx;i++){const x=X0+i*DX,z=-(S0+j*DS),h=terrainH(x,z);
   H[j].push(h);COL[j].push(colAt(x,z,h));}}
 const norAt=(i,j)=>{
  const xm=H[j][Math.max(0,i-1)],xp=H[j][Math.min(nx,i+1)];
  const zm=H[Math.max(0,j-1)][i],zp=H[Math.min(ns,j+1)][i];
  return norm([-(xp-xm)/(2*DX),1,(zp-zm)/(2*DS)]);};
 for(let j=0;j<ns;j++)for(let i=0;i<nx;i++){
  const x=X0+i*DX,z0=-(S0+j*DS),z1=-(S0+(j+1)*DS);
  g.quadC([x,H[j][i],z0],[x+DX,H[j][i+1],z0],[x+DX,H[j+1][i+1],z1],[x,H[j+1][i],z1],
   [COL[j][i],COL[j][i+1],COL[j+1][i+1],COL[j+1][i]],
   [norAt(i,j),norAt(i+1,j),norAt(i+1,j+1),norAt(i,j+1)]);
 }
 return g;
}
function waterGeo(){
 // Cross-river gradient strips, wider than the channel: the outer strips
 // slide under the bank, so the visible shoreline is the bank crossing
 // the water plane. Deep centre -> shallow turquoise -> pale foam edge.
 const g=new Geo();
 const offs=[-195,-172,-150,-110,-55,0,55,110,150,172,195];
 const cols=[C.foam,C.foam,C.shallow,hex('#17647c'),C.water2,C.water,
             C.water2,hex('#17647c'),C.shallow,C.foam,C.foam];
 for(let s=-6500;s<17500;s+=25){ // river runs on to the horizon both ways
  const x0=riverX(s),x1=riverX(s+25);
  const vary=.92+noise2(s*0.008,3)*.16;
  for(let k=0;k<offs.length-1;k++){
   const ca=scalec(cols[k],vary),cb=scalec(cols[k+1],vary);
   g.quadC([x0+offs[k],4.4,-s],[x0+offs[k+1],4.4,-s],
           [x1+offs[k+1],4.4,-(s+25)],[x1+offs[k],4.4,-(s+25)],
           [ca,cb,cb,ca],[[0,1,0],[0,1,0],[0,1,0],[0,1,0]]);
  }
 }
 return g;
}
// Far horizon skirt: coarse mountain ranges continuing past the detailed
// terrain on every side (it used to end in a 1600 m cliff wall at |x|=1500
// and at both course ends, visible as a hard horizon seam when banking).
// Inside the detailed bounds it is sunk below the real terrain; outside it
// rolls on as hazy ranges and the valley/river continue to the horizon.
function farGeo(){
 const g=new Geo(),X0=-9500,X1=9500,DX=380,S0=-6500,S1=17500,DS=380;
 const hAt=(x,s)=>{
  const d=Math.abs(x-riverX(s));
  const inner=Math.min(terrainH(x,-s),1750);
  const peaks=1020+noise2(x*0.00045+31,s*0.00045)*780+noise2(x*0.0016,s*0.0016)*330;
  let h=lerp(inner,peaks,smooth(1500,3600,d));
  const endK=Math.max(smooth(11800,15600,s),smooth(-900,-4300,s));
  h=lerp(h,Math.max(h,620+noise2(x*0.0008+7,s*0.0008)*850),endK*smooth(260,1500,d));
  const inK=(1-smooth(1360,1520,Math.abs(x)))*smooth(-640,-470,s)*(1-smooth(11270,11430,s));
  return h-46*inK;
 };
 const colAt=(x,s,h)=>{
  const d=Math.abs(x-riverX(s)),n=noise2(x*0.002+7,s*0.002);
  let c=mixc(C.grass,C.grass2,n);c=mixc(c,C.forest,(1-smooth(230,380,h))*.8);
  c=mixc(c,C.meadow,smooth(420,240,d)*.7);
  c=mixc(c,mixc(C.rock,C.rock2,n),smooth(300,620,h));
  c=mixc(c,C.snow,smooth(900,1350,h+n*260));
  return scalec(c,.9+n*.18);
 };
 const nx=Math.round((X1-X0)/DX),ns=Math.round((S1-S0)/DS),H=[],COL=[];
 for(let j=0;j<=ns;j++){H.push([]);COL.push([]);
  for(let i=0;i<=nx;i++){const x=X0+i*DX,s=S0+j*DS,h=hAt(x,s);
   H[j].push(h);COL[j].push(colAt(x,s,h));}}
 const norAt=(i,j)=>{
  const xm=H[j][Math.max(0,i-1)],xp=H[j][Math.min(nx,i+1)];
  const zm=H[Math.max(0,j-1)][i],zp=H[Math.min(ns,j+1)][i];
  return norm([-(xp-xm)/(2*DX),1,(zp-zm)/(2*DS)]);};
 for(let j=0;j<ns;j++)for(let i=0;i<nx;i++){
  const x=X0+i*DX,z0=-(S0+j*DS),z1=-(S0+(j+1)*DS);
  g.quadC([x,H[j][i],z0],[x+DX,H[j][i+1],z0],[x+DX,H[j+1][i+1],z1],[x,H[j+1][i],z1],
   [COL[j][i],COL[j][i+1],COL[j+1][i+1],COL[j+1][i]],
   [norAt(i,j),norAt(i+1,j),norAt(i+1,j+1),norAt(i,j+1)]);
 }
 return g;
}
// Dense instanced forest on both canyon walls. Jittered grid:
// ~6.2 m spacing in the main band (crowns 10-18 m across, so crowns
// overlap with ~1 m or less visible gap), widening with distance /
// altitude where fog and the terrain forest shading take over.
export function generateCanyonTrees(){
 const trees=[],R=rng(20261220);
 const gateClear=(x,s,top)=>{for(const g of GATES)
  if(Math.abs(s-g.s)<85&&Math.hypot(x-g.x,top-g.y)<95)return false;return true;};
 for(let s=-350;s<COURSE+550;s+=6.2){
  for(const side of[-1,1]){
   let d=118+R()*4;
   while(d<1520){
    const step=d<545?6.2:d<905?11.5:d<1220?17:26;
    const ss=s+(R()-.5)*4.6,dd=d+(R()-.5)*step*.72;
    d+=step;
    const x=riverX(ss)+side*dd,z=-ss,h=terrainH(x,z);
    const treeLine=282+(noise2(ss*.0016,side*5.1)-.5)*76; // ~244-320 m, wandering
    if(h<8||h>treeLine+42||nearStation(x,ss))continue; // NEVER on snow/rock peaks
    // natural forest edge: the treeline centre wanders with two noise
    // octaves and density fades across ~140 m, so fingers of trees
    // reach toward the meadow and bays of grass cut into the forest --
    // no straight/rectangular boundary anywhere
    const edge=212+(noise2(ss*.0022,side*7.3)-.5)*230+(noise2(ss*.009,side*2.9)-.5)*70;
    const edgeP=smooth(edge-105,edge+105,dd);
    if(R()>edgeP)continue;
    const outer=1330+(noise2(ss*.0013,side*11.1)-.5)*360;
    if(R()>1-smooth(outer-160,outer+190,dd))continue;
    if(R()>1-smooth(treeLine-80,treeLine+42,h))continue; // fade to bare rock/snow above treeline
    if(noise2(ss*.00085,side*3.7+dd*.00075)<.10)continue; // small clearings
    // bridge footprint: no tree through a deck/tower/cable
    // bridge/village clearings with noise-warped, feathered rims
    let clearP=1;
    for(const b of BRIDGES){
     const bd=Math.hypot((ss-b.s)/46,Math.max(0,dd-560)/150)
       +(noise2(ss*.01,dd*.01)-.5)*.55;
     clearP=Math.min(clearP,smooth(.72,1.25,bd));}
    if(side>0){
     const vd=Math.hypot((ss-2020)/330,(dd-445)/235)
       +(noise2(ss*.004,dd*.004+9)-.5)*.5;
     clearP=Math.min(clearP,smooth(.78,1.22,vd));}
    if(R()>clearP)continue;
    const slope=Math.abs(terrainH(x+14,z)-h)+Math.abs(terrainH(x,z+14)-h);
    if(slope>72)continue; // no trees clinging to cliff faces
    const scale=(.72+R()*.72)*(.62+.38*Math.min(edgeP,clearP)); // edge trees smaller
    const top=h+30*scale;
    if(!gateClear(x,ss,top))continue;
    let kind=R();if(kind>.86&&h>215)kind=.5;          // broadleaf only low down
    trees.push({x,s:ss,y:h-.6,scale,rot:R()*6.283,tint:.70+R()*.58,kind});
   }
  }
 }
 return trees;
}
function detailGeo(){
 const chunks=Array.from({length:7},()=>new Geo());
 const pick=s=>chunks[clamp(Math.floor((s+500)/1800),0,6)];
 let g=chunks[0];const R=rng(20261221);
 // rocks: LAND ONLY. The old placement (120 m from centre, valley floor
 // below the waterline) plus 90 in-river boulders read as rocks floating
 // in the sea. Now: >=215 m from centre, ground well above water, sunk in.
 for(let i=0;i<260;i++){const s=R()*COURSE;g=pick(s);const x=riverX(s)+(R()<.5?-1:1)*(215+R()*520),z=-s,h=terrainH(x,z);
  if(h<10||h>380||nearStation(x,s))continue;const r=2+R()*6;
  g.sphere(x,h+r*.16,z,r,r*.7,r,mixc(C.rock,C.rock2,R()),7,5);
  WORLD_COLLIDERS.push({x,s,r:r+2,top:h+r*.9,label:'ROCK STRIKE!'});}
 // grass tufts + riparian bushes on the meadow/bank (land only, h>7)
 let tufts=0;
 for(let i=0;i<9000&&tufts<2600;i++){const s=-150+R()*(COURSE+400),
   x=riverX(s)+(R()<.5?-1:1)*(196+Math.pow(R(),1.5)*430),z=-s,h=terrainH(x,z);
  if(h<7.5||h>110||nearStation(x,s))continue;g=pick(s);
  const sc=.7+R()*1.1;
  g.cone(x,h-.4,z,2.4*sc,5.5*sc,mixc(C.grass2,C.lush,R()),5);
  g.cone(x+1.6*sc,h-.4,z+1.1*sc,1.7*sc,4.2*sc,mixc(C.meadow,C.dry,R()*.7),5);
  tufts++;}
 for(let i=0;i<700;i++){const s=R()*COURSE,
   x=riverX(s)+(R()<.5?-1:1)*(205+R()*420),z=-s,h=terrainH(x,z);
  if(h<8||h>170||nearStation(x,s))continue;g=pick(s);const r=3+R()*4.5;
  g.sphere(x,h+r*.32,z,r,r*.55,r,mixc(C.lush,C.pine2,R()),8,5);}
 return chunks;
}
function bridgeGeo(s,scale=1){
 const g=new Geo(),lamps=new Geo(),xc=riverX(s),z=-s,deckY=92*scale,half=560*scale;
 const conc=hex('#6a7076'),concD=hex('#4c5257'),steel=scalec(C.bridgeD,.82);
 // --- deck structure: slab, edge girders, under-deck truss
 g.box(xc,deckY,z,half,5.5,17,C.deck);
 for(const dz of[-15.8,15.8])g.box(xc,deckY-1.5,z+dz,half,4.2,1.7,C.bridgeD); // edge girders
 for(const dz of[-8,8])g.box(xc,deckY-8.5,z+dz,half,2.2,1.4,steel);          // longitudinal beams
 for(let x=-half+20;x<half;x+=40){                                            // floor beams + truss diagonals
  g.box(xc+x,deckY-7.5,z,1.3,2.6,15.5,steel);
  for(const dz of[-13.5,13.5]){
   g.strut([xc+x,deckY-4.5,z+dz],[xc+x+40,deckY-13,z+dz],1.05,steel,5);
   g.strut([xc+x,deckY-13,z+dz],[xc+x+40,deckY-4.5,z+dz],1.05,steel,5);}}
 for(const dz of[-13.5,13.5])g.box(xc,deckY-13.4,z+dz,half,1.3,1.3,steel);   // truss bottom chords
 // --- road surface: carriageway, sidewalks, markings, joints
 g.box(xc,deckY+5.15,z,half,0.55,12.5,C.road);
 for(const dz of[-14.6,14.6])g.box(xc,deckY+5.5,z+dz,half,0.5,2.1,hex('#8b9299')); // sidewalks
 for(const dz of[-11.6,11.6])g.box(xc,deckY+5.78,z+dz,half,.12,.45,C.white);        // edge lines
 for(let x=-half+24;x<half;x+=48)for(const dz of[-6.2,0,6.2])
  g.box(xc+x,deckY+5.78,z+dz,dz===0?8:5.5,.12,.65,dz===0?hex('#e8c85a'):C.white);   // lane dashes
 for(let x=-half+80;x<half;x+=80)g.box(xc+x,deckY+5.8,z,.7,.14,12.5,hex('#2c3036')); // expansion joints
 // --- railings: posts + double rail both sides
 for(const dz of[-16.3,16.3]){
  g.box(xc,deckY+9.3,z+dz,half,.38,.38,scalec(C.bridge,1.12));
  g.box(xc,deckY+7.7,z+dz,half,.3,.3,C.bridgeD);
  for(let x=-half+10;x<half;x+=20)g.box(xc+x,deckY+7.4,z+dz,.42,1.95,.42,C.bridgeD);}
 // --- towers: tapered stacked legs, panel grooves, cross beams, X-braces
 const towerX=[xc-270*scale,xc+270*scale],topY=deckY+118*scale;
 for(const tx of towerX){
  for(const dz of[-11,11]){
   const segN=4,baseY=deckY-40*scale;
   for(let i=0;i<segN;i++){const y0=baseY+(topY-baseY)*i/segN,y1=baseY+(topY-baseY)*(i+1)/segN;
    const hx=lerp(10.5,7.6,i/(segN-1)),hz=lerp(7.6,5.8,i/(segN-1));
    g.box(tx,(y0+y1)/2,z+dz,hx,(y1-y0)/2+.4,hz,i%2?scalec(C.bridge,.94):C.bridge);}
   for(const fx of[-1,1])g.box(tx+fx*8.6,(deckY+topY)/2,z+dz,.7,(topY-deckY)/2,1.1,C.bridgeD); // face grooves
   g.box(tx,deckY-44*scale,z+dz,13,5,10,concD);}                            // tower footing
  for(const fy of[.16,.48,.8]){const y=deckY+(topY-deckY)*fy;                // cross beams
   g.box(tx,y,z,7.6,4.2,15.5,fy>.7?C.bridge:C.bridgeD);}
  const yA=deckY+8,yB=deckY+(topY-deckY)*.44,yC=topY-14;                      // X-braces between legs
  for(const[ya,yb]of[[yA,yB],[yB,yC]]){
   g.strut([tx,ya,z-11],[tx,yb,z+11],1.7,C.bridgeD,6);
   g.strut([tx,ya,z+11],[tx,yb,z-11],1.7,C.bridgeD,6);}
  g.box(tx,topY+1.5,z,8.6,3.2,16.5,C.bridgeD);                               // saddle cap
  lamps.sphere(tx,topY+7,z,3.2,3.2,3.2,C.lamp,8,5);                          // aviation beacon
  g.sphere(tx,topY+7,z,1.5,1.5,1.5,C.red,7,5);
 }
 // --- main cables + suspenders with clamps, both sides
 for(const dz of[-13,13]){
  const pts=[];
  for(let i=0;i<=48;i++){const t=i/48,x=xc-half+2*half*t;let y;
   if(x<towerX[0])y=lerp(deckY+7,topY+2,smooth(0,1,(x-(xc-half))/(towerX[0]-(xc-half))));
   else if(x>towerX[1])y=lerp(topY+2,deckY+7,smooth(0,1,(x-towerX[1])/((xc+half)-towerX[1])));
   else{const u=(x-towerX[0])/(towerX[1]-towerX[0]);y=topY+2-(topY-deckY-14)*4*u*(1-u);}
   pts.push([x,y,z+dz]);}
  for(let i=0;i<pts.length-1;i++)g.strut(pts[i],pts[i+1],1.9,C.bridgeD,6);
  for(let i=1;i<pts.length-1;i++){
   if(pts[i][1]>deckY+13){
    g.strut(pts[i],[pts[i][0],deckY+6,z+dz],.48,scalec(C.bridgeD,1.3),4);    // suspender
    g.sphere(pts[i][0],pts[i][1],z+dz,2.3,2.3,2.3,steel,7,5);               // cable band
    g.box(pts[i][0],deckY+6.4,z+dz,1.5,1.1,1.5,steel);}}                     // deck clamp
 }
 // --- anchorages at both ends
 for(const e of[-1,1]){const ax=xc+e*(half+16);
  g.box(ax,deckY-16,z,26,24,19,conc);
  g.box(ax,deckY+9,z,20,3,16,concD);
  for(const dz of[-13,13])g.strut([xc+e*half,deckY+7,z+dz],[ax,deckY+4,z+dz],1.7,C.bridgeD,5);}
 // --- piers: twin columns, crossbeam, footing, foam where in the river
 for(const px of[-430,-140,140,430]){const X=xc+px*scale;
  for(const dz of[-9,9]){
   g.box(X,(deckY-16)/2,z+dz,7.5,(deckY-4)/2,5.5,conc);
   g.box(X,deckY-18,z+dz,9,4,7,concD);}
  g.box(X,deckY-15,z,9.5,4.5,15,concD);                                      // pier crossbeam
  g.box(X,1,z,15,4.5,16,concD);                                              // footing
  if(Math.abs(X-riverX(s))<210)g.ring(X,4.55,z,17,30,C.foam,26);}
 // --- lamps: edge light strips, posts with arms, navigation lights
 for(const dz of[-16.9,16.9])lamps.box(xc,deckY+4.4,z+dz,half,.8,.8,C.lamp);
 for(let x=-half+40;x<half;x+=80)for(const dz of[-14.8,14.8]){
  g.box(xc+x,deckY+10.5,z+dz,.5,5,.5,C.bridgeD);
  g.strut([xc+x,deckY+15.2,z+dz],[xc+x,deckY+16.2,z+dz*.72],.42,C.bridgeD,4);
  lamps.sphere(xc+x,deckY+16,z+dz*.72,2.5,2.1,2.5,C.lamp,7,5);}
 lamps.sphere(xc,deckY-16.5,z,2.4,2.4,2.4,C.lamp,7,5);                       // channel light
 g.sphere(xc-24,deckY-16.5,z,1.7,1.7,1.7,C.red,7,5);
 g.sphere(xc+24,deckY-16.5,z,1.7,1.7,1.7,hex('#2e8b6e'),7,5);
 return{g,lamps};
}
function propsGeo(){
 const g=new Geo(),R=rng(777);
 // lighthouse on a rock in the river (like the reference)
 const ls=1420,lx=riverX(ls)+40;
 g.sphere(lx,2,-ls,17,7,17,C.rock,9,5);
 g.ring(lx,4.55,-ls,15,27,C.foam,30); // foam collar so the islet sits in the water
 g.tube(lx,6,-ls,'y',[[0,6],[16,4.6],[30,3.8]],C.white,10);
 g.tube(lx,6,-ls,'y',[[9,5.4],[15,4.9]],C.red,10);
 g.tube(lx,36,-ls,'y',[[0,4.4],[5,3]],C.red,10);
 g.sphere(lx,39,-ls,2.6,2.6,2.6,C.lamp,8,6);
 WORLD_COLLIDERS.push({x:lx,s:ls,r:9,top:44,label:'LIGHTHOUSE!'});
 // channel buoys
 for(let s=400;s<COURSE;s+=620){const x=riverX(s)+(R()-.5)*120;
  g.ring(x,4.55,-s,3,7.5,C.foam,18);
  g.cone(x,2,-s,3.4,7,s%1240<620?C.red:hex('#2e8b6e'),8);
  g.sphere(x,10.5,-s,1.2,1.2,1.2,C.lamp,7,5);}
 // village on the east bank near first bridge: gabled houses with stone
 // foundations, timber trim, lit windows, porches, fences and woodpiles
 const vs=2050,trim=hex('#5d4630'),stone=hex('#7a7d7c'),winC=hex('#ffd9a0');
 const roof=(x,y,z,hw,hd,rh,col,wall,alongZ)=>{
  const ov=1.6;
  if(alongZ){ // ridge runs along z, gables face +-z
   g.quad([x-hw-ov,y,z-hd-ov],[x,y+rh,z-hd-ov],[x,y+rh,z+hd+ov],[x-hw-ov,y,z+hd+ov],col);
   g.quad([x,y+rh,z-hd-ov],[x+hw+ov,y,z-hd-ov],[x+hw+ov,y,z+hd+ov],[x,y+rh,z+hd+ov],scalec(col,.88));
   g.tri([x-hw,y,z-hd],[x+hw,y,z-hd],[x,y+rh-.4,z-hd],wall);
   g.tri([x+hw,y,z+hd],[x-hw,y,z+hd],[x,y+rh-.4,z+hd],scalec(wall,.92));
   g.box(x,y+rh+.3,z,.7,.55,hd+ov,scalec(col,.7));
  }else{ // ridge runs along x, gables face +-x
   g.quad([x-hw-ov,y+rh,z],[x-hw-ov,y,z-hd-ov],[x+hw+ov,y,z-hd-ov],[x+hw+ov,y+rh,z],col);
   g.quad([x-hw-ov,y,z+hd+ov],[x-hw-ov,y+rh,z],[x+hw+ov,y+rh,z],[x+hw+ov,y,z+hd+ov],scalec(col,.88));
   g.tri([x-hw,y,z+hd],[x-hw,y,z-hd],[x-hw,y+rh-.4,z],wall);
   g.tri([x+hw,y,z-hd],[x+hw,y,z+hd],[x+hw,y+rh-.4,z],scalec(wall,.92));
   g.box(x,y+rh+.3,z,hw+ov,.55,.7,scalec(col,.7));
  }};
 for(let i=0;i<26;i++){const s=vs+(R()-.5)*420,x=riverX(s)+300+R()*260,z=-s,h=terrainH(x,z);
  if(h>160||nearStation(x,s))continue;const w=11+R()*12,d=11+R()*12,hh=8+R()*9,hw=w/2,hd=d/2;
  const wall=[hex('#e6ddcb'),hex('#d8c6a8'),hex('#c9d2d6'),hex('#e3c9b8')][i%4];
  const roofC=i%3?hex('#8a4a34'):hex('#5d646b'),alongZ=i%2===0;
  g.box(x,h+1,z,hw+.7,1.1,hd+.7,stone);                    // stone foundation
  g.box(x,h+hh/2+1.4,z,hw,hh/2,hd,wall);
  for(const cx of[-hw,hw])for(const cz of[-hd,hd])          // corner timbers
   g.box(x+cx,h+hh/2+1.4,z+cz,.55,hh/2,.55,trim);
  g.box(x,h+hh+1.2,z,hw+.35,.5,hd+.35,trim);                // eaves beam
  roof(x,h+hh+1.6,z,hw,hd,5.5+R()*4,roofC,wall,alongZ);
  const chx=x+hw*.45,chz=z-hd*.3,chy=h+hh+6.5;
  g.box(chx,chy,chz,1.3,3.6,1.3,C.rock);                    // chimney + cap
  g.box(chx,chy+3.8,chz,1.7,.45,1.7,stone);
  // door + porch on the river-facing (-x) side, windows on both long sides
  g.box(x-hw-.25,h+4.6,z,0.28,3.4,1.7,trim);
  g.box(x-hw-2.2,h+8.6,z,2.4,.4,3.4,roofC);
  for(const pz of[-3,3])g.box(x-hw-4.2,h+4.2,z+pz,.4,4.2,.4,trim);
  for(const side of[-1,1])for(let k=-1;k<=1;k++){
   if(k===0&&side<0)continue;
   const wz=z+k*hd*.55,wy=h+hh*.58+1.4;
   g.box(x+side*(hw+.18),wy,wz,.22,1.55,1.25,trim);        // frame
   g.box(x+side*(hw+.3),wy,wz,.16,1.3,1.0,winC);           // lit pane
   g.box(x+side*(hw+.34),wy,wz,.1,1.3,.16,trim);}          // mullion
  for(const side of[-1,1]){                                 // gable-end window
   const gz=z+side*(hd+.18);
   g.box(x,h+hh*.62+1.4,gz,1.15,1.45,.2,trim);
   g.box(x,h+hh*.62+1.4,gz+side*.12,.92,1.2,.14,winC);}
  // picket fence + hedge + woodpile in the yard
  const fx=x-hw-9;
  for(let fz=-hd-3;fz<=hd+3;fz+=2.6)g.box(fx,h+1.7,z+fz,.28,1.7,.28,trim);
  g.box(fx,h+2.6,z,.22,.3,hd+3.4,trim);
  g.sphere(x+hw+3.4,h+1.6,z+hd*.5,3.4,1.9,4.6,hex('#2c5a2a'),7,4);
  for(let rI=0;rI<3;rI++)for(let cI=0;cI<4-rI;cI++)
   g.strut([x+hw+1.2,h+1.1+rI*1.7,z-hd+1+cI*2.1],[x+hw+5.4,h+1.1+rI*1.7,z-hd+1+cI*2.1],.82,C.trunk,6);
  WORLD_COLLIDERS.push({x,s,r:Math.max(hw,hd)+3,top:h+hh+12,label:'BUILDING STRIKE!'});
 }
 // church: nave, steep roof, spire with cross, arched lit windows
 {const s=1980,x=riverX(s)+390,z=-s,h=terrainH(x,z);
  g.box(x,h+1.2,z,9.8,1.3,13.8,stone);
  g.box(x,h+16,z,9,16,13,C.white);
  for(const cx of[-9,9])for(const cz of[-13,13])g.box(x+cx,h+16,z+cz,.8,16,.8,hex('#c9cfd2'));
  roof(x,h+32,z,9,13,10,hex('#3f5a63'),C.white,true);
  g.box(x,h+38,z-9,4.6,7,4.6,C.white);                      // tower
  g.cone(x,h+45,z-9,6.4,17,hex('#334e57'),4);               // spire
  g.box(x,h+64.5,z-9,.32,2.6,.32,C.lamp);                   // cross
  g.box(x,h+65.2,z-9,1.5,.32,.32,C.lamp);
  g.sphere(x,h+61.5,z-9,1.5,1.5,1.5,C.lamp,7,5);
  for(const side of[-1,1])for(let k=-1;k<=1;k++){           // tall windows
   const wz=z+k*7.5;
   g.box(x+side*9.2,h+18,wz,.25,5.2,1.7,trim);
   g.box(x+side*9.35,h+18,wz,.16,4.8,1.35,winC);
   g.cone(x+side*9.35,h+22.8,wz,1.35,2.4,winC,4);}
  g.box(x,h+6,z-13.3,2.4,5,0.4,trim);                       // west door
  g.cone(x,h+11,z-13.3,2.6,3,hex('#3f5a63'),4);
  WORLD_COLLIDERS.push({x,s,r:17,top:h+68,label:'CHURCH TOWER!'});}

 // --- fire station, east (right) bank just before the first bridge:
 // red hall with three appliance doors, hose tower, helipad with a
 // parked rescue helicopter and two ladder trucks on the apron.
 {const fs=FIRE_STATION.s,cx=riverX(fs)+FIRE_STATION.dx,cz=-fs,base=15;
  const brick=hex('#a83226'),brickD=hex('#8c2a20'),cream=hex('#f0e6d4'),
   conc2=hex('#7d838a'),asph=hex('#33383f'),glass=hex('#1d303e'),
   truckR=hex('#c0271c'),yel=hex('#e8c85a');
  g.box(cx,base-3.2,cz,86,3.2,76,hex('#5d646b'));            // terraced apron skirt
  g.box(cx,base-.6,cz,84,.7,74,conc2);                       // apron slab
  g.box(cx-83,base+.15,cz,1.2,.16,72,yel);                   // apron edge line
  for(let i=0;i<5;i++)g.box(cx-96-i*13,base-1.6-i*1.5,cz-8,7,.8,11,asph); // access ramp to bank
  // main hall
  const hx=cx+24,hz=cz-10;
  g.box(hx,base+1,hz,36,1.2,32,stone);
  g.box(hx,base+16,hz,34,15,30,brick);
  g.box(hx,base+29.4,hz,34.6,1.7,30.6,cream);                // white band
  roof(hx,base+31,hz,34,30,11,hex('#3a4148'),brick,true);
  for(const dz of[-20,0,20]){                                // appliance doors (west face)
   g.box(hx-34.4,base+12,hz+dz,.55,11.5,8.6,cream);
   g.box(hx-34.9,base+12,hz+dz,.45,10.6,7.6,hex('#c8ced2'));
   for(let k=0;k<4;k++)g.box(hx-35.4,base+5.5+k*4.6,hz+dz,.22,.5,7.6,hex('#8b9299'));
   for(let k=-1;k<=1;k++)g.box(hx-35.4,base+20.6,hz+dz+k*4.6,.22,1.7,1.8,glass);}
  // FIRE sign: white band + red pixel letters on the west facade
  g.box(hx-34.7,base+26.8,hz,.4,3.4,27,cream);
  const FONT={F:['111','100','110','100','100'],I:['111','010','010','010','111'],
   R:['110','101','110','101','101'],E:['111','100','110','100','111']};
  'FIRE'.split('').forEach((ch,li)=>{const z0=hz+13.5-li*7.4;
   FONT[ch].forEach((row,ry)=>row.split('').forEach((bit,rx)=>{
    if(bit==='1')g.box(hx-35.3,base+29.2-ry*1.18,z0-rx*1.9,.3,.52,.82,truckR);}));});
  // flame emblem over the centre door
  g.cone(hx-35.6,base+22.6,hz,2.5,6.5,hex('#e86a1c'),8);
  g.cone(hx-35.7,base+23.2,hz,1.4,4.2,yel,8);
  for(const side of[-1,1])for(let k=-2;k<=2;k++){            // lit side windows
   g.box(hx+k*13,base+19,hz+side*30.3,2.6,3.4,.3,cream);
   g.box(hx+k*13,base+19,hz+side*30.55,2.1,2.9,.22,winC);}
  g.box(hx-20,base+5.5,hz+30.4,2.2,5,.4,trim);               // personnel door
  g.strut([hx-44,base,hz+34],[hx-44,base+34,hz+34],.45,hex('#9aa2a8'),6); // flag pole
  g.box(hx-44,base+31.5,hz+38.5,.25,2.6,4.4,truckR);
  // hose / training tower at the north end
  const tx=cx+52,tz=cz+42;
  g.box(tx,base+1,tz,12,1.2,12,stone);
  g.box(tx,base+32,tz,10.5,31,10.5,brickD);
  for(const y of[base+18,base+36,base+54])g.box(tx,y,tz,11.1,1.5,11.1,cream);
  for(let k=0;k<5;k++){g.box(tx-10.8,base+11+k*12,tz,.35,3.6,2.4,winC);
   g.box(tx,base+11+k*12,tz-10.8,2.4,3.6,.35,winC);}
  g.box(tx,base+64,tz,12.4,1.6,12.4,conc2);                  // balcony slab
  g.cone(tx,base+65.5,tz,15.5,14,hex('#33424e'),4);          // pyramid cap
  g.sphere(tx,base+82,tz,2.2,2.2,2.2,C.lamp,8,6);            // beacon
  g.sphere(tx,base+82,tz,1.1,1.1,1.1,C.red,7,5);
  // helipad + parked rescue helicopter (west apron, facing the river)
  const px=cx-50,pz=cz+40;
  g.tube(px,base,pz,'y',[[0,25],[.7,25]],asph,30);
  g.ring(px,base+.85,pz,19.5,22,C.white,38);
  g.box(px-4.5,base+.95,pz,1.5,.18,9,C.white);               // H marking
  g.box(px+4.5,base+.95,pz,1.5,.18,9,C.white);
  g.box(px,base+.95,pz,4.5,.18,1.5,C.white);
  const hy=base+7.5;
  g.sphere(px,hy,pz,11.5,5.6,5.2,truckR,12,7);               // fuselage
  g.sphere(px-7.5,hy+.6,pz,5.6,4.7,4.5,glass,10,6);          // cockpit glass
  g.box(px,hy-1.2,pz,11.8,1.5,5.45,cream);                   // cheatline
  g.strut([px+9,hy+1,pz],[px+31,hy+3.4,pz],1.7,truckR,7);    // tail boom
  g.box(px+32,hy+6.5,pz,1.1,5.4,.55,truckR);                 // tail fin
  g.box(px+32.8,hy+6.5,pz,.35,7.5,1.1,hex('#2c3138'));       // tail rotor
  g.box(px+32.8,hy+6.5,pz,.35,1.1,7.5,hex('#2c3138'));
  g.box(px,hy+6.4,pz,1.4,1.6,1.4,hex('#2c3138'));            // rotor mast
  g.box(px,hy+7.6,pz,27,.38,1.9,hex('#2c3138'));             // main rotor blades
  g.box(px,hy+7.6,pz,1.9,.38,27,hex('#2c3138'));
  for(const dz of[-4.6,4.6]){                                // skids
   g.tube(px,base+1.7,pz+dz,'x',[[-11,0.55],[11,0.55]],hex('#9aa2a8'),7);
   g.strut([px-6,base+2,pz+dz],[px-4,hy-4.4,pz+dz*.7],.5,hex('#9aa2a8'),5);
   g.strut([px+6,base+2,pz+dz],[px+4,hy-4.4,pz+dz*.7],.5,hex('#9aa2a8'),5);}
  // two ladder trucks in front of the appliance doors, facing west
  const truck=(ux,uz)=>{
   g.box(ux,base+5.2,uz,13.5,4.1,5.1,truckR);                // body
   g.box(ux,base+5.2,uz,13.7,1.3,5.3,cream);                 // stripe
   g.box(ux-16.5,base+4.7,uz,4.6,3.7,4.9,truckR);           // cab
   g.box(ux-20.9,base+6,uz,.5,2.5,4.2,glass);               // windshield
   g.box(ux-16.5,base+8.9,uz,3.6,.8,4.4,hex('#2c3138'));    // light bar
   g.sphere(ux-16.5,base+9.8,uz-1.6,1.1,1.1,1.1,C.red,7,5);
   g.sphere(ux-16.5,base+9.8,uz+1.6,1.1,1.1,1.1,hex('#3a7bd5'),7,5);
   for(const dz of[-1.7,1.7])g.box(ux+1,base+10.3,uz+dz,15,.42,.42,hex('#c8ced2')); // ladder rails
   for(let k=0;k<8;k++)g.box(ux-5.5+k*1.9,base+10.3,uz,.4,.36,1.9,hex('#c8ced2'));
   for(const wx of[-15.5,7.5])for(const dz of[-5.15,5.15])
    g.tube(ux+wx,base+2.7,uz+dz,'z',[[-.8,2.7],[.8,2.7]],hex('#20262c'),12);
   g.box(ux+13.8,base+5.6,uz,.5,3.4,4.6,hex('#8b9299'));};   // rear panel
  truck(cx-38,cz-32);truck(cx-38,cz+2);
  for(let i=0;i<6;i++)g.cone(cx-72,base,cz-44+i*15,1.7,4.2,hex('#e86a1c'),8); // cones
  g.tube(cx+66,base+5,cz-34,'z',[[-13,5],[13,5]],hex('#c8ced2'),14);          // water tank
  for(const dz of[-9,9])g.box(cx+66,base+1.6,cz-34+dz,4,1.8,2.4,conc2);
  for(let i=0;i<7;i++){const lx=cx-78,lz=cz-60+i*20;          // apron lamps
   g.box(lx,base+7,lz,.45,7,.45,hex('#4c5257'));
   g.sphere(lx,base+14.6,lz,1.7,1.7,1.7,C.lamp,8,6);}
  WORLD_COLLIDERS.push({x:hx,s:fs+10,r:42,top:base+43,label:'FIRE STATION!'});
  WORLD_COLLIDERS.push({x:tx,s:fs-42,r:16,top:base+84,label:'HOSE TOWER!'});
  WORLD_COLLIDERS.push({x:px,s:fs-40,r:17,top:base+16,label:'RESCUE HELICOPTER!'});
 }
 // finish arch only. (The old green start gantry at s=180 sat 280 m in
 // front of the spawn and read as an unknown gate blocking the view.)
 const arch=(s,col)=>{const xc=riverX(s),dark=scalec(col,.62);
  for(const dx of[-120,120]){ // twin-leg pylons with cross braces + footing
   for(const dz of[-7,7])g.box(xc+dx,90,-s+dz,4.4,90,4.4,col);
   for(let y=26;y<170;y+=36){g.box(xc+dx,y,-s,3.6,3,10.5,dark);
    g.strut([xc+dx,y-16,-s-7],[xc+dx,y+16,-s+7],1.5,dark,5);
    g.strut([xc+dx,y-16,-s+7],[xc+dx,y+16,-s-7],1.5,dark,5);}
   g.box(xc+dx,4,-s,13,5,14,hex('#4c5257'));
   g.sphere(xc+dx,188,-s,3.4,3.4,3.4,C.lamp,8,5);}
  g.box(xc,182,-s,126,6.5,6,col);                    // top beam
  g.box(xc,171,-s,126,2.6,4.4,dark);                 // lower chord
  for(let x=-112;x<=112;x+=16){                      // truss diagonals + chequer band
   g.strut([xc+x,172,-s],[xc+x+16,181,-s],1.3,dark,5);
   g.box(xc+x+8,176.5,-s-3.6,7.6,3.4,.8,(x/16)%2?hex('#20262c'):C.white);}
  for(let x=-100;x<=100;x+=25)g.sphere(xc+x,166,-s,2.2,2.2,2.2,C.lamp,7,5);};
 arch(FINISH_S,hex('#e8862a'));
 for(const dx of[-120,120])WORLD_COLLIDERS.push(
  {x:riverX(FINISH_S)+dx,s:FINISH_S,r:13,top:192,label:'FINISH PYLON!'});
 return g;
}
function cloudGeo(){
 // Three layers: cauliflower cumulus (flat shaded base, bright domed top),
 // mid scattered puffs, high thin cirrus wisps. Vertex colour encodes
 // height in the cloud so the shader can shade base shadow -> silver top.
 const g=new Geo(),R=rng(4242);
 const top=hex('#ffffff'),mid=hex('#f2f6fa'),base=hex('#b9c9d8');
 const puff=(x,y,z,rx,ry,rz,k)=>{ // k: 0 base .. 1 top
  g.sphere(x,y,z,rx,ry,rz,mixc(base,mixc(mid,top,k),k),11,7);};
 for(let i=0;i<34;i++){ // cumulus banks flanking the canyon
  const s=-400+R()*(COURSE+1600),side=R()<.5?-1:1;
  const x=riverX(s)+side*(750+R()*1500),y=1020+R()*280,z=-s,sc=.8+R()*.9;
  const n=6+(R()*5|0);
  for(let j=0;j<n;j++){const t=n===1?.5:j/(n-1),arc=Math.sin(t*Math.PI);
   puff(x+(t-.5)*300*sc+(R()-.5)*40,y+arc*54*sc+(R()-.5)*14,z+(R()-.5)*110*sc,
    (50+arc*42+R()*24)*sc,(36+arc*34+R()*14)*sc,(40+R()*26)*sc,.25+arc*.7);}
  // flat shadowed base slab under each bank
  puff(x,y-20*sc,z,132*sc,24*sc,68*sc,.08);
  puff(x+(R()-.5)*90*sc,y-8*sc,z+(R()-.5)*60*sc,92*sc,24*sc,54*sc,.2);}
 for(let i=0;i<26;i++){ // mid-level scattered puffs over the valley
  const s=-300+R()*(COURSE+1200),x=riverX(s)+(R()-.5)*2400,y=1180+R()*320,z=-s;
  const n=3+(R()*3|0);
  for(let j=0;j<n;j++)puff(x+(j-n/2)*58+(R()-.5)*24,y+(R()-.5)*20,z+(R()-.5)*64,
   44+R()*36,30+R()*16,32+R()*20,.45+R()*.5);}
 for(let i=0;i<22;i++){ // cirrus: long thin streaks high up
  const s=-600+R()*(COURSE+2400),x=riverX(s)+(R()-.5)*3600,y=1650+R()*420,z=-s;
  const len=260+R()*420,drift=(R()-.5)*160;
  for(let j=0;j<5;j++){const t=j/4;
   puff(x+(t-.5)*len,y+Math.sin(t*3.1)*10,z+drift*(t-.5),
    len*.16,5.5+R()*4,20+R()*16,.82+R()*.18);}}
 return g;
}
// Gate ring: segmented emissive torus (alternating bright/dim panels so
// rotation/scale reads at distance), inner guide ring, outer hairline,
// radial ticks, cardinal beacons and a top chevron. Vertex colours are
// greys; the draw tint supplies orange (next) / cyan (upcoming) / green.
function ringGeo(r,supply=false){
 const g=new Geo(),W=hex('#ffffff');
 const seg=72,tube=12,tr=supply?3.1:3.5;
 const pt=(i,j,R,tt)=>{const a=i/seg*Math.PI*2,b=j/tube*Math.PI*2,rr=R+Math.cos(b)*tt;
  return[Math.cos(a)*rr,Math.sin(a)*rr,Math.sin(b)*tt]};
 for(let i=0;i<seg;i++)for(let j=0;j<tube;j++){
  const panel=Math.floor(i/3)%2?.52:1.18;                       // 24 panels
  const shade=panel*(.78+.38*Math.cos(j/tube*Math.PI*2));       // tube roundness
  g.quad(pt(i,j,r,tr),pt(i+1,j,r,tr),pt(i+1,j+1,r,tr),pt(i,j+1,r,tr),scalec(W,shade));}
 g.torus(0,0,0,r-10.5,1.05,scalec(W,.85),56,6);                 // inner guide ring
 g.torus(0,0,0,r+7.5,.65,scalec(W,.42),56,5);                   // outer hairline
 for(let i=0;i<12;i++){const a=i/12*Math.PI*2,card=i%3===0;     // radial ticks
  const d=[Math.cos(a),Math.sin(a)];
  g.strut([d[0]*(r-8.5),d[1]*(r-8.5),0],[d[0]*(r+8.5),d[1]*(r+8.5),0],
   card?1.7:.95,scalec(W,card?1.25:.8),6);
  if(card)g.sphere(d[0]*r,d[1]*r,0,4.6,4.6,3.6,scalec(W,1.35),9,6);} // cardinal beacons
 for(let i=0;i<8;i++){const a=(i+.5)/8*Math.PI*2;               // joint collars
  g.sphere(Math.cos(a)*r,Math.sin(a)*r,0,4.4,4.4,4.1,scalec(W,.62),8,6);}
 // top chevron marker (points up, reads as "this way through")
 g.strut([-10,r+9,0],[0,r+19,0],1.8,scalec(W,1.3),6);
 g.strut([10,r+9,0],[0,r+19,0],1.8,scalec(W,1.3),6);
 if(supply){ // fuel cross inside the top of the ring
  g.box(0,r-20,0,2.2,9,2.2,scalec(W,1.2));
  g.box(0,r-20,0,9,2.2,2.2,scalec(W,1.2));}
 return g;
}
// Fire helicopter (nose -Z): body, spinning main rotor, Bambi bucket on
// a cable, falling-water cone and scoop splash ring.
function heliMeshes(gl){
 const red=hex('#c0271c'),cream=hex('#f0e6d4'),dark=hex('#2c3138'),
  glass=hex('#1d303e'),steel=hex('#9aa2a8');
 const b=new Geo();
 b.sphere(0,0,0,5.6,3.4,11,red,12,7);
 b.sphere(0,.7,-7.5,4.4,2.9,4.6,glass,10,6);
 b.box(0,-.9,0,5.75,1.1,10.6,cream);
 b.strut([0,1.2,9],[0,3.2,30],1.35,red,7);
 b.box(0,6.2,31.5,.8,4.6,2.6,red);
 b.box(.9,6.2,31.5,.3,6.8,1.1,dark);
 b.box(.9,6.2,31.5,.3,1.1,6.8,dark);
 b.box(0,3.9,-1,1.2,1.5,1.2,dark);                 // rotor mast
 for(const dx of[-4.4,4.4]){
  b.tube(dx,-5.4,0,'z',[[-9,.5],[9,.5]],steel,7);  // skids
  b.strut([dx,-5.2,-5.5],[dx*.72,-2.6,-3.5],.42,steel,5);
  b.strut([dx,-5.2,5.5],[dx*.72,-2.6,3.5],.42,steel,5);}
 b.sphere(0,-3.4,-6,1.5,1.1,1.5,C.lamp,8,5);       // belly light
 const r=new Geo();
 r.box(0,0,0,15.5,.32,1.15,dark);
 r.box(0,0,0,1.15,.32,15.5,dark);
 r.sphere(0,.2,0,1.5,1,1.5,steel,8,5);
 const bk=new Geo();
 bk.tube(0,0,0,'y',[[-4.6,3.1],[-1.2,4.3],[1.6,4.9]],hex('#e86a1c'),12);
 bk.tube(0,0,0,'y',[[1.6,4.9],[2.3,4.4]],hex('#8c3a10'),12);
 for(const a of[0,2.1,4.2])
  bk.strut([Math.cos(a)*4.4,1.8,Math.sin(a)*4.4],[0,7.5,0],.34,dark,4);
 const cb=new Geo();cb.tube(0,0,0,'y',[[-1,.17],[0,.17]],dark,5);
 const wc=new Geo();wc.tube(0,0,0,'y',[[-34,11],[-16,6.5],[0,2.6]],hex('#7fc4e8'),14);
 const sp=new Geo();sp.ring(0,0,0,7,15,hex('#cfe8f2'),30);
 return{body:b.build(gl),rotor:r.build(gl),bucket:bk.build(gl),
  cable:cb.build(gl),water:wc.build(gl),splash:sp.build(gl)};
}
export function buildWorld(gl){
 WORLD_COLLIDERS.length=0;
 const terrain=terrainGeo().build(gl),far=farGeo().build(gl),water=waterGeo().build(gl),
  props=propsGeo().build(gl),clouds=cloudGeo().build(gl);
 const detail=detailGeo().map((g,i)=>({s:-500+i*1800+900,mesh:g.build(gl)}));
 const forest=new Forest(gl,generateCanyonTrees(),
  t=>Math.floor((t.s+500)/500),
  k=>[riverX(k*500-250),k*500-250]);
 const bridges=BRIDGES.map(b=>{const r=bridgeGeo(b.s,b.scale);
  return{mesh:r.g.build(gl),lamps:r.lamps.build(gl)};});
 const supply=SUPPLY.map(sp=>ringGeo(sp.r,true).build(gl));
 const gates=GATES.map(gt=>ringGeo(gt.r).build(gl));
 // finish arch lamps: emissive string so the finish reads at night --
 // beam bulbs, pylon edge lights, twin top beacons, ground guide lights
 const fl=new Geo(),fx=riverX(FINISH_S),W=hex('#ffffff');
 for(let x=-120;x<=120;x+=15)fl.sphere(fx+x,182,-FINISH_S-4.5,3.1,3.1,3.1,W,9,6);
 for(let x=-105;x<=105;x+=21)fl.sphere(fx+x,166,-FINISH_S-4,2.5,2.5,2.5,W,8,5);
 for(const dx of[-120,120]){for(let y=24;y<=176;y+=19)
   fl.sphere(fx+dx,y,-FINISH_S-8.5,2.7,2.7,2.7,W,8,5);
  fl.sphere(fx+dx,193,-FINISH_S,4.6,4.6,4.6,W,10,7);}
 for(let x=-90;x<=90;x+=30)fl.sphere(fx+x,8,-FINISH_S-16,2.4,2.4,2.4,W,8,5);
 const finishLamps=fl.build(gl);
 return{terrain,far,water,forest,detail,props,clouds,bridges,gates,supply,finishLamps,heli:heliMeshes(gl)};
}
export const ENVS={
 day:{skyA:hex('#3d74b8'),skyB:hex('#c8dde9'),fog:hex('#a9c4d8'),fogD:0.00021,amb:.40,
      sun:[-.45,.75,-.5],gateNext:hex('#ff9a2a'),gate:hex('#39c2d7')},
 dusk:{skyA:hex('#3c4f8e'),skyB:hex('#f0a868'),fog:hex('#c98f6d'),fogD:0.00024,amb:.34,
      sun:[-.8,.28,-.3],gateNext:hex('#ffb02a'),gate:hex('#4ad8e8')},
 night:{skyA:hex('#0a1830'),skyB:hex('#27405e'),fog:hex('#16283e'),fogD:0.00026,amb:.3,
      sun:[-.3,.6,-.6],gateNext:hex('#ffb02a'),gate:hex('#37e0c8')},
};
