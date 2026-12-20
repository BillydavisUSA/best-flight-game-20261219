// Minimal WebGL1 renderer: vertex colours, one directional light, fog.
export const clamp=(v,a,b)=>v<a?a:v>b?b:v;
export const lerp=(a,b,t)=>a+(b-a)*t;
export const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)};
export function rng(seed){let s=seed>>>0;return()=>{s=(s+0x6D2B79F5)>>>0;let t=s;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296}}
export function hash2(x,y){let h=Math.imul(x|0,374761393)+Math.imul(y|0,668265263);h=Math.imul(h^h>>>13,1274126177);return((h^h>>>16)>>>0)/4294967295}
export function noise2(x,y){const xi=Math.floor(x),yi=Math.floor(y),xf=x-xi,yf=y-yi,u=xf*xf*(3-2*xf),v=yf*yf*(3-2*yf);
 return lerp(lerp(hash2(xi,yi),hash2(xi+1,yi),u),lerp(hash2(xi,yi+1),hash2(xi+1,yi+1),u),v)}
export const hex=h=>[parseInt(h.slice(1,3),16)/255,parseInt(h.slice(3,5),16)/255,parseInt(h.slice(5,7),16)/255];
export function mixc(a,b,t){return[lerp(a[0],b[0],t),lerp(a[1],b[1],t),lerp(a[2],b[2],t)]}
export function scalec(c,k){return[c[0]*k,c[1]*k,c[2]*k]}

// column-major mat4 helpers
export const M={
 ident:()=>[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1],
 mul(a,b){const o=new Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++){let s=0;for(let k=0;k<4;k++)s+=a[k*4+r]*b[c*4+k];o[c*4+r]=s}return o},
 persp(fov,asp,n,f){const t=1/Math.tan(fov/2);return[t/asp,0,0,0,0,t,0,0,0,0,(f+n)/(n-f),-1,0,0,2*f*n/(n-f),0]},
 trans(x,y,z){return[1,0,0,0,0,1,0,0,0,0,1,0,x,y,z,1]},
 scale(x,y,z){return[x,0,0,0,0,y,0,0,0,0,z,0,0,0,0,1]},
 rotX(a){const c=Math.cos(a),s=Math.sin(a);return[1,0,0,0,0,c,s,0,0,-s,c,0,0,0,0,1]},
 rotY(a){const c=Math.cos(a),s=Math.sin(a);return[c,0,-s,0,0,1,0,0,s,0,c,0,0,0,0,1]},
 rotZ(a){const c=Math.cos(a),s=Math.sin(a);return[c,s,0,0,-s,c,0,0,0,0,1,0,0,0,0,1]},
 look(e,c,up=[0,1,0]){let z=norm(sub(e,c)),x=norm(cross(up,z)),y=cross(z,x);
  return[x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-dot(x,e),-dot(y,e),-dot(z,e),1]},
};
export const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
export const add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]];
export const mulv=(a,k)=>[a[0]*k,a[1]*k,a[2]*k];
export const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
export const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
export const len=a=>Math.hypot(a[0],a[1],a[2]);
export const norm=a=>{const l=len(a)||1;return[a[0]/l,a[1]/l,a[2]/l]};

