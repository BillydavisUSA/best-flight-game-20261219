// Instanced dense forest + wildfire simulation (see README).
import{Geo,hex,mixc,scalec,rng,clamp}from'./gl.js';

const TRUNK=hex('#4a3826'),PINE=hex('#14301b'),PINE2=hex('#24512c'),
 BROAD=hex('#2f612c'),SHADOW=hex('#0e2415');

function treeGeo(detailed){
 const g=new Geo();
 g.curPart=0; // trunk + contact shadow (stays as the charred pole)
 g.cone(0,-.4,0,1.25,8.5,scalec(TRUNK,.85),5);
 g.curPart=1; // canopy (burns away)
 if(detailed){
  g.cone(0,3.2,0,7.6,10,scalec(PINE,.8),6);
  g.cone(0,9.0,0,6.2,10.5,PINE,6);
  g.cone(0,15.0,0,4.5,9.5,scalec(PINE2,1.08),6);
  g.cone(0,20.8,0,2.7,8.5,scalec(PINE2,1.3),6);
 }else{
  g.cone(0,3.0,0,7.4,17,scalec(PINE,.9),6);
  g.cone(0,15.5,0,4.2,12,scalec(PINE2,1.18),5);
 }
 g.curPart=0;
 return g;
}
function flameGeo(){
 // two crossed tapered planes, vertex colour white-hot base -> deep
 // orange tip; aPart carries height fraction for alpha fade
 const g=new Geo();
 const cols=[hex('#ffd27a'),hex('#ff8a1c'),hex('#f04e08'),hex('#a82a04')];
 for(const rot of[0,Math.PI/2]){
  const dx=Math.cos(rot),dz=Math.sin(rot);
  const rows=[[3.4,0],[2.7,7],[1.7,14],[.55,21],[0,27]];
  for(let i=0;i<rows.length-1;i++){
   const[r0,y0]=rows[i],[r1,y1]=rows[i+1];
   g.curPart=y0/27;
   const a=[-dx*r0,y0,-dz*r0],b=[dx*r0,y0,dz*r0];
   g.curPart=y1/27;
   const c=[dx*r1,y1,dz*r1],d=[-dx*r1,y1,-dz*r1];
   // per-vertex colours need quadC; part is per-vertex too, so emit
   // manually through tri with mixed parts approximated by row base
   g.curPart=y0/27;g.tri(a,b,c,cols[Math.min(i,3)]);
   g.tri(a,c,d,cols[Math.min(i+1,3)]);
  }
 }
 g.curPart=0;
 return g;
}
function smokeGeo(){
 const g=new Geo();
 g.sphere(0,0,0,7,5.2,7,hex('#3a3f42'),7,4);
 g.sphere(4.5,3,1.5,5,3.8,5,hex('#4a4f52'),6,4);
 g.sphere(-4.5,2.4,-1,4.4,3.4,4.4,hex('#2e3235'),6,4);
 return g;
}

