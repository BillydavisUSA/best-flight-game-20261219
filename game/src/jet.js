// K-17 Vesper jet — high-detail model built from lofted surfaces.
// Local space: nose -Z, up +Y, right wing +X. Twin engines at x=±2.05,
// nozzle plane z=14.3, y=-0.35. Returns {body, glow, flame, tris}.
// flame geometry origin sits on the nozzle plane so main.js can stretch
// it along +Z with throttle (afterburner), no smoke particles anywhere.
import{Geo,hex,scalec,mixc}from'./gl.js';

const W=hex('#eef1f4'),W2=hex('#d3dae0'),BELLY=hex('#b9c2ca'),
 OR=hex('#e85d1e'),OR2=hex('#f47b20'),ORD=hex('#c74a14'),
 DARK=hex('#22282f'),GLASS=hex('#10222e'),GLASS2=hex('#2c5a72'),
 METAL=hex('#6a7178'),METALD=hex('#3c4249'),STEEL=hex('#8b939b'),
 PANEL=hex('#9aa4ad'),RED=hex('#c62f22');

// quad with optional winding flip (for mirrored / underside surfaces)
function Q(g,a,b,c,d,col,flip){if(flip)g.quad(a,d,c,b,col);else g.quad(a,b,c,d,col);}

// Elliptical loft along Z. stations: [z, rx, ry, cy]. Colour callback
// receives (angle, stationIndex) so belly/top shading can vary.
function loft(g,stations,seg,colFn,capStart=false,capEnd=false){
 const pt=(st,a)=>[Math.cos(a)*st[1],st[3]+Math.sin(a)*st[2],st[0]];
 for(let i=0;i<stations.length-1;i++)for(let j=0;j<seg;j++){
  const a0=j/seg*Math.PI*2,a1=(j+1)/seg*Math.PI*2;
  const col=colFn((a0+a1)/2,i);
  g.quad(pt(stations[i],a0),pt(stations[i],a1),
         pt(stations[i+1],a1),pt(stations[i+1],a0),col);
 }
 const cap=(st,flip,col)=>{const ctr=[0,st[3],st[0]];
  for(let j=0;j<seg;j++){const a0=j/seg*Math.PI*2,a1=(j+1)/seg*Math.PI*2;
   if(flip)g.tri(ctr,pt(st,a0),pt(st,a1),col);else g.tri(ctr,pt(st,a1),pt(st,a0),col);}};
 if(capStart)cap(stations[0],false,colFn(0,0));
 if(capEnd)cap(stations[stations.length-1],true,colFn(0,stations.length-1));
}
// thin band around a loft at one station (panel line / cheatline ring)
function band(g,z,rx,ry,cy,width,col,seg=24){
 loft(g,[[z-width/2,rx,ry,cy],[z+width/2,rx,ry,cy]],seg,()=>col);
}
// arc strip over a loft between angles a0..a1 following stations
function arcStrip(g,stations,a0,a1,steps,colFn,scale=1.012){
 const pt=(st,a)=>[Math.cos(a)*st[1]*scale,st[3]+Math.sin(a)*st[2]*scale,st[0]];
 for(let i=0;i<stations.length-1;i++)for(let j=0;j<steps;j++){
  const aa=a0+(a1-a0)*j/steps,ab=a0+(a1-a0)*(j+1)/steps;
  g.quad(pt(stations[i],aa),pt(stations[i],ab),
         pt(stations[i+1],ab),pt(stations[i+1],aa),colFn((aa+ab)/2,i));
 }
}