// Geometry builder -------------------------------------------------------
export class Geo{
 constructor(){this.p=[];this.c=[];this.n=[];this.part=[];this.curPart=0}
 tri(a,b,c,col){const n=norm(cross(sub(b,a),sub(c,a)));
  for(const v of[a,b,c]){this.p.push(v[0],v[1],v[2]);this.c.push(col[0],col[1],col[2]);this.n.push(n[0],n[1],n[2]);this.part.push(this.curPart)}}
 quad(a,b,c,d,col){this.tri(a,b,c,col);this.tri(a,c,d,col)}
 // quad with per-vertex colours (and optional smooth normals) for gradients
 quadC(a,b,c,d,cols,nors){
  const idx=[0,1,2,0,2,3],pts=[a,b,c,d];
  const fn=nors?null:norm(cross(sub(b,a),sub(c,a)));
  for(const i of idx){const v=pts[i],col=cols[i],n=nors?nors[i]:fn;
   this.p.push(v[0],v[1],v[2]);this.c.push(col[0],col[1],col[2]);this.n.push(n[0],n[1],n[2]);this.part.push(this.curPart)}}
 // flat annulus in XZ (foam rings around lighthouse/buoys)
 ring(x,y,z,r0,r1,col,seg=28){
  for(let j=0;j<seg;j++){const a0=j/seg*Math.PI*2,a1=(j+1)/seg*Math.PI*2;
   const p=(r,a)=>[x+Math.cos(a)*r,y,z+Math.sin(a)*r];
   this.quadC(p(r0,a0),p(r1,a0),p(r1,a1),p(r0,a1),
    [scalec(col,1.05),scalec(col,.82),scalec(col,.82),scalec(col,1.05)],
    [[0,1,0],[0,1,0],[0,1,0],[0,1,0]]);}}
 // axis-aligned box, centre + half extents; optional per-face shading baked
 box(x,y,z,hx,hy,hz,col){
  const x0=x-hx,x1=x+hx,y0=y-hy,y1=y+hy,z0=z-hz,z1=z+hz;
  // outward winding on every face (normals + back-face culling agree)
  this.quad([x0,y1,z1],[x1,y1,z1],[x1,y1,z0],[x0,y1,z0],scalec(col,1.08)); // top
  this.quad([x0,y0,z0],[x1,y0,z0],[x1,y0,z1],[x0,y0,z1],scalec(col,.55));  // bottom
  this.quad([x1,y0,z0],[x0,y0,z0],[x0,y1,z0],[x1,y1,z0],scalec(col,.86)); // -z
  this.quad([x0,y0,z1],[x1,y0,z1],[x1,y1,z1],[x0,y1,z1],col);            // +z
  this.quad([x0,y0,z0],[x0,y0,z1],[x0,y1,z1],[x0,y1,z0],scalec(col,.72)); // -x
  this.quad([x1,y0,z1],[x1,y0,z0],[x1,y1,z0],[x1,y1,z1],scalec(col,.95)); // +x
 }
 // tapered tube along an axis through a list of [offset,radius] rings
 tube(cx,cy,cz,axis,rings,col,seg=10,capEnd=true){
  const pt=(off,r,a)=>{const co=Math.cos(a)*r,si=Math.sin(a)*r;
   return axis==='z'?[cx+co,cy+si,cz+off]:axis==='x'?[cx+off,cy+si,cz+co]:[cx+co,cy+off,cz+si]};
  for(let i=0;i<rings.length-1;i++)for(let j=0;j<seg;j++){
   const a0=j/seg*Math.PI*2,a1=(j+1)/seg*Math.PI*2;
   const shade=.82+.18*Math.cos(a0-0.8);
   this.quad(pt(rings[i][0],rings[i][1],a0),pt(rings[i][0],rings[i][1],a1),
             pt(rings[i+1][0],rings[i+1][1],a1),pt(rings[i+1][0],rings[i+1][1],a0),scalec(col,shade));}
  if(capEnd){const[off,r]=rings[rings.length-1];const ctr=axis==='z'?[cx,cy,cz+off]:axis==='x'?[cx+off,cy,cz]:[cx,cy+off,cz];
   for(let j=0;j<seg;j++){const a0=j/seg*Math.PI*2,a1=(j+1)/seg*Math.PI*2;
    this.tri(ctr,pt(off,r,a1),pt(off,r,a0),scalec(col,.9))}}
 }
 cone(x,y,z,r,h,col,seg=7){const apex=[x,y+h,z];
  for(let j=0;j<seg;j++){const a0=j/seg*Math.PI*2,a1=(j+1)/seg*Math.PI*2;
   this.tri([x+Math.cos(a0)*r,y,z+Math.sin(a0)*r],[x+Math.cos(a1)*r,y,z+Math.sin(a1)*r],apex,
     scalec(col,.75+.35*Math.abs(Math.sin(a0))))}}
 sphere(x,y,z,rx,ry,rz,col,seg=10,rings=6){
  const pt=(i,j)=>{const ph=i/rings*Math.PI,th=j/seg*Math.PI*2;
   return[x+rx*Math.sin(ph)*Math.cos(th),y+ry*Math.cos(ph),z+rz*Math.sin(ph)*Math.sin(th)]};
  for(let i=0;i<rings;i++)for(let j=0;j<seg;j++){
   const sh=.8+.25*Math.sin(j/seg*Math.PI*2);
   this.quad(pt(i,j),pt(i,j+1),pt(i+1,j+1),pt(i+1,j),scalec(col,sh))}}
 // cylinder between two points (cables, struts)
 strut(a,b,r,col,seg=5){const d=norm(sub(b,a));const u=norm(cross(d,Math.abs(d[1])>.9?[1,0,0]:[0,1,0]));const v=cross(d,u);
  const pt=(p,ang)=>add(p,add(mulv(u,Math.cos(ang)*r),mulv(v,Math.sin(ang)*r)));
  for(let j=0;j<seg;j++){const a0=j/seg*Math.PI*2,a1=(j+1)/seg*Math.PI*2;
   this.quad(pt(a,a0),pt(a,a1),pt(b,a1),pt(b,a0),col)}}
 // flat extruded polygon in XZ at height y (wings), points [x,z]
 slab(pts,y,th,colTop,colSide){
  const top=pts.map(p=>[p[0],y+th/2,p[1]]),bot=pts.map(p=>[p[0],y-th/2,p[1]]);
  for(let i=1;i<pts.length-1;i++){this.tri(top[0],top[i+1],top[i],colTop);this.tri(bot[0],bot[i],bot[i+1],scalec(colTop,.55))}
  for(let i=0;i<pts.length;i++){const j=(i+1)%pts.length;this.quad(bot[i],bot[j],top[j],top[i],colSide||scalec(colTop,.7))}}
 // vertical fin: polygon in ZY at x, thickness in x. points [z,y]
 fin(pts,x,th,col){
  const L=pts.map(p=>[x-th/2,p[1],p[0]]),R=pts.map(p=>[x+th/2,p[1],p[0]]);
  for(let i=1;i<pts.length-1;i++){this.tri(L[0],L[i],L[i+1],scalec(col,.85));this.tri(R[0],R[i+1],R[i],col)}
  for(let i=0;i<pts.length;i++){const j=(i+1)%pts.length;this.quad(L[i],L[j],R[j],R[i],scalec(col,.65))}}
 torus(cx,cy,cz,R,r,col,seg=36,tube=8){
  const pt=(i,j)=>{const a=i/seg*Math.PI*2,b=j/tube*Math.PI*2,rr=R+Math.cos(b)*r;
   return[cx+Math.cos(a)*rr,cy+Math.sin(a)*rr,cz+Math.sin(b)*r]};
  for(let i=0;i<seg;i++)for(let j=0;j<tube;j++)
   this.quad(pt(i,j),pt(i+1,j),pt(i+1,j+1),pt(i,j+1),scalec(col,.85+.3*Math.cos(j/tube*Math.PI*2)))}
 build(gl){const mk=(arr)=>{const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);
   gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(arr),gl.STATIC_DRAW);return b};
  return{pos:mk(this.p),col:mk(this.c),nor:mk(this.n),count:this.p.length/3,
   part:this.part.some(v=>v!==0)?(()=>{const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(this.part),gl.STATIC_DRAW);return b})():null}}
}