export class Forest{
 // trees: array of {x,s,y,scale,rot,tint,kind}; chunkOf(tree)->key,
 // chunkCentre(key)->[x,s] for distance culling
 constructor(gl,trees,chunkOf,chunkCentre){
  this.gl=gl;this.count=trees.length;
  this.x=new Float32Array(this.count);this.s=new Float32Array(this.count);
  this.y=new Float32Array(this.count);this.scale=new Float32Array(this.count);
  this.kind=new Float32Array(this.count);
  this.burn=new Float32Array(this.count);      // 0 green .. 1 charred
  this.state=new Uint8Array(this.count);       // 0 green 1 burning 2 charred
  this.burnRate=new Float32Array(this.count);
  this.chunkId=new Int32Array(this.count);
  const byChunk=new Map();
  trees.forEach((t,i)=>{
   this.x[i]=t.x;this.s[i]=t.s;this.y[i]=t.y;this.scale[i]=t.scale;
   this.kind[i]=t.kind;
   const k=chunkOf(t);
   if(!byChunk.has(k))byChunk.set(k,[]);
   byChunk.get(k).push(i);
  });
  this.chunks=[];
  this.treeChunk=new Int32Array(this.count);
  this.treeSlot=new Int32Array(this.count);
  for(const[key,idx]of byChunk){
   // shuffle within chunk so a reduced draw count (touch devices)
   // thins evenly instead of clearing one end
   const R=rng(9000+key*131);
   for(let i=idx.length-1;i>0;i--){const j=(R()*(i+1))|0;[idx[i],idx[j]]=[idx[j],idx[i]];}
   const inst=new Float32Array(idx.length*4),inst2=new Float32Array(idx.length*4);
   idx.forEach((ti,slot)=>{
    const t=trees[ti];
    inst.set([t.x,t.y,-t.s,t.scale],slot*4);
    inst2.set([t.rot,t.tint,0,t.kind],slot*4);
    this.treeChunk[ti]=this.chunks.length;this.treeSlot[ti]=slot;
   });
   const mk=(arr,dyn)=>{const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);
    gl.bufferData(gl.ARRAY_BUFFER,arr,dyn?gl.DYNAMIC_DRAW:gl.STATIC_DRAW);return b};
   this.chunks.push({key,centre:chunkCentre(key),idx,instData:inst,inst2Data:inst2,
    inst:mk(inst,false),inst2:mk(inst2,true),count:idx.length,dirty:false});
  }
  this.detailed=treeGeo(true).build(gl);
  this.low=treeGeo(false).build(gl);
  this.flameMesh=flameGeo().build(gl);
  this.smokeMesh=smokeGeo().build(gl);
  // dynamic flame/smoke instance buffers
  this.maxFlames=5200;this.maxSmoke=900;
  const dyn=n=>{const b=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,b);
   gl.bufferData(gl.ARRAY_BUFFER,n*16,gl.DYNAMIC_DRAW);return b};
  this.flameBuf={inst:dyn(this.maxFlames),inst2:dyn(this.maxFlames),count:0};
  this.smokeBuf={inst:dyn(this.maxSmoke),inst2:dyn(this.maxSmoke),count:0};
  this.flameData=new Float32Array(this.maxFlames*4);
  this.flameData2=new Float32Array(this.maxFlames*4);
  this.smokeData=new Float32Array(this.maxSmoke*4);
  this.smokeData2=new Float32Array(this.maxSmoke*4);
  this.smoke=[]; // {x,y,s,vx,vy,vs,age,life,seed}
  // spatial hash for collision + fire spread (16 m cells)
  this.grid=new Map();
  for(let i=0;i<this.count;i++){
   const k=Math.floor(this.x[i]/16)+','+Math.floor(this.s[i]/16);
   if(!this.grid.has(k))this.grid.set(k,[]);
   this.grid.get(k).push(i);
  }
  this.burning=[];this.charred=0;this.extinguished=0;this.fireT=0;this.spreadAcc=0;
  this.wetZones=[]; // {x,s,r} bucket drops: no reignition inside
  this.wetCells=new Set(); // 16 m cells actually wetted by landed drops
  this.wreck=null; // {x,y,s} burning wreck, clear land only
  this.drawnLast=0;this.trisLast=0;
 }
 neighbours(x,s,r,fn){
  const c=Math.ceil(r/16);
  const cx=Math.floor(x/16),cs=Math.floor(s/16);
  for(let i=cx-c;i<=cx+c;i++)for(let j=cs-c;j<=cs+c;j++){
   const cell=this.grid.get(i+','+j);if(!cell)continue;
   for(const ti of cell){
    const dx=this.x[ti]-x,ds=this.s[ti]-s;
    if(dx*dx+ds*ds<=r*r)fn(ti,Math.hypot(dx,ds));
   }
  }
 }
 collides(x,s,y){
  let hit=false;
  this.neighbours(x,s,11,ti=>{
   if(hit)return;
   const top=this.y[ti]+30*this.scale[ti]*(this.kind[ti]>.82?.76:1);
   if(y<top&&Math.hypot(this.x[ti]-x,this.s[ti]-s)<4.6*this.scale[ti]+2.2)hit=true;
  });
  return hit;
 }
 igniteTree(ti){
  if(this.state[ti]!==0)return false;
  if(this.wetCells.has(Math.floor(this.x[ti]/16)+','+Math.floor(this.s[ti]/16)))return false;
  for(const z of this.wetZones)
   if(Math.hypot(this.x[ti]-z.x,this.s[ti]-z.s)<z.r)return false;
  this.state[ti]=1;this.burn[ti]=Math.max(this.burn[ti],.015);
  this.burnRate[ti]=1/(78+((ti*37)%380)/10); // 78-116 s to char: fire outlives a bucket cycle
  this.burning.push(ti);this.markDirty(ti);
  return true;
 }
 markDirty(ti){this.chunks[this.treeChunk[ti]].dirty=true;}
 // start a wildfire at the wreck (clear weather, land only -- caller checks)
 ignite(x,y,s,windX=0){
  this.wreck={x,y,s,intensity:1};this.fireT=0;this.windX=windX;
  let n=0;
  this.neighbours(x,s,23,ti=>{if(this.igniteTree(ti))n++;});
  return n;
 }
 // Bucket drop: extinguish up to `count` burning trees nearest the
 // drop centre (gradual, per trip), soak a wet zone that blocks
 // reignition, and knock down the wreck fire intensity.
 extinguish(cx,cs,count,radius=120,wreckShare=0){
  const last=this.wetZones[this.wetZones.length-1];
  if(!last||Math.hypot(last.x-cx,last.s-cs)>24)this.wetZones.push({x:cx,s:cs,r:radius});
  const cand=this.burning
   .map(ti=>[Math.hypot(this.x[ti]-cx,this.s[ti]-cs),ti])
   .sort((a,b)=>a[0]-b[0]);
  let done=0;
  for(const[d,ti]of cand){
   if(done>=count)break;
   this.state[ti]=3;this.extinguished++;done++;
   const ch=this.chunks[this.treeChunk[ti]];
   ch.inst2Data[this.treeSlot[ti]*4+2]=this.burn[ti]+2;ch.dirty=true;
  }
  if(done)this.burning=this.burning.filter(ti=>this.state[ti]===1);
  if(this.wreck&&wreckShare>0){
   this.wreck.intensity=Math.max(0,this.wreck.intensity-wreckShare);
   if(this.wreck.intensity<=0)this.wreck=null;
  }
  for(const ch of this.chunks)if(ch.dirty)this.uploadChunk(ch);
  return done;
 }
 // One landed bucket-load footprint: only burning trees inside the
 // wetted disc can go out (nearest the splash first), up to maxKills
 // for this footprint. The disc is recorded wet so it cannot reignite.
 soakArea(cx,cs,radius,maxKills){
  const c=Math.ceil(radius/16);
  for(let i=Math.floor(cx/16)-c;i<=Math.floor(cx/16)+c;i++)
   for(let j=Math.floor(cs/16)-c;j<=Math.floor(cs/16)+c;j++)
    if(Math.hypot(i*16+8-cx,j*16+8-cs)<=radius+8)this.wetCells.add(i+','+j);
  if(maxKills<=0)return 0;
  const cand=[];
  this.neighbours(cx,cs,radius,(ti,d)=>{if(this.state[ti]===1)cand.push([d,ti])});
  cand.sort((a,b)=>a[0]-b[0]);
  let done=0;
  for(const[d,ti]of cand){
   if(done>=maxKills)break;
   this.state[ti]=3;this.extinguished++;done++;
   const ch=this.chunks[this.treeChunk[ti]];
   ch.inst2Data[this.treeSlot[ti]*4+2]=this.burn[ti]+2;ch.dirty=true;
  }
  if(done){this.burning=this.burning.filter(ti=>this.state[ti]===1);
   for(const ch of this.chunks)if(ch.dirty)this.uploadChunk(ch);}
  return done;
 }
 burningBounds(){
  if(!this.burning.length)return this.wreck?{x:this.wreck.x,s:this.wreck.s,r:35}:null;
  let x=0,s=0;for(const ti of this.burning){x+=this.x[ti];s+=this.s[ti];}
  x/=this.burning.length;s/=this.burning.length;
  let r=0;for(const ti of this.burning)r=Math.max(r,Math.hypot(this.x[ti]-x,this.s[ti]-s));
  return{x,s,r};
 }
 countBurningNear(cx,cs,r){let n=0;for(const ti of this.burning)
  if(Math.hypot(this.x[ti]-cx,this.s[ti]-cs)<r)n++;return n;}
 fireCentre(){
  if(!this.burning.length)return this.wreck?{x:this.wreck.x,s:this.wreck.s}:null;
  let x=0,s=0;for(const ti of this.burning){x+=this.x[ti];s+=this.s[ti];}
  return{x:x/this.burning.length,s:s/this.burning.length};
 }
 reset(){
  if(!this.burning.length&&!this.charred&&!this.wreck&&!this.smoke.length)return;
  this.state.fill(0);this.burn.fill(0);this.burning=[];this.charred=0;this.extinguished=0;this.wetZones=[];
  this.wreck=null;this.smoke=[];this.fireT=0;this.wetCells.clear();
  for(const ch of this.chunks){
   let touched=false;
   for(let slot=0;slot<ch.count;slot++)
    if(ch.inst2Data[slot*4+2]!==0){ch.inst2Data[slot*4+2]=0;touched=true;}
   if(touched)this.uploadChunk(ch);
  }
 }
 uploadChunk(ch){
  const gl=this.gl;
  gl.bindBuffer(gl.ARRAY_BUFFER,ch.inst2);
  gl.bufferSubData(gl.ARRAY_BUFFER,0,ch.inst2Data);
  ch.dirty=false;
 }
 update(dt){
  // smoke always drifts/fades once spawned
  for(let i=this.smoke.length-1;i>=0;i--){const p=this.smoke[i];
   p.age+=dt;if(p.age>p.life){this.smoke.splice(i,1);continue;}
   p.x+=p.vx*dt;p.y+=p.vy*dt;p.s+=p.vs*dt;p.vy+=dt*1.1;}
  if(!this.wreck&&!this.burning.length)return;
  this.fireT+=dt;
  // progress burning trees toward charred black trunks
  let changed=false;
  for(let i=this.burning.length-1;i>=0;i--){
   const ti=this.burning[i];
   this.burn[ti]=Math.min(1,this.burn[ti]+dt*this.burnRate[ti]);
   const ch=this.chunks[this.treeChunk[ti]];
   ch.inst2Data[this.treeSlot[ti]*4+2]=this.burn[ti];ch.dirty=true;changed=true;
   if(this.burn[ti]>=1){this.state[ti]=2;this.charred++;
    this.burning[i]=this.burning[this.burning.length-1];this.burning.pop();}
  }
  // spread: frontier ignites neighbours, wind-biased, rate-capped so
  // the front creeps visibly instead of flashing the whole slope
  this.spreadAcc+=dt;
  if(this.spreadAcc>=.22&&this.burning.length){
   const tick=this.spreadAcc;this.spreadAcc=0;
   let budget=Math.min(3.2,1.4+this.fireT*.016); // creeping front, heli can keep up
   const frontier=this.burning.slice();
   for(const ti of frontier){
    if(budget<=0)break;
    if(this.burn[ti]<.2)continue; // crown must catch before it spreads
    this.neighbours(this.x[ti],this.s[ti],12.5,(ni,d)=>{
     if(budget<=0||this.state[ni]!==0)return;
     const windBias=1+clamp((this.x[ni]-this.x[ti])*(this.windX||0)*.012,-.45,.8);
     const p=tick*.075*windBias*Math.max(0,1-d/15);
     if(Math.random()<p&&this.igniteTree(ni))budget--;
    });
   }
  }
  // spawn smoke from wreck + a sample of burning crowns
  const spawn=(x,y,s,big)=>{
   if(this.smoke.length>=this.maxSmoke)return;
   this.smoke.push({x:x+(Math.random()-.5)*8,y,s:s+(Math.random()-.5)*8,
    vx:(this.windX||0)*1.6+(Math.random()-.5)*2,vy:7+Math.random()*6,
    vs:(Math.random()-.5)*2,age:0,life:big?7+Math.random()*5:5+Math.random()*4,
    seed:Math.random()});
  };
  if(this.wreck&&Math.random()<dt*10)spawn(this.wreck.x,this.wreck.y+9,this.wreck.s,true);
  const sample=Math.min(this.burning.length,Math.ceil(dt*34));
  for(let i=0;i<sample;i++){
   const ti=this.burning[(Math.random()*this.burning.length)|0];
   if(this.burn[ti]>.08&&this.burn[ti]<.85)
    spawn(this.x[ti],this.y[ti]+24*this.scale[ti],this.s[ti],false);
  }
  if(changed)for(const ch of this.chunks)if(ch.dirty)this.uploadChunk(ch);
 }
 // build flame instance data: wreck fire + every actively burning crown
 buildFlames(time){
  let n=0;
  const put=(x,y,s,sc,alpha,seed)=>{
   if(n>=this.maxFlames)return;
   this.flameData.set([x,y,-s,sc],n*4);
   this.flameData2.set([seed*6.28,1,alpha,seed],n*4);n++;
  };
  if(this.wreck){
   const w=this.wreck;
   for(let i=0;i<Math.round(14*(w.intensity===undefined?1:w.intensity));i++){
    const a=i/14*6.28,r=i%3*4.5;
    put(w.x+Math.cos(a)*r,w.y+1,w.s+Math.sin(a)*r,.62+((i*29)%40)/70,.62,i/14);
   }
  }
  for(const ti of this.burning){
   const b=this.burn[ti];
   const alpha=clamp(b*4,0,1)*(1-clamp((b-.62)/.38,0,1));
   if(alpha<=.02)continue;
   put(this.x[ti],this.y[ti]+7*this.scale[ti],this.s[ti],
    this.scale[ti]*(0.58+b*.42),alpha*.72,((ti*61)%97)/97);
  }
  this.flameBuf.count=n;
  if(n){const gl=this.gl;
   gl.bindBuffer(gl.ARRAY_BUFFER,this.flameBuf.inst);
   gl.bufferSubData(gl.ARRAY_BUFFER,0,this.flameData.subarray(0,n*4));
   gl.bindBuffer(gl.ARRAY_BUFFER,this.flameBuf.inst2);
   gl.bufferSubData(gl.ARRAY_BUFFER,0,this.flameData2.subarray(0,n*4));}
  // smoke instances
  let m=0;
  for(const p of this.smoke){
   if(m>=this.maxSmoke)break;
   const k=p.age/p.life;
   this.smokeData.set([p.x,p.y,-p.s,.55+k*1.9],m*4);
   this.smokeData2.set([p.seed*6.28,1,Math.sin(Math.min(k,1)*Math.PI),p.seed],m*4);m++;
  }
  this.smokeBuf.count=m;
  if(m){const gl=this.gl;
   gl.bindBuffer(gl.ARRAY_BUFFER,this.smokeBuf.inst);
   gl.bufferSubData(gl.ARRAY_BUFFER,0,this.smokeData.subarray(0,m*4));
   gl.bindBuffer(gl.ARRAY_BUFFER,this.smokeBuf.inst2);
   gl.bufferSubData(gl.ARRAY_BUFFER,0,this.smokeData2.subarray(0,m*4));}
 }
 draw(R,camX,camS,tint,density=1,heading=null){
  this.drawnLast=0;this.trisLast=0;
  if(!R.ext){ // no instancing: nearest chunks only, heavily thinned
   density=Math.min(density,.06);
  }
  for(const ch of this.chunks){
   const dx=ch.centre[0]-camX,ds=ch.centre[1]-camS;
   const d=Math.hypot(dx,ds);
   if(d>2150)continue;
   // frustum-ish cull: chunks well behind the camera are not submitted
   if(heading!==null&&d>650&&dx*Math.sin(heading)+ds*Math.cos(heading)<-420)continue;
   const mesh=d<480?this.detailed:this.low;
   const n=R.drawInstanced(mesh,ch,7,tint,Math.floor(ch.count*density));
   this.drawnLast+=n;this.trisLast+=n*(mesh.count/3);
  }
  return this.drawnLast;
 }
 drawFire(R,time){
  this.buildFlames(time);
  const gl=R.gl;
  gl.enable(gl.BLEND);gl.depthMask(false);gl.disable(gl.CULL_FACE);
  if(this.smokeBuf.count){
   gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
   R.drawInstanced(this.smokeMesh,this.smokeBuf,9,[1,1,1]);
  }
  if(this.flameBuf.count){
   gl.blendFunc(gl.SRC_ALPHA,gl.ONE); // additive fire glow
   R.drawInstanced(this.flameMesh,this.flameBuf,8,[1,1,1]);
  }
  gl.disable(gl.BLEND);gl.depthMask(true);gl.enable(gl.CULL_FACE);
 }
 stats(){return{trees:this.count,burning:this.burning.length,charred:this.charred,extinguished:this.extinguished,wetZones:this.wetZones.length,
  drawn:this.drawnLast,tris:Math.round(this.trisLast)};}
}