// Wing-like surface: span stations [x, zLE, zTE, y, thickness], cambered
// chord sections, top+bottom skins, leading/trailing/tip edges.
function wing(g,s,stations,colTop,colBot,edgeCol){
 const CH=8;
 const pt=(st,t,top)=>{
  const z=st[1]+(st[2]-st[1])*t;
  const cam=Math.sin(Math.PI*Math.min(1,t*1.12))*st[4]*(top?0.62:-0.38);
  return[s*st[0],st[3]+cam,z];
 };
 for(let i=0;i<stations.length-1;i++)for(let j=0;j<CH;j++){
  const t0=j/CH,t1=(j+1)/CH;
  const shade=0.94+0.06*Math.sin(t0*Math.PI);
  Q(g,pt(stations[i],t0,true),pt(stations[i],t1,true),
      pt(stations[i+1],t1,true),pt(stations[i+1],t0,true),
      scalec(colTop,shade),s<0);
  Q(g,pt(stations[i],t0,false),pt(stations[i],t1,false),
      pt(stations[i+1],t1,false),pt(stations[i+1],t0,false),
      colBot,s>0);
 }
 // leading + trailing edges
 for(let i=0;i<stations.length-1;i++){
  Q(g,pt(stations[i],0,false),pt(stations[i],0,true),
      pt(stations[i+1],0,true),pt(stations[i+1],0,false),edgeCol,s<0);
  Q(g,pt(stations[i],1,true),pt(stations[i],1,false),
      pt(stations[i+1],1,false),pt(stations[i+1],1,true),edgeCol,s<0);
 }
 // tip cap
 const tip=stations[stations.length-1];
 for(let j=0;j<CH;j++){const t0=j/CH,t1=(j+1)/CH;
  Q(g,pt(tip,t0,true),pt(tip,t1,true),pt(tip,t1,false),pt(tip,t0,false),
    edgeCol,s<0);}
 return pt;
}
// flat marking quad laid on a wing top surface between span/chord ranges
function wingMark(g,s,stations,x0,x1,t0,t1,col,lift=0.045){
 const interp=x=>{
  for(let i=0;i<stations.length-1;i++){const a=stations[i],b=stations[i+1];
   if(x>=a[0]&&x<=b[0]){const k=(x-a[0])/Math.max(.001,b[0]-a[0]);
    return[a[0]+(b[0]-a[0])*k,a[1]+(b[1]-a[1])*k,a[2]+(b[2]-a[2])*k,
           a[3]+(b[3]-a[3])*k,a[4]+(b[4]-a[4])*k];}}
  return stations[stations.length-1];};
 const pt=(x,t)=>{const st=interp(x);
  return[s*st[0],st[3]+Math.sin(Math.PI*Math.min(1,t*1.12))*st[4]*0.62+lift*0.35,
         st[1]+(st[2]-st[1])*t];};
 Q(g,pt(x0,t0),pt(x0,t1),pt(x1,t1),pt(x1,t0),col,s<0);
}

// Vertical fin: height stations [y, zLE, zTE, xOff, thickness], canted.
function fin(g,s,stations,colOut,colIn,edgeCol){
 const CH=7;
 const pt=(st,t,side)=>{
  const z=st[1]+(st[2]-st[1])*t;
  const bulge=Math.sin(Math.PI*t)*st[4]*0.5;
  return[s*(st[3]+side*(st[4]/2+bulge*0.4)),st[0],z];
 };
 for(let i=0;i<stations.length-1;i++)for(let j=0;j<CH;j++){
  const t0=j/CH,t1=(j+1)/CH;
  // outer face (+x side for s=+1)
  Q(g,pt(stations[i],t0,1),pt(stations[i],t1,1),
      pt(stations[i+1],t1,1),pt(stations[i+1],t0,1),
      scalec(colOut,0.92+0.08*Math.sin(t0*Math.PI)),s>0);
  Q(g,pt(stations[i],t0,-1),pt(stations[i],t1,-1),
      pt(stations[i+1],t1,-1),pt(stations[i+1],t0,-1),colIn,s<0);
 }
 for(let i=0;i<stations.length-1;i++){
  Q(g,pt(stations[i],0,-1),pt(stations[i],0,1),
      pt(stations[i+1],0,1),pt(stations[i+1],0,-1),edgeCol,s>0);
  Q(g,pt(stations[i],1,1),pt(stations[i],1,-1),
      pt(stations[i+1],1,-1),pt(stations[i+1],1,1),edgeCol,s>0);
 }
 const tip=stations[stations.length-1];
 for(let j=0;j<CH;j++){const t0=j/CH,t1=(j+1)/CH;
  Q(g,pt(tip,t0,-1),pt(tip,t0,1),pt(tip,t1,1),pt(tip,t1,-1),edgeCol,s>0);}
}