const VS=`attribute vec3 aPos;attribute vec3 aCol;attribute vec3 aNor;
attribute float aPart;attribute vec4 aInst;attribute vec4 aInst2;
uniform mat4 uMVP;uniform mat4 uModel;uniform float uInstanced;uniform float uMode;uniform float uTime;
varying vec3 vCol;varying vec3 vNor;varying vec3 vWorld;varying vec3 vDir;
varying float vBurn;varying float vPart;
void main(){vec3 p=aPos;vec3 n=aNor;vec3 col=aCol;float burn=0.0;
if(uInstanced>0.5){burn=aInst2.z;float rot=aInst2.x;float kind=aInst2.w;float sc=aInst.w;
 if(uMode>6.5&&uMode<7.5){ // instanced forest: kind>0.82 is broadleaf
  if(kind>0.82){p.xz*=1.38;p.y*=0.76;}
  if(aPart>0.5&&aPart<1.5){float charK=smoothstep(0.22,1.0,min(burn,1.0));
   p.xz*=1.0-0.86*charK;p.y*=1.0-0.42*charK;} // crown burns away to a black spire
  p.xz*=sc;p.y*=sc*(0.88+kind*0.28);
 }else{ // flame / smoke billboards: flicker + rise encoded by seed in kind
  float fl=1.0+sin(uTime*13.0+kind*43.0)*0.13+sin(uTime*29.0+kind*17.0)*0.07;
  if(uMode>11.5){p*=sc;} // precipitation particle / splash / snow patch
  else if(uMode>10.5){p.xz*=sc;p.y*=sc*2.1;} // water droplet: vertical streak
  else{p.xz*=sc*(uMode>8.5?1.0:fl);p.y*=sc*(uMode>8.5?1.0:fl*1.12);}}
 float ca=cos(rot),sa=sin(rot);
 if(uMode>11.5&&kind>0.5){ // rain streak: rot is this session's single
  // slant from vertical; rotate in the XY plane so every drop in the
  // session shares exactly one direction (never mirrored per-drop)
  p=vec3(p.x*ca-p.y*sa,p.x*sa+p.y*ca,p.z);
  n=vec3(n.x*ca-n.y*sa,n.x*sa+n.y*ca,n.z);
 }else{
  p=vec3(p.x*ca-p.z*sa,p.y,p.x*sa+p.z*ca);
  n=vec3(n.x*ca-n.z*sa,n.y,n.x*sa+n.z*ca);}
 p+=aInst.xyz;col*=aInst2.y;}
vec4 w=uModel*vec4(p,1.0);vWorld=w.xyz;vCol=col;vDir=aPos;vBurn=burn;vPart=aPart;
vNor=normalize(mat3(uModel[0].xyz,uModel[1].xyz,uModel[2].xyz)*n);
gl_Position=uMVP*vec4(p,1.0);}`;
const FS=`#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec3 vCol;varying vec3 vNor;varying vec3 vWorld;varying vec3 vDir;
varying float vBurn;varying float vPart;
uniform vec3 uCam;uniform vec3 uSun;uniform vec3 uFog;uniform float uFogD;uniform float uAmb;
uniform float uMode;uniform float uTime;uniform vec3 uTint;uniform vec3 uSkyA;uniform vec3 uSkyB;
float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.0-2.0*f);
 return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){return vnoise(p)*.55+vnoise(p*2.13)*.28+vnoise(p*4.7)*.17;}
vec3 grade(vec3 c){float l=dot(c,vec3(.299,.587,.114));
 c=mix(vec3(l),c,1.16);c=(c-.5)*1.10+.47;c+=vec3(.012,.004,-.014)*(1.0-l);
 return clamp(c,0.0,1.0);}
void main(){
 if(uMode>2.5&&uMode<3.5){ // world-space sky dome: gradient follows the
  // true horizon (vNor = view direction), so banking/turning never tilts
  // or seams the sky against the terrain. Horizon colour == fog colour.
  vec3 dir=normalize(vDir);
  float t=clamp(dir.y,0.0,1.0);
  vec3 c=mix(uSkyB,uSkyA,pow(t,0.55));
  c=mix(uFog,c,smoothstep(-0.015,0.16,dir.y));
  float sd=max(0.0,dot(normalize(vec3(dir.x,0.18,dir.z)),normalize(vec3(uSun.x,0.18,uSun.z))));
  c+=vec3(1.0,0.72,0.42)*(pow(sd,24.0)*0.5+pow(sd,4.0)*0.13)*smoothstep(-0.02,0.1,dir.y)*clamp(dot(uSkyA,vec3(.9)),0.04,1.0);
  gl_FragColor=vec4(grade(c),1.0);return;}
 vec3 N=normalize(vNor);vec3 base=vCol*uTint;
 float dif=max(dot(N,normalize(uSun)),0.0);
 float wrap=max(dot(N,normalize(uSun))*.5+.5,0.0);
 vec3 c=base*(uAmb+(1.0-uAmb)*(dif*.82+wrap*.18));
 // hemisphere ambient: sky bounce on up faces, ground bounce below
 c+=base*vec3(.10,.15,.20)*max(N.y,0.0)*uAmb*1.6;
 if(uMode>4.5&&uMode<5.5){ // clouds: wrap-lit, shaded base, silver lining
  vec3 V=normalize(uCam-vWorld);
  float fres=pow(1.0-abs(dot(N,V)),2.4);
  float sunFace=max(dot(N,normalize(uSun))*.5+.5,0.0);
  float topK=smoothstep(-.55,.95,N.y);
  c=base*(0.62+0.55*sunFace)*(0.78+0.34*topK);
  c+=vec3(1.0,.9,.74)*fres*sunFace*.38;          // silver lining toward sun
  c=mix(c,base*vec3(.86,.92,1.02),smoothstep(.1,-.8,N.y)*.4); // blue-grey base
  c*=0.94+0.10*fbm(vWorld.xz*0.02+vWorld.y*0.013);} // billow mottling
 else if(uMode>3.5){ // terrain: procedural detail at 3 scales
   float n1=fbm(vWorld.xz*0.012),n2=fbm(vWorld.xz*0.09+31.0),n3=vnoise(vWorld.xz*0.55);
   c*=0.78+n1*0.42;                       // large patchiness
   c*=0.88+n2*0.24;                       // mid detail
   float slope=1.0-N.y;
   float rockK=smoothstep(0.42,0.72,slope+n2*0.15)*smoothstep(120.0,340.0,vWorld.y);
   vec3 rock=mix(vec3(.30,.29,.27),vec3(.52,.50,.46),n2)*(0.55+0.65*dif);
   rock*=0.94+0.1*sin(vWorld.y*0.07+n1*9.0); // strata
   c=mix(c,rock*uTint,rockK*0.85);
   float forestK=smoothstep(.52,.72,n1)*(1.0-smoothstep(180.0,300.0,vWorld.y))*(1.0-smoothstep(.2,.45,slope));
   c=mix(c,vec3(.055,.14,.075)*(.7+.6*n3)*(.5+.8*dif)*uTint,forestK*.55);
   float snowK=smoothstep(560.0,780.0,vWorld.y+(n1-.5)*300.0)*(1.0-smoothstep(.35,.75,slope));
   c=mix(c,vec3(.93,.96,1.0)*(.72+.38*dif)*uTint,snowK);
   // lowland grassland: lush/dry meadow mottling at two scales
   float grassK=(1.0-smoothstep(90.0,230.0,vWorld.y))*(1.0-smoothstep(.14,.42,slope));
   vec3 lush=mix(vec3(.10,.26,.10),vec3(.24,.42,.16),n2);
   lush=mix(lush,vec3(.42,.44,.20),smoothstep(.58,.85,n1)*.55); // dry patches
   lush*=0.72+0.55*dif;
   c=mix(c,lush*uTint,grassK*0.52);
   c*=1.0-grassK*(n3-0.5)*0.22;           // blade-scale speckle
   // wet shoreline soil just above the waterline (y=4.4): darkens the
   // last metres of bank so land melts into water instead of a hard line
   float wetK=(1.0-smoothstep(5.2,11.5,vWorld.y))*(1.0-smoothstep(.25,.6,slope));
   c=mix(c,vec3(.17,.15,.11)*(.55+.6*dif)*uTint,wetK*0.62);
   c*=0.94+n3*0.12;                       // grain
 }
 if(uMode>0.5&&uMode<1.5){ // water: deep teal + sun glint + sky fresnel
   vec3 V=normalize(uCam-vWorld);
   float fres=pow(1.0-max(V.y,0.0),2.2);
   float w1=vnoise(vWorld.xz*vec2(.16,.05)+vec2(uTime*.7,uTime*1.9));
   float w2=vnoise(vWorld.xz*vec2(.7,.28)-vec2(uTime*1.3,uTime*2.6));
   // vertex colour carries the cross-river gradient: deep centre ->
   // shallow turquoise -> pale foam edge at the banks
   vec3 deep=mix(mix(vec3(.012,.14,.19),vec3(.03,.30,.36),w1),vCol*1.12,0.66);
   c=mix(deep,uSkyB*0.7,0.10+fres*0.38);
   vec3 H=normalize(V+normalize(uSun));
   float spec=pow(max(H.y,0.0),90.0)*(0.35+0.65*w2);
   float glint=step(0.93,hash(floor(vWorld.xz*vec2(1.4,.5))+floor(uTime*3.0)));
   c+=vec3(1.0,.88,.66)*(spec*1.15+glint*spec*2.2);
   c*=uTint;
 }
 if(uMode>5.5){vec3 V=normalize(uCam-vWorld);vec3 H=normalize(V+normalize(uSun));
   float fres=pow(1.0-max(dot(N,V),0.0),3.0);
   c+=uSkyB*fres*0.35+vec3(1.0,.9,.75)*pow(max(dot(N,H),0.0),70.0)*0.9;}
 if(uMode>1.5&&uMode<2.5)c=base*1.35; // emissive
 float alpha=1.0;
 if(uMode>6.5&&uMode<7.5){ // burning forest: orange crown -> charred black
  float b=min(vBurn,1.0);float wet=step(1.5,vBurn);
  float glow=smoothstep(0.0,0.16,b)*(1.0-smoothstep(0.5,0.95,b))*(1.0-wet);
  if(vPart>0.5)c=mix(c,vec3(1.0,0.30,0.035)*1.7,glow*0.78);
  float charK=smoothstep(0.42,1.0,b);
  c=mix(c,mix(vec3(0.016,0.013,0.011),vec3(0.05,0.045,0.04),wet),max(charK,wet*.72)*0.94);}
 if(uMode>7.5&&uMode<8.5){c=base*1.9;alpha=vBurn*(1.0-vPart*0.82);} // flame
 if(uMode>8.5&&uMode<9.5){c=base*(0.75+0.35*dif);alpha=vBurn*0.30;} // smoke
 if(uMode>11.5){c=base*1.3;alpha=vBurn;} // rain streak / snowflake / splash
 else if(uMode>10.5){c=mix(vec3(.45,.72,.92),vec3(.92,.98,1.0),vPart);alpha=vBurn*.72;} // water droplets
 else if(uMode>9.5){c=base*1.25;alpha=0.42;} // legacy falling water
 float d=distance(uCam,vWorld);
 // super-linear fog: clear nearby, fully hazed by the far ranges so the
 // terrain edge dissolves into the horizon colour instead of a seam
 float f=1.0-exp(-pow(d*uFogD,1.32));
 // height fog: denser in valley
 f=clamp(f*(1.18-clamp(vWorld.y/900.0,0.0,0.42)),0.0,1.0);
 c=mix(c,uFog,f);
 gl_FragColor=vec4(grade(c),alpha);}`;