export function buildJet(gl){
 const g=new Geo(),glow=new Geo(),flame=new Geo();

 // ---------- fuselage loft (18 stations x 26 segments) ----------
 const FUSE=[
  [-17.6,0.06,0.06,0.25],[-16.8,0.5,0.47,0.25],[-15.4,0.97,0.89,0.28],
  [-13.6,1.38,1.27,0.32],[-11.4,1.8,1.65,0.36],[-9.0,2.12,1.93,0.4],
  [-6.4,2.41,2.21,0.42],[-3.6,2.65,2.4,0.4],[-0.8,2.81,2.52,0.36],
  [2.0,2.87,2.56,0.32],[4.8,2.85,2.54,0.28],[7.4,2.78,2.46,0.24],
  [9.8,2.67,2.35,0.2],[11.8,2.52,2.2,0.16],[13.4,2.36,2.03,0.12],
  [14.4,1.89,1.62,0.08],[15.0,1.45,1.26,0.05]];
 loft(g,FUSE,26,(a,i)=>{
  const up=Math.sin(a); // 1 top, -1 belly
  let c=mixc(BELLY,W,0.5+0.5*up);
  c=scalec(c,0.86+0.14*Math.max(0,up)+0.05*Math.abs(Math.cos(a)));
  if(i<2)c=mixc(c,OR,0.25); // warm nose tip
  return c;
 },true,true);
 // panel-line rings
 for(const [z,rx,ry,cy] of [[-11.4,1.82,1.67,.36],[-6.4,2.43,2.23,.42],
   [-0.8,2.83,2.54,.36],[4.8,2.87,2.56,.28],[9.8,2.69,2.37,.2],
   [13.4,2.38,2.05,.12]])
  band(g,z,rx,ry,cy,0.09,PANEL,26);
 // orange cheatlines along both flanks + dark pinstripe under them
 const mid=FUSE.slice(4,15);
 arcStrip(g,mid,-0.32,0.06,3,()=>OR);
 arcStrip(g,mid,Math.PI-0.06,Math.PI+0.32,3,()=>OR);
 arcStrip(g,mid,-0.46,-0.34,2,()=>DARK);
 arcStrip(g,mid,Math.PI+0.34,Math.PI+0.46,2,()=>DARK);
 // anti-glare panel ahead of canopy
 arcStrip(g,FUSE.slice(3,7),Math.PI*0.30,Math.PI*0.70,6,()=>DARK,1.015);
 // spine fairing + refuelling door + GPS dome + blade antennas
 // (every part rooted well inside the fuselage loft: no floating trim)
 g.box(0,2.78,3.4,0.5,0.42,6.8,W2);
 g.box(0,3.18,1.2,0.62,0.09,0.95,PANEL);
 g.sphere(0,2.82,7.6,0.42,0.34,0.85,W2,10,6);
 g.fin([[6.4,2.3],[7.1,3.85],[7.7,3.85],[8.0,2.3]],0,0.12,DARK);
 g.fin([[-1.8,2.2],[-1.2,3.6],[-0.7,3.6],[-0.4,2.2]],0,0.1,DARK);
 g.fin([[11.2,-1.1],[12.4,-3.1],[14.2,-3.0],[14.8,-1.1]],0,0.34,W2); // ventral strake
 // nose probe + AoA vanes + pitot (roots buried in the nose loft)
 g.strut([0,0.25,-16.8],[0,0.25,-20.8],0.11,METAL,6);
 g.strut([0,0.25,-20.6],[0,0.25,-21.5],0.05,DARK,5);
 for(const s of[-1,1]){
  g.fin([[-13.9,0.2],[-13.2,0.95],[-12.8,0.2]],s*1.18,0.08,METALD);
  g.strut([s*1.1,0.9,-11.8],[s*2.5,0.9,-12.6],0.06,METAL,5);
 }

 // ---------- canopy: lofted bubble, frame, pilot ----------
 const CAN=[[-10.6,0.3,0.14,1.95],[-9.6,1.2,0.92,1.9],[-8.2,1.58,1.48,1.85],
  [-6.6,1.72,1.72,1.82],[-5.0,1.66,1.68,1.84],[-3.6,1.48,1.48,1.88],
  [-2.4,1.16,1.1,1.92],[-1.5,0.6,0.5,1.98]];
 const canPt=(st,a)=>[Math.cos(a)*st[1],st[3]+Math.sin(a)*st[2],st[0]];
 for(let i=0;i<CAN.length-1;i++)for(let j=0;j<16;j++){
  const a0=j/16*Math.PI,a1=(j+1)/16*Math.PI;
  const sheen=Math.pow(Math.max(0,Math.sin((a0+a1)/2-0.5)),3);
  g.quad(canPt(CAN[i],a0),canPt(CAN[i],a1),canPt(CAN[i+1],a1),canPt(CAN[i+1],a0),
    mixc(GLASS,GLASS2,0.25+0.65*sheen));
 }
 // canopy frame rails + arch + windscreen divider
 for(const s of[-1,1]){
  for(let i=0;i<CAN.length-1;i++)
   g.strut([s*CAN[i][1]*0.99,CAN[i][3]+0.06,CAN[i][0]],
           [s*CAN[i+1][1]*0.99,CAN[i+1][3]+0.06,CAN[i+1][0]],0.11,DARK,5);
 }
 for(const zi of[1,4]){
  const st=CAN[zi];
  for(let j=0;j<12;j++){const a0=j/12*Math.PI,a1=(j+1)/12*Math.PI;
   g.strut(canPt(st,a0),canPt(st,a1),0.09,DARK,5);}
 }
 // canopy sill fairing: collar loft wider/lower than the bubble so the
 // glass meets the fuselage through a blended sill, not a hard rim
 loft(g,[[-10.9,0.55,0.34,1.92],[-9.6,1.42,0.58,1.84],[-8.2,1.78,0.66,1.8],
         [-6.6,1.94,0.68,1.78],[-5.0,1.88,0.66,1.8],[-3.6,1.7,0.62,1.84],
         [-2.4,1.38,0.54,1.88],[-1.3,0.85,0.38,1.94]],20,
      a=>scalec(mixc(BELLY,W,0.5+0.5*Math.sin(a)),0.92),true,true);
 // pilot helmet + seat headrest (seen through tinted glass shading)
 g.sphere(0,2.75,-5.6,0.52,0.58,0.55,hex('#e8e2d4'),10,7);
 g.box(0,2.85,-5.15,0.44,0.2,0.3,DARK);            // visor
 g.box(0,2.5,-4.55,0.55,0.85,0.32,hex('#4a4238')); // seat

 for(const s of[-1,1]){
  // ---------- LERX / chine blending nose into wing root ----------
  wing(g,s,[[1.7,-9.5,-2.6,1.15,0.34],[2.6,-6.8,-1.4,0.95,0.4],
            [3.6,-4.2,0.2,0.7,0.46],[4.6,-2.2,1.6,0.45,0.5]],W2,BELLY,PANEL);

  // ---------- main wing (dihedral, camber, tapered) ----------
  const WING=[[2.4,-3.2,7.8,-0.55,0.85],[5.5,-0.8,7.5,-0.38,0.72],
   [8.5,1.2,7.2,-0.16,0.6],[11.5,3.0,7.0,0.1,0.5],
   [14.0,4.3,6.9,0.38,0.42],[16.3,5.4,6.8,0.68,0.34]];
  wing(g,s,WING,W,BELLY,OR);
  // wing-root fairing: elongated blend burying the root chord in the flank
  g.sphere(s*2.6,-0.52,2.3,1.05,0.55,5.2,W,14,8);
  // orange outer panel + dark spar stripes + panel lines + rivet rows
  wingMark(g,s,WING,11.4,16.25,0.04,0.96,OR,0.05);
  wingMark(g,s,WING,4.6,11.3,0.16,0.30,OR2,0.055);
  wingMark(g,s,WING,4.6,11.3,0.62,0.72,DARK,0.055);
  for(const x of[5.5,8.5,11.5,14.0])
   wingMark(g,s,WING,x-0.05,x+0.05,0.03,0.97,PANEL,0.06);
  for(let i=0;i<18;i++){const x=3.4+i*0.68;
   wingMark(g,s,WING,x,x+0.16,0.40,0.44,PANEL,0.062);
   wingMark(g,s,WING,x,x+0.16,0.82,0.86,PANEL,0.062);}
  // roundel on inner wing: orange ring + white core (flat fans)
  const roundel=(cx,cz,y,r,col)=>{
   for(let j=0;j<18;j++){const a0=j/18*Math.PI*2,a1=(j+1)/18*Math.PI*2;
    const p=a=>[s*cx+Math.cos(a)*r,y+Math.abs(Math.cos(a))*0.10,cz+Math.sin(a)*r*0.82];
    g.tri([s*cx,y+0.1,cz],p(a1),p(a0),col);}};
  roundel(7.2,4.3,0.02,1.02,OR);
  roundel(7.2,4.3,0.07,0.6,W);
  roundel(7.2,4.3,0.12,0.28,DARK);
  // vortex generators along leading edge (bases sunk into the wing skin)
  for(let i=0;i<9;i++){const x=5+i*1.15;
   const zle=-0.8+(x-5.5)*0.57,y=-0.30+(x-5.5)*0.085;
   g.fin([[zle+0.5,y-0.05],[zle+1.05,y+0.48],[zle+1.4,y-0.03]],s*x,0.06,METALD);}
  // flap (inner trailing) + aileron (outer trailing): leading edges tucked
  // under the wing trailing edge so the hinge line has no see-through gap
  wing(g,s,[[2.6,7.35,9.5,-0.68,0.4],[5.5,7.1,9.2,-0.5,0.36],
            [8.4,6.85,8.8,-0.29,0.32]],W2,BELLY,PANEL);
  wing(g,s,[[8.55,6.8,8.75,-0.26,0.32],[11.5,6.65,8.45,0.0,0.28],
            [14.0,6.55,8.15,0.28,0.24],[16.1,6.45,7.9,0.56,0.2]],OR,ORD,ORD);
  // wingtip rail + pod + nav light
  g.tube(s*16.35,0.62,6.1,'z',[[-2.6,0.34],[-1.4,0.52],[1.6,0.55],[2.7,0.3]],OR,10);
  g.fin([[6.9,0.45],[7.9,1.55],[8.3,0.45]],s*16.35,0.1,ORD);
  glow.sphere(s*16.5,0.72,3.9,0.34,0.34,0.34,
    s<0?hex('#ff2d20'):hex('#22e66b'),10,7);
  glow.sphere(s*16.5,0.72,8.6,0.26,0.26,0.26,hex('#ffffff'),8,6);

  // ---------- underwing pylon + drop tank ----------
  g.box(s*8.6,-0.82,2.6,0.22,0.98,2.2,METALD);
  g.sphere(s*8.6,-1.35,2.6,0.34,0.5,2.3,METALD,10,6); // pylon/tank saddle
  const tankMark=g.p.length; // tank loft is centred on x=0, shift outboard
  loft(g,[[-1.8,0.1,0.1,-2.05],[-0.6,0.62,0.62,-2.05],[1.2,0.85,0.85,-2.05],
          [3.6,0.88,0.88,-2.05],[5.6,0.74,0.74,-2.05],[7.0,0.42,0.42,-2.05],
          [7.9,0.08,0.08,-2.05]],
    16,(a)=>{const c=mixc(BELLY,W2,0.5+0.5*Math.sin(a));
      return scalec(c,0.85+0.15*Math.max(0,Math.sin(a)));},true,true);
  for(let i=tankMark;i<g.p.length;i+=3)g.p[i]+=s*8.6;
  g.fin([[6.2,-2.05],[7.6,-0.75],[7.9,-2.05]],s*8.6,0.1,OR);
  g.fin([[6.2,-2.05],[7.6,-3.3],[7.9,-2.05]],s*8.6,0.1,OR);

  // ---------- intake: rounded-rect loft, splitter, fan face ----------
  const intakeStations=[[-3.4,1.02,1.28],[ -1.6,1.14,1.42],[1.2,1.18,1.46],
                        [3.8,1.1,1.38],[5.6,0.92,1.2],[7.2,0.62,0.86],
                        [9.0,0.26,0.42]];
  // intake root fairing: fills the flank gap so the trunk grows out of
  // the fuselage/wing instead of hanging beside it
  g.sphere(s*2.9,-1.05,1.35,0.82,0.95,4.2,W2,14,8);
  const iPt=(st,a)=>[s*3.55+Math.cos(a)*st[1],-1.15+Math.sin(a)*st[2],st[0]];
  for(let i=0;i<intakeStations.length-1;i++)for(let j=0;j<18;j++){
   const a0=j/18*Math.PI*2,a1=(j+1)/18*Math.PI*2;
   const c=scalec(mixc(BELLY,W,0.5+0.5*Math.sin((a0+a1)/2)),
                  0.84+0.16*Math.max(0,Math.sin((a0+a1)/2)));
   g.quad(iPt(intakeStations[i],a0),iPt(intakeStations[i],a1),
          iPt(intakeStations[i+1],a1),iPt(intakeStations[i+1],a0),c);
  }
  // dark inlet + fan disc + blades + hub
  const fanC=[s*3.55,-1.15,-3.32];
  for(let j=0;j<18;j++){const a0=j/18*Math.PI*2,a1=(j+1)/18*Math.PI*2;
   g.tri(fanC,iPt(intakeStations[0],a1),iPt(intakeStations[0],a0),DARK);}
  for(let j=0;j<14;j++){const a=j/14*Math.PI*2;
   const p1=[s*3.55+Math.cos(a)*0.28,-1.15+Math.sin(a)*0.34,-3.38];
   const p2=[s*3.55+Math.cos(a+0.32)*0.92,-1.15+Math.sin(a+0.32)*1.12,-3.38];
   const p3=[s*3.55+Math.cos(a+0.55)*0.92,-1.15+Math.sin(a+0.55)*1.12,-3.38];
   g.tri(p1,p3,p2,STEEL);}
  g.sphere(s*3.55,-1.15,-3.45,0.34,0.4,0.3,METALD,10,6);
  g.box(s*2.5,-1.15,-2.2,0.16,1.15,1.5,PANEL); // splitter plate, rooted in fairing

  // ---------- tailplane (all-moving, slight anhedral) ----------
  const TAIL=[[1.9,9.2,14.9,0.62,0.5],[4.6,10.9,15.2,0.52,0.42],
              [7.2,12.3,15.35,0.4,0.34],[9.0,13.4,15.4,0.28,0.26]];
  wing(g,s,TAIL,W,BELLY,OR);
  g.sphere(s*2.3,0.45,11.6,0.95,0.5,2.2,W,12,7); // tailplane root blend, ends z=13.8 ahead of nozzle
  wingMark(g,s,TAIL,6.9,8.95,0.05,0.95,OR,0.05);
  wingMark(g,s,TAIL,2.6,6.8,0.2,0.34,OR2,0.055);
  for(const x of[4.6,7.2])wingMark(g,s,TAIL,x-0.05,x+0.05,0.03,0.97,PANEL,0.06);

  // ---------- vertical fin, canted, rudder split, markings ----------
  // Twin-tail geometry (F-15/F/A-18 style): the fin plate is rooted in
  // the TOP of the engine nacelle. Its lowest station (y=0.35) sits
  // inside the nacelle's upper quarter (nacelle axis y=-0.35, radius
  // ~1.6, crown y~1.25), so the visible fin emerges through the curved
  // nacelle skin with no added fairing blob. The root trailing edge
  // stops at z=13.95, ahead of the nozzle petals (z=14.3..15.55), and
  // only the part of the rudder above y=2.1 — well clear of the nozzle
  // crown (y~1.0) — reaches back to z=14.55. Nothing crosses or covers
  // the nozzle opening or the exhaust.
  const FIN=[[0.35,8.0,13.95,2.52,0.62],[1.15,8.7,14.15,2.66,0.58],
             [2.1,9.6,14.35,2.84,0.54],[3.4,10.7,14.52,3.08,0.48],
             [4.9,11.9,14.55,3.38,0.42],[6.1,12.9,14.5,3.62,0.36],
             [6.95,13.6,14.42,3.76,0.3]];
  fin(g,s,FIN,OR,ORD,ORD);
  // Slim root fillet strips hugging the nacelle crown along both faces
  // of the fin base (z=8.8..13.4, ending ahead of the nozzle): a low
  // wedge that widens the intersection line, not a cone over the engine.
  for(const side of[-1,1]){
   const fillet=[[8.8,0.02],[10.4,0.34],[12.2,0.4],[13.4,0.1]];
   for(let i=0;i<fillet.length-1;i++){
    const P=(k,out)=>{
     const z=fillet[k][0],w=fillet[k][1]*out;
     // nacelle crown height at this z / lateral offset (axis x=2.05)
     const r=z<10.8?1.68:1.58,dx=0.55+w;
     const y=-0.35+Math.sqrt(Math.max(0.05,r*r-dx*dx))-0.06;
     return[s*(2.6+side*(0.3+w)),y+ (out?0:0.34),z];};
    Q(g,P(i,0),P(i,1),P(i+1,1),P(i+1,0),OR2,(s>0)===(side>0));
   }
  }
  // white diagonal band + dark tip + rudder hinge line on outer face
  const finMark=(y0,y1,t0,t1,col,side=1)=>{
   const interp=y=>{
    for(let i=0;i<FIN.length-1;i++){const a=FIN[i],b=FIN[i+1];
     if(y>=a[0]&&y<=b[0]){const k=(y-a[0])/(b[0]-a[0]);
      return[a[0]+(b[0]-a[0])*k,a[1]+(b[1]-a[1])*k,a[2]+(b[2]-a[2])*k,
             a[3]+(b[3]-a[3])*k,a[4]+(b[4]-a[4])*k];}}
    return FIN[FIN.length-1];};
   const pt=(y,t)=>{const st=interp(y);
    return[s*(st[3]+side*(st[4]/2+Math.sin(Math.PI*t)*st[4]*0.2+0.018)),y,
           st[1]+(st[2]-st[1])*t];};
   Q(g,pt(y0,t0),pt(y0,t1),pt(y1,t1),pt(y1,t0),col,(s>0)===(side>0));};
  for(const side of[1,-1]){
   finMark(3.8,5.3,0.06,0.94,W,side);
   finMark(6.05,6.88,0.04,0.96,DARK,side);
   finMark(1.8,6.7,0.66,0.70,PANEL,side);
   finMark(2.2,3.6,0.18,0.52,W,side);   // tail-code block
   finMark(2.45,3.35,0.26,0.44,OR,side); // inner block detail
  }

  // ---------- engine nacelle + nozzle petals + turbine ----------
  const ENG=[[0.2,0.62,0.62,-0.35],[2.0,1.02,1.0,-0.35],[3.4,1.24,1.22,-0.35],
             [4.6,1.35,1.35,-0.35],[6.4,1.62,1.58,-0.35],[8.6,1.72,1.66,-0.35],
             [10.8,1.7,1.64,-0.35],[12.6,1.6,1.54,-0.35],[13.9,1.48,1.42,-0.35],
             [14.35,1.36,1.3,-0.35]];
  const ePt=(st,a)=>[s*2.05+Math.cos(a)*st[1],st[3]+Math.sin(a)*st[2],st[0]];
  for(let i=0;i<ENG.length-1;i++)for(let j=0;j<20;j++){
   const a0=j/20*Math.PI*2,a1=(j+1)/20*Math.PI*2;
   let c=mixc(METALD,METAL,0.35+0.45*Math.max(0,Math.sin((a0+a1)/2)));
   c=mixc(c,hex('#7a5a44'),Math.max(0,i-5)*0.14); // heat tint fades in
   g.quad(ePt(ENG[i],a0),ePt(ENG[i],a1),ePt(ENG[i+1],a1),ePt(ENG[i+1],a0),c);
  }
  // nozzle petals: 16 plates, two segments, slight convergence
  for(let j=0;j<16;j++){
   const a0=j/16*Math.PI*2+0.03,a1=(j+1)/16*Math.PI*2-0.03;
   const P=(a,r,z)=>[s*2.05+Math.cos(a)*r,-0.35+Math.sin(a)*r,z];
   const c=j%2?METALD:hex('#4c5258');
   g.quad(P(a0,1.37,14.3),P(a1,1.37,14.3),P(a1,1.26,15.0),P(a0,1.26,15.0),c);
   g.quad(P(a0,1.26,15.0),P(a1,1.26,15.0),P(a1,1.18,15.55),P(a0,1.18,15.55),
     scalec(c,0.8));
  }
  // turbine face: dark disc + glowing core + blades
  const tC=[s*2.05,-0.35,14.28];
  for(let j=0;j<20;j++){const a0=j/20*Math.PI*2,a1=(j+1)/20*Math.PI*2;
   const p=a=>[s*2.05+Math.cos(a)*1.3,-0.35+Math.sin(a)*1.24,14.28];
   g.tri(tC,p(a0),p(a1),hex('#17120e'));}
  for(let j=0;j<12;j++){const a=j/12*Math.PI*2;
   const p1=[s*2.05+Math.cos(a)*0.3,-0.35+Math.sin(a)*0.3,14.34];
   const p2=[s*2.05+Math.cos(a+0.4)*1.12,-0.35+Math.sin(a+0.4)*1.06,14.34];
   const p3=[s*2.05+Math.cos(a+0.68)*1.12,-0.35+Math.sin(a+0.68)*1.06,14.34];
   g.tri(p1,p2,p3,hex('#5a4632'));}
  glow.sphere(s*2.05,-0.35,14.42,0.52,0.5,0.3,hex('#ff9a2a'),12,8);
  // formation light strips on intake + fin
  for(let i=0;i<3;i++)glow.box(s*4.52,-0.5,0.2+i*1.5,0.14,0.14,0.55,hex('#9fe8ff'));
 }
 // drag-chute housing + tail hook between engines
 g.box(0,1.1,13.5,0.5,0.45,1.1,W2);
 g.sphere(0,0.8,13.5,0.52,0.62,0.95,W2,12,7); // centre tail blend, ends z=14.45 between nozzles
 g.strut([0,-1.2,12.6],[0,-2.5,15.2],0.13,METALD,6);
 // spine formation lights sit ON the spine fairing top (y=3.2), rooted in it
 for(let i=0;i<4;i++)glow.box(0,3.16,0.2+i*2.1,0.2,0.1,0.55,hex('#7fd4e8'));

 // ---------- afterburner flame (origin = nozzle plane z=15.55) ----------
 // Layered gradient cone: blue-white core disc, white-yellow throat,
 // orange body with Mach-band brightness steps, dark red tip.
 const FLAME=[[0,0.94,hex('#ffd9a0'),1.3],[0.5,0.88,hex('#ffc23e'),1.25],
  [1.3,0.78,hex('#ff9a1e'),1.2],[2.4,0.66,hex('#ff7a12'),1.15],
  [3.8,0.53,hex('#f95d0c'),1.1],[5.4,0.41,hex('#e84808'),1.05],
  [7.2,0.3,hex('#c93406'),1.0],[9.2,0.19,hex('#9c2605'),0.95],
  [11.0,0.04,hex('#631a04'),0.9]];
 for(const s of[-1,1]){
  // layered core discs facing the camera (cover cone opening):
  // orange outer, blue-white core, white centre
  for(const [r,col,k] of [[0.92,'#ff8a16',1.35],[0.52,'#bfe6ff',1.6],
                          [0.26,'#ffffff',1.8]]){
   const ctr=[s*2.05,0,0.06+r*0.02];
   for(let j=0;j<20;j++){const a0=j/20*Math.PI*2,a1=(j+1)/20*Math.PI*2;
    const p=a=>[s*2.05+Math.cos(a)*r,Math.sin(a)*r*0.95,0.06+r*0.02];
    flame.tri(ctr,p(a0),p(a1),scalec(hex(col),k));}}
  for(let i=0;i<FLAME.length-1;i++)for(let j=0;j<20;j++){
   const a0=j/20*Math.PI*2,a1=(j+1)/20*Math.PI*2;
   const pt=(st,a)=>[s*2.05+Math.cos(a)*st[1],Math.sin(a)*st[1]*0.95,st[0]];
   const band=1+0.10*Math.sin(i*2.4); // Mach-band stepping
   flame.quad(pt(FLAME[i],a0),pt(FLAME[i],a1),
              pt(FLAME[i+1],a1),pt(FLAME[i+1],a0),
              scalec(FLAME[i][2],FLAME[i][3]*band));
  }
 }
 // landing gear (drawn only when deployed): nose + twin main legs,
 // wheel bottoms at y=-5 so the jet rests with its origin 5 m over deck
 const gear=new Geo();
 const leg=(x,z,r,w)=>{gear.strut([x,-1.1,z],[x,-5+r,z],.34,METAL,6);
  gear.strut([x,-1.4,z-1.6],[x,-4.4+r,z],.18,METALD,5);       // drag brace
  gear.box(x,-1.15,z,w*2.4,.28,3.4,W2);                        // gear door
  gear.sphere(x,-5+r,z,w,r,r,hex('#14161a'),10,7);             // tyre
  gear.sphere(x,-5+r,z,w+.12,r*.45,r*.45,METAL,8,5);};         // hub
 leg(0,-11.5,.85,.55);leg(-2.7,4.2,1.05,.7);leg(2.7,4.2,1.05,.7);
 const tris=(g.p.length+glow.p.length+flame.p.length+gear.p.length)/9;
 return{body:g.build(gl),glow:glow.build(gl),flame:flame.build(gl),
  gear:gear.build(gl),tris};
}