export class Renderer{
 constructor(canvas){const gl=this.gl=canvas.getContext('webgl',{antialias:true});
  if(!gl)throw new Error('WebGL unavailable');
  const sh=(t,s)=>{const o=gl.createShader(t);gl.shaderSource(o,s);gl.compileShader(o);
   if(!gl.getShaderParameter(o,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(o));return o};
  const pr=this.pr=gl.createProgram();gl.attachShader(pr,sh(gl.VERTEX_SHADER,VS));
  gl.attachShader(pr,sh(gl.FRAGMENT_SHADER,FS));gl.linkProgram(pr);
  if(!gl.getProgramParameter(pr,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(pr));
  gl.useProgram(pr);
  this.loc={};for(const n of['aPos','aCol','aNor','aPart','aInst','aInst2'])this.loc[n]=gl.getAttribLocation(pr,n);
  this.ext=gl.getExtension('ANGLE_instanced_arrays');
  for(const n of['uMVP','uModel','uCam','uSun','uFog','uFogD','uAmb','uMode','uTime','uTint','uSkyA','uSkyB','uInstanced'])
   this.loc[n]=gl.getUniformLocation(pr,n);
  gl.enable(gl.DEPTH_TEST);gl.enable(gl.CULL_FACE);gl.cullFace(gl.BACK);
  const sky=new Geo();sky.sphere(0,0,0,1,1,1,[1,1,1],28,14);
  this.sky=sky.build(gl);
 }
 frame(env){const gl=this.gl;this.env=env;
  gl.viewport(0,0,gl.canvas.width,gl.canvas.height);
  gl.clearColor(env.fog[0],env.fog[1],env.fog[2],1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  const L=this.loc,e=env;
  gl.uniform3fv(L.uSun,e.sun);gl.uniform3fv(L.uFog,e.fog);gl.uniform1f(L.uFogD,e.fogD);
  gl.uniform1f(L.uAmb,e.amb);gl.uniform1f(L.uTime,e.time);gl.uniform3fv(L.uCam,e.cam);
  gl.uniform3fv(L.uSkyA,e.skyA);gl.uniform3fv(L.uSkyB,e.skyB);
  this.vp=M.mul(M.persp(e.fov,gl.canvas.width/gl.canvas.height,1.2,26000),M.look(e.cam,e.look,e.up));
  // sky dome centred on the camera, drawn first with depth off
  gl.disable(gl.DEPTH_TEST);gl.depthMask(false);gl.disable(gl.CULL_FACE);
  this.draw(this.sky,M.mul(M.trans(e.cam[0],e.cam[1],e.cam[2]),M.scale(19000,19000,19000)),null,3,[1,1,1]);
  gl.enable(gl.DEPTH_TEST);gl.depthMask(true);gl.enable(gl.CULL_FACE);
 }
 draw(mesh,model,mvpOverride,mode=0,tint=[1,1,1]){const gl=this.gl,L=this.loc;
  const bind=(buf,loc)=>{gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.enableVertexAttribArray(loc);
   gl.vertexAttribPointer(loc,3,gl.FLOAT,false,0,0)};
  bind(mesh.pos,L.aPos);bind(mesh.col,L.aCol);bind(mesh.nor,L.aNor);
  if(mesh.part){gl.bindBuffer(gl.ARRAY_BUFFER,mesh.part);gl.enableVertexAttribArray(L.aPart);
   gl.vertexAttribPointer(L.aPart,1,gl.FLOAT,false,0,0);}
  else{gl.disableVertexAttribArray(L.aPart);gl.vertexAttrib1f(L.aPart,0);}
  gl.disableVertexAttribArray(L.aInst);gl.disableVertexAttribArray(L.aInst2);
  gl.uniform1f(L.uInstanced,0);
  gl.uniformMatrix4fv(L.uModel,false,model);
  gl.uniformMatrix4fv(L.uMVP,false,mvpOverride||M.mul(this.vp,model));
  gl.uniform1f(L.uMode,mode);gl.uniform3fv(L.uTint,tint);
  gl.drawArrays(gl.TRIANGLES,0,mesh.count);}
 // chunk: {inst,inst2,count} instance buffers (vec4 offset+scale,
 // vec4 rotation+tint+burn/alpha+kind/seed). Requires ANGLE_instanced_arrays.
 drawInstanced(mesh,chunk,mode=7,tint=[1,1,1],count=null){
  const gl=this.gl,L=this.loc,ext=this.ext;
  if(!ext||!chunk||chunk.count<=0)return 0;
  const n=Math.min(chunk.count,count===null?chunk.count:count);
  if(n<=0)return 0;
  const bind=(buf,loc,size)=>{gl.bindBuffer(gl.ARRAY_BUFFER,buf);
   gl.enableVertexAttribArray(loc);gl.vertexAttribPointer(loc,size,gl.FLOAT,false,0,0)};
  bind(mesh.pos,L.aPos,3);bind(mesh.col,L.aCol,3);bind(mesh.nor,L.aNor,3);
  if(mesh.part)bind(mesh.part,L.aPart,1);
  else{gl.disableVertexAttribArray(L.aPart);gl.vertexAttrib1f(L.aPart,0);}
  bind(chunk.inst,L.aInst,4);ext.vertexAttribDivisorANGLE(L.aInst,1);
  bind(chunk.inst2,L.aInst2,4);ext.vertexAttribDivisorANGLE(L.aInst2,1);
  gl.uniform1f(L.uInstanced,1);
  gl.uniformMatrix4fv(L.uModel,false,M.ident());
  gl.uniformMatrix4fv(L.uMVP,false,this.vp);
  gl.uniform1f(L.uMode,mode);gl.uniform3fv(L.uTint,tint);
  ext.drawArraysInstancedANGLE(gl.TRIANGLES,0,mesh.count,n);
  ext.vertexAttribDivisorANGLE(L.aInst,0);ext.vertexAttribDivisorANGLE(L.aInst2,0);
  gl.disableVertexAttribArray(L.aInst);gl.disableVertexAttribArray(L.aInst2);
  gl.uniform1f(L.uInstanced,0);
  return n;}
}
