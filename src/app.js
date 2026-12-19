(function(){
'use strict';
const $=(s,r)=>(r||document).querySelector(s);
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v));
const RM=window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
const money=v=>v>=1e6?'$'+(v/1e6).toFixed(2)+'M':'$'+Math.round(v/1e3)+'k';
const tfmt=t=>{t=Math.max(0,t|0);return String(Math.floor(t/60)).padStart(2,'0')+':'+String(t%60).padStart(2,'0');};
const IM=window.NG_IMGS||[];
const START={counts:{camera:1,'solar-wing':1,'booster-side':1},mat:'al-standard',crew:4,world:'earth',budget:DEFAULT_BUDGET,comp:Object.assign({},DEF_COMP)};
let view='hero';
const fresh=()=>{const n=clone(START);n.world=build.world;n.budget=build.budget;n.comp=Object.assign({},build.comp);return n;};
let build=clone(START), hist=[], redo=[], tab='propulsion', lastRun=null;
let mode='build', fl=null, simAcc=0, speed=1, paused=false, cdT=0, visAlt=0, samples=[], lastSample=0, debTimer=null, prop0=1;
const cache=new Map();
function key(b){return JSON.stringify([Object.keys(b.counts).sort().map(k=>[k,b.counts[k]]),b.mat,b.crew,b.world||'earth',b.budget,b.mat==='custom'?b.comp:0]);}
function sim(b){const k=key(b);if(!cache.has(k))cache.set(k,runHeadless(b));return cache.get(k);}
function announce(m){$('#live').textContent=m;}

/* ---------- audio ---------- */
let AC=null,muted=false,rumble=null;
function actx(){if(muted)return null;if(!AC){try{AC=new(window.AudioContext||window.webkitAudioContext)();}catch(e){return null;}}if(AC.state==='suspended')AC.resume();return AC;}
function blip(f,d,type,vol){const a=actx();if(!a)return;try{const o=a.createOscillator(),g=a.createGain();o.type=type||'square';o.frequency.value=f;g.gain.value=vol||.04;g.gain.exponentialRampToValueAtTime(.0001,a.currentTime+d);o.connect(g);g.connect(a.destination);o.start();o.stop(a.currentTime+d);}catch(e){}}
function startRumble(){const a=actx();if(!a||rumble)return;try{const n=a.sampleRate*2,buf=a.createBuffer(1,n,a.sampleRate),d=buf.getChannelData(0);let l=0;for(let i=0;i<n;i++){l=(l+.02*(Math.random()*2-1))/1.02;d[i]=l*3.5;}const s=a.createBufferSource();s.buffer=buf;s.loop=true;const g=a.createGain();g.gain.value=0;const f=a.createBiquadFilter();f.type='lowpass';f.frequency.value=380;s.connect(f);f.connect(g);g.connect(a.destination);s.start();rumble={s,g};}catch(e){rumble=null;}}
function setRumble(v){if(rumble){try{rumble.g.gain.value=v*.5;}catch(e){}}}
function stopRumble(){if(rumble){try{rumble.s.stop();}catch(e){}rumble=null;}}

/* ---------- 3D ---------- */
const cv=$('#gl');
let R=null,scene,camera,rocketRoot,rkGroup,rk=null,planet,atmo,stars,points,sunL;
const cam={az:.7,pol:1.32,dist:17,tx:0,ty:3.2,tz:0,user:0,dragging:false};
const tweens=[],debris=[];let dbPrev=0;let coreDone=false,fairDone=false,deployT=-1,banT=null;
function shed(g,x,y,z,vx,vy,vz,rx,rz){scene.add(g);debris.push({g:g,x:x,y:y,z:z,vx:vx,vy:vy,vz:vz,rx:rx,rz:rz,t:0});}
function banner(t){const b=$('#banner');b.textContent=t;b.hidden=false;b.classList.remove('show');void b.offsetWidth;b.classList.add('show');clearTimeout(banT);banT=setTimeout(()=>{b.hidden=true;},3200);}
const NP=2600,P={pos:new Float32Array(NP*3),col:new Float32Array(NP*4),siz:new Float32Array(NP),vel:new Float32Array(NP*3),base:new Float32Array(NP*3),life:new Float32Array(NP),max:new Float32Array(NP),s0:new Float32Array(NP),kind:new Uint8Array(NP),gr:new Float32Array(NP),i:0};
/* motion state: flame registry, per-source emitter accumulators (so particle counts follow time, not frame rate), camera lag, ignition ramp */
const FLM=[],ACC={};let camTy=3.2,ignT=0,prevRky=0,rkSpd=0,vacK=0,dust=null,dustP=null,mway=null,nearNow=.1;
const PSV='attribute vec4 aCol;attribute float aSize;uniform float uScale;varying vec4 vC;void main(){vC=aCol;vec4 mv=modelViewMatrix*vec4(position,1.);gl_PointSize=clamp(aSize*uScale/max(-mv.z,.1),0.,220.);gl_Position=projectionMatrix*mv;}';
const PSF='varying vec4 vC;void main(){vec2 d=gl_PointCoord-.5;float r=dot(d,d)*4.;if(r>1.)discard;float f=1.-r;f*=f;gl_FragColor=vec4(vC.rgb*f,vC.a*f);}';
const SSV='attribute vec3 aCol;attribute float aSize,aPh;uniform float uTime,uPR;varying vec3 vC;varying float vB;void main(){vC=aCol;vB=.78+.22*sin(uTime*(1.2+fract(aPh*7.)*2.)+aPh*31.);gl_PointSize=aSize*uPR;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}';
const SSF='uniform float uOp;varying vec3 vC;varying float vB;void main(){vec2 d=gl_PointCoord-.5;float r=length(d)*2.;if(r>1.)discard;float f=pow(1.-r,.85);gl_FragColor=vec4(vC*vB,f*uOp);}';
const FLAME_VS='uniform float uH,uVac,uTime,uPhase;varying float vT,vF;varying vec3 vP;void main(){float t=clamp(-position.y/uH,0.,1.);vT=t;vec3 p=position;float prof=(1.-pow(t,1.7))/max(1.-t,.03);p.xz*=min(prof,1.8)*(1.+uVac*2.6*t)*(1.+.07*sin(uTime*34.+t*9.+uPhase));p.y*=1.+uVac*.35;vec4 mv=modelViewMatrix*vec4(p,1.);vec3 n=normalize(normalMatrix*normal);vF=abs(dot(n,normalize(-mv.xyz)));vP=p;gl_Position=projectionMatrix*mv;}';
const FLAME_FS='uniform vec3 uC0,uC1,uC2;uniform float uTime,uVac,uInner,uPhase,uAmp;varying float vT,vF;varying vec3 vP;void main(){float t=vT;float edge=pow(clamp(vF,0.,1.),mix(1.15,.55,uInner));float tip=pow(1.-t,mix(1.1,1.7,uInner));float fl=.84+.16*sin(t*24.-uTime*44.+uPhase)+.07*sin(t*57.-uTime*79.+vP.x*18.);float dia=pow(abs(sin(t*13.+uPhase)),9.)*(1.-uVac)*.55*uInner*(1.-t);vec3 col=mix(uC0,uC1,smoothstep(0.,.5,t));col=mix(col,uC2,smoothstep(.35,1.,t));col=mix(col,vec3(.5,.7,1.),uVac*.6*t);float a=(edge*tip*fl+dia*edge)*(1.-uVac*.4)*uAmp;gl_FragColor=vec4(col,clamp(a,0.,1.));}';
let rkx=0,rky=0,rkz=0,exploded=false,shake=0,geoP=null;
const MATCOL={'al-standard':0xc9d3e0,'al-lithium':0x9fe3d6,'steel':0xeef1f4,'titanium':0x6d7686,'cfrp':0x20262e,'printed':0xd9985f,'reclaimed':0xa9a47c};
function M(color,o){return new THREE.MeshStandardMaterial(Object.assign({color:color,roughness:.5,metalness:.35},o||{}));}
function panelTex(){const c=document.createElement('canvas');c.width=128;c.height=256;const x=c.getContext('2d');x.fillStyle='#0c2a58';x.fillRect(0,0,128,256);x.strokeStyle='#5f8fd0';x.lineWidth=2;for(let i=0;i<=4;i++){x.beginPath();x.moveTo(i*32,0);x.lineTo(i*32,256);x.stroke();}for(let j=0;j<=8;j++){x.beginPath();x.moveTo(0,j*32);x.lineTo(128,j*32);x.stroke();}return new THREE.CanvasTexture(c);}
let _ptex=null;
function mesh(geo,mat,x,y,z){const m=new THREE.Mesh(geo,mat);m.position.set(x||0,y||0,z||0);return m;}
function flameMesh(r,h){const g=new THREE.Group();
 /* two soft shader shells (orange outer, white-hot core). Nozzle at y=0, plume points down; it flickers along its length, shows shock diamonds in air and spreads out pale blue in vacuum. */
 const mk=(rr,hh,inner,c0,c1,c2,amp)=>{const geo=new THREE.ConeGeometry(rr,hh,22,18,true);geo.rotateX(Math.PI);geo.translate(0,-hh/2,0);
  const m=new THREE.ShaderMaterial({vertexShader:FLAME_VS,fragmentShader:FLAME_FS,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending,side:THREE.DoubleSide,
   uniforms:{uH:{value:hh},uVac:{value:0},uTime:{value:0},uPhase:{value:Math.random()*6.28},uInner:{value:inner},uAmp:{value:amp},uC0:{value:new THREE.Color(c0)},uC1:{value:new THREE.Color(c1)},uC2:{value:new THREE.Color(c2)}}});
  FLM.push(m);return new THREE.Mesh(geo,m);};
 g.add(mk(r*1.18,h*1.05,0,0xffb347,0xff6a1a,0xc2200a,.85));
 g.add(mk(r*.55,h*.62,1,0xffffff,0xfff0b0,0xffb050,1.15));
 g.visible=false;return g;}
function lathe(pts,seg){return new THREE.LatheGeometry(pts.map(p=>new THREE.Vector2(p[0],p[1])),seg||40);}
function ogive(r,h,n){const a=[];for(let i=0;i<=n;i++){const t=i/n;a.push([Math.max(.002,r*Math.pow(1-Math.pow(t,1.7),.62)),t*h]);}return a;}
function bellPts(r0,r1,h){return [[r1,0],[r1*.74,h*.42],[r0*1.12,h*.86],[r0,h]];}
function decalTex(){const c=document.createElement('canvas');c.width=128;c.height=512;const x=c.getContext('2d');x.clearRect(0,0,128,512);x.save();x.translate(64,256);x.rotate(-Math.PI/2);x.fillStyle='#10151f';x.font='800 64px Inter, Arial, sans-serif';x.textAlign='center';x.textBaseline='middle';x.fillText('NITRO GRAVITY',0,0);x.restore();x.fillStyle='#ff8a3d';x.fillRect(8,20,6,472);x.fillRect(114,20,6,472);return new THREE.CanvasTexture(c);}

function panelTex(){const c=document.createElement('canvas');c.width=c.height=512;const x=c.getContext('2d');x.fillStyle='#f2f2f2';x.fillRect(0,0,512,512);
 for(let i=0;i<8;i++){const sh=232+((i*37)%18);x.fillStyle='rgb('+sh+','+sh+','+sh+')';x.fillRect(0,i*64+2,512,60);}
 x.fillStyle='rgba(0,0,0,.28)';for(let i=0;i<=8;i++)x.fillRect(0,i*64,512,2);for(let i=0;i<4;i++)x.fillRect(i*128+((i%2)*40),0,2,512);
 x.fillStyle='rgba(0,0,0,.22)';for(let i=0;i<8;i++)for(let j=0;j<32;j++){x.fillRect(j*16+4,i*64+6,2,2);x.fillRect(j*16+4,i*64+54,2,2);}
 for(let n=0;n<1400;n++){x.fillStyle='rgba(0,0,0,'+(Math.random()*.05)+')';x.fillRect(Math.random()*512,Math.random()*512,2+Math.random()*10,1);}
 const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(3,2);try{t.anisotropy=4;}catch(e){}return t;}
function boosterTex(){const c=document.createElement('canvas');c.width=256;c.height=512;const x=c.getContext('2d');x.fillStyle='#f4f4f4';x.fillRect(0,0,256,512);
 x.fillStyle='rgba(0,0,0,.25)';for(let i=0;i<=8;i++)x.fillRect(0,i*64,256,2);
 x.fillStyle='#e8741c';x.fillRect(0,40,256,22);x.fillRect(0,450,256,14);
 x.save();x.translate(128,260);x.rotate(-Math.PI/2);x.fillStyle='#14171d';x.font='800 64px Inter,Arial,sans-serif';x.textAlign='center';x.textBaseline='middle';x.fillText('NITRO',0,0);x.restore();
 const t=new THREE.CanvasTexture(c);try{t.anisotropy=4;}catch(e){}return t;}
function buildRocket(b){
 FLM.length=0;const g=new THREE.Group();const o={group:g,parts:{},boosters:[],flame:null};
 const metalness=b.mat==='cfrp'?.15:.7,rough=b.mat==='cfrp'?.32:.38;
 const sm=M(MATCOL[b.mat]||0xc9d3e0,{metalness:metalness,roughness:rough});
 if(!PT)PT=panelTex();sm.map=PT;sm.needsUpdate=true;if(!BT)BT=boosterTex();const bwhite=M(0xffffff,{metalness:.2,roughness:.38,map:BT});
 const dark=M(0x1d222c,{metalness:.7,roughness:.4}),accent=M(0xff8a3d,{metalness:.3,roughness:.45}),white=M(0xf4f6fa,{metalness:.25,roughness:.35}),gold=M(0xb8933f,{metalness:.9,roughness:.3});
 const bellM=M(0x3a3f4a,{metalness:.9,roughness:.35,side:THREE.DoubleSide});
 const tag=(id,grp)=>{(o.parts[id]=o.parts[id]||[]).push(grp);g.add(grp);return grp;};
 const core=tag('core-stage',new THREE.Group());
 core.add(mesh(lathe([[.56,2.2],[.56,4.4],[.52,5.1]],48),sm,0,0,0));
 for(let i=3;i<8;i++){const t=mesh(new THREE.TorusGeometry(.562,.008,6,48),dark,0,1.15+i*.5,0);t.rotation.x=Math.PI/2;core.add(t);}
 {const t=mesh(new THREE.TorusGeometry(.568,.03,8,48),accent,0,4.55,0);t.rotation.x=Math.PI/2;core.add(t);}
 core.add(mesh(new THREE.CylinderGeometry(.56,.56,.32,48),dark,0,4.78,0));
 const dec=new THREE.Mesh(new THREE.CylinderGeometry(.567,.567,3.0,32,1,true,-.6,1.2),new THREE.MeshBasicMaterial({map:decalTex(),transparent:true,depthWrite:false}));dec.position.y=2.75;core.add(dec);
 for(let k=0;k<4;k++){const a=k*Math.PI/2+Math.PI/4;const f=mesh(new THREE.BoxGeometry(.34,.03,.26),dark,Math.cos(a)*.7,4.5,Math.sin(a)*.7);f.rotation.y=-a;core.add(f);}
 const low=new THREE.Group();core.add(low);o.low=low;
 low.add(mesh(lathe([[.5,.7],[.55,1.1],[.56,2.2]],48),sm,0,0,0));
 for(let i=0;i<3;i++){const t=mesh(new THREE.TorusGeometry(.562,.008,6,48),dark,0,1.15+i*.5,0);t.rotation.x=Math.PI/2;low.add(t);}
 {const t=mesh(new THREE.TorusGeometry(.568,.03,8,48),accent,0,1.4,0);t.rotation.x=Math.PI/2;low.add(t);}
 for(let k=0;k<3;k++){const a=k*Math.PI*2/3+Math.PI/6;low.add(mesh(new THREE.CylinderGeometry(.19,.19,.05,16),dark,Math.cos(a)*.26,.7,Math.sin(a)*.26));low.add(mesh(lathe(bellPts(.07,.17,.55),20),bellM,Math.cos(a)*.26,.15,Math.sin(a)*.26));}
 low.add(mesh(lathe(bellPts(.08,.19,.6),20),bellM,0,.1,0));
 for(let k=0;k<3;k++){const a=k*Math.PI*2/3+Math.PI/6;const f=mesh(new THREE.BoxGeometry(.05,.95,.55),sm,Math.cos(a)*.78,1.0,Math.sin(a)*.78);f.rotation.y=-a;low.add(f);}
 const fp=ogive(.6,2.3,16).map(p=>new THREE.Vector2(p[0],p[1])),fm=M(0xffffff,{metalness:.2,roughness:.4,side:THREE.DoubleSide});
 o.fair=[];[0,Math.PI].forEach((ph,i)=>{const w=new THREE.Group();w.position.y=6.1;w.add(mesh(new THREE.LatheGeometry(fp,24,ph,Math.PI),fm,0,-1.1,0));g.add(w);o.fair.push({g:w,s:i?-1:1});});
 const cap=tag('capsule',new THREE.Group());
 cap.add(mesh(lathe(ogive(.52,1.95,16),40),white,0,5.1,0));
 const wr=mesh(new THREE.TorusGeometry(.52,.02,6,40),dark,0,5.12,0);wr.rotation.x=Math.PI/2;cap.add(wr);
 cap.add(mesh(new THREE.SphereGeometry(.11,16,12),new THREE.MeshBasicMaterial({color:0x58d0f5}),0,5.5,.47));
 cap.add(mesh(new THREE.CylinderGeometry(.012,.012,.45,6),dark,0,7.2,0));
 const nb=count(b,'booster-side'),nh=count(b,'booster-heavy');
 const list=[];for(let i=0;i<nb;i++)list.push(false);for(let i=0;i<nh;i++)list.push(true);
 list.forEach((heavy,i)=>{
  const x=(i%2===0?-1:1)*(heavy?1.05:.95),r=heavy?.38:.27,h=heavy?3.8:3.2;
  const bg=new THREE.Group();bg.position.set(x,0,0);
  bg.add(mesh(new THREE.CylinderGeometry(r,r,h,32),bwhite,0,h/2+.4,0));
  bg.add(mesh(lathe(ogive(r,heavy?1.1:.95,12),32),accent,0,h+.4,0));
  bg.add(mesh(lathe(bellPts(r*.3,r*.62,.5),20),bellM,0,.05,0));
  [.9,h-.5].forEach(y=>{const t=mesh(new THREE.TorusGeometry(r+.004,.018,6,32),white,0,y,0);t.rotation.x=Math.PI/2;bg.add(t);});
  [1.2,h-.2].forEach(y=>bg.add(mesh(new THREE.BoxGeometry(.5,.07,.07),dark,-Math.sign(x)*.4,y,0)));
  const fl=flameMesh(r*.9,2.2);fl.position.y=0;bg.add(fl);
  tag(heavy?'booster-heavy':'booster-side',bg);o.boosters.push({g:bg,x:x,flame:fl});
 });
 const ns=count(b,'solar-wing');
 for(let j=0;j<ns;j++){const s=j===0?1:-1;const w=new THREE.Group();w.position.z=s*.56;/* hinge sits on the hull surface (r .56); boom and panels unfold outward from it and stay attached */{const bm=mesh(new THREE.CylinderGeometry(.05,.05,.64,10),dark,0,3.3,s*.32);bm.rotation.x=Math.PI/2;w.add(bm);}core.add(mesh(new THREE.BoxGeometry(.2,.14,.16),dark,0,3.3,s*.56));
  if(!_ptex){_ptex=panelTex();_ptex.encoding=THREE.sRGBEncoding;}
  for(let i=0;i<3;i++){const zc=s*(1.24+i*.7);w.add(mesh(new THREE.BoxGeometry(1.06,.03,.66),gold,0,3.29,zc-s*.56));w.add(mesh(new THREE.BoxGeometry(.98,.04,.58),new THREE.MeshStandardMaterial({map:_ptex,roughness:.25,metalness:.7,emissive:0x061a33}),0,3.31,zc-s*.56));}
  tag('solar-wing',w);}
 if(count(b,'rtg')){const w=new THREE.Group();w.add(mesh(new THREE.CylinderGeometry(.14,.14,1.0,20),gold,.42,1.7,.42));for(let i=0;i<5;i++)w.add(mesh(new THREE.CylinderGeometry(.22,.22,.03,20),dark,.42,1.3+i*.2,.42));w.add(mesh(new THREE.CylinderGeometry(.04,.04,.4,8),dark,.3,1.7,.3));tag('rtg',w);}
 const ok=(evalBuild(b).power>0);
 const led=()=>new THREE.MeshBasicMaterial({color:ok?0x5ee6a8:0x553a3a});
 if(count(b,'camera')){const w=new THREE.Group();w.add(mesh(new THREE.BoxGeometry(.28,.28,.28),dark,-.46,4.3,.46));const l=mesh(new THREE.CylinderGeometry(.1,.12,.2,20),M(0x0c0d10),-.57,4.3,.57);l.rotation.z=Math.PI/2;l.rotation.y=Math.PI/4;w.add(l);w.add(mesh(new THREE.SphereGeometry(.07,12,10),new THREE.MeshBasicMaterial({color:0x58d0f5}),-.63,4.3,.63));w.add(mesh(new THREE.SphereGeometry(.04,8,8),led(),-.4,4.48,.5));tag('camera',w);}
 if(count(b,'spectrometer')){const w=new THREE.Group();w.add(mesh(new THREE.BoxGeometry(.3,.55,.3),M(0x3d6fa8,{metalness:.5}),.46,3.85,.46));w.add(mesh(new THREE.CylinderGeometry(.05,.05,.35,10),dark,.62,3.85,.62));w.add(mesh(new THREE.CylinderGeometry(.008,.008,.7,6),dark,.4,4.45,.4));w.add(mesh(new THREE.SphereGeometry(.04,8,8),led(),.46,4.17,.46));tag('spectrometer',w);}
 if(count(b,'radar')){const w=new THREE.Group();const pts=[];for(let i=0;i<=8;i++){const r=i*.055;pts.push([Math.max(.002,r),r*r*1.9]);}const d=mesh(lathe(pts,28),M(0xdfe3ea,{metalness:.6,roughness:.3,side:THREE.DoubleSide}),-.62,3.6,-.62);d.rotation.z=Math.PI/2;d.rotation.y=Math.PI/4;w.add(d);w.add(mesh(new THREE.CylinderGeometry(.03,.03,.34,8),dark,-.5,3.6,-.5));w.add(mesh(new THREE.SphereGeometry(.04,8,8),led(),-.42,3.95,-.42));tag('radar',w);}
 o.flame=flameMesh(.5,4);o.flame.position.y=.1;g.add(o.flame);
 return o;
}
function tween(obj){tweens.push({o:obj,t:0,d:.6,from:6});obj.position.y=6;}
function rebuildRocket(addedId){
 if(!R)return;
 if(rkGroup)rocketRoot.remove(rkGroup);
 rk=buildRocket(build);rkGroup=rk.group;rocketRoot.add(rkGroup);
 if(addedId&&rk.parts[addedId]){tween(rk.parts[addedId][rk.parts[addedId].length-1]);}
}
function emit(x,y,z,vx,vy,vz,life,r,g,b,s,k,gr){const i=P.i++%NP,j=i*3;P.pos[j]=x;P.pos[j+1]=y;P.pos[j+2]=z;P.vel[j]=vx;P.vel[j+1]=vy;P.vel[j+2]=vz;P.base[j]=r;P.base[j+1]=g;P.base[j+2]=b;P.life[i]=P.max[i]=life;P.s0[i]=s||1;P.kind[i]=k||0;P.gr[i]=gr==null?(k?2.8:.6):gr;}
function nEmit(key,rate,dt){const a=(ACC[key]||0)+rate*dt,n=Math.floor(a);ACC[key]=a-n;return n;}
function burst(x,y,z,n,spd,r,g,b,s,k,life){for(let i=0;i<n;i++){const a=Math.random()*6.283,e=Math.random()*3.1416-1.5708,v=spd*(.35+Math.random()*.65);emit(x,y,z,Math.cos(a)*Math.cos(e)*v,Math.sin(e)*v,Math.sin(a)*Math.cos(e)*v,(life||1.2)*(.6+Math.random()*.8),r,g,b,s||1,k,k?2.2:.5);}}

/* soft round sprites; fire is additive (alpha 0), smoke is premultiplied normal blending, so one pass draws both correctly */
function updParticles(dt){for(let i=0;i<NP;i++){const j=i*3,c=i*4;if(P.life[i]>0){P.life[i]-=dt;const kk=P.kind[i],dmp=Math.exp(-(kk?1.1:.7)*dt);P.vel[j]*=dmp;P.vel[j+1]=kk?P.vel[j+1]*dmp+dt*.6:P.vel[j+1]*dmp;P.vel[j+2]*=dmp;P.pos[j]+=P.vel[j]*dt;P.pos[j+1]+=P.vel[j+1]*dt;P.pos[j+2]+=P.vel[j+2]*dt;const f=Math.max(0,P.life[i]/P.max[i]),u=1-f;
   P.siz[i]=P.s0[i]*(1+u*P.gr[i]);
   if(kk){const a=.34*Math.min(1,u*7)*Math.pow(f,.9);P.col[c]=P.base[j]*a;P.col[c+1]=P.base[j+1]*a;P.col[c+2]=P.base[j+2]*a;P.col[c+3]=a;}
   else{const a=Math.pow(f,1.25);P.col[c]=P.base[j]*a;P.col[c+1]=P.base[j+1]*a;P.col[c+2]=P.base[j+2]*a;P.col[c+3]=0;}}
  else{P.col[c]=P.col[c+1]=P.col[c+2]=P.col[c+3]=0;P.siz[i]=0;}}
 geoP.attributes.position.needsUpdate=true;geoP.attributes.aCol.needsUpdate=true;geoP.attributes.aSize.needsUpdate=true;}
function explode(x,y,z,n){burst(x,y+2,z,n,28,1,.5,.14,1.1,0,2.2);burst(x,y+2,z,Math.round(n*.35),14,.5,.45,.42,3.2,1,3.4);burst(x,y+2,z,Math.round(n*.25),38,1,.9,.6,.5,0,1.3);}
const LOOK={earth:{sky:[79,132,192],gnd:[62,104,46],orb:[34,96,170],atm:0x58d0f5,pad:0x70747d,sun:0xfff0dc,star:.3},moon:{sky:[3,4,8],gnd:[78,78,86],orb:[135,135,145],atm:null,pad:0x4a4b55,sun:0xffffff,star:1},mars:{sky:[104,58,36],gnd:[92,42,24],orb:[172,80,46],atm:0xff8a3d,pad:0x4d2719,sun:0xffd9b0,star:.25}};
let backdrop=null,backdrop2=null,swayT=[],birds=[],puffs=[],puffT=0,earthSph=null,earthCl=null,PT=null,BT=null,camD=0,camP=0,padArms=[],padTower=null,gndMesh=null,padMesh=null,earthBall=null,sunSprite=null,exLight=null,curWorld='earth';
function animEarth(dt){
 const earth=curWorld==='earth',low=earth&&visAlt<2500;
 if(earthSph){const k=earth?clamp((visAlt-5000)/20000,0,1):0;earthSph.visible=earthCl.visible=k>.01;earthSph.material.opacity=k;earthCl.material.opacity=k*.9;if(!RM){earthSph.rotation.y+=dt*.004;earthCl.rotation.y+=dt*.0065;}}
 const tt=performance.now()/1000;
 birds.forEach(b=>{b.visible=low&&!RM;if(!b.visible)return;const u=b.userData,an=tt*u.sp+u.ph;b.position.set(Math.cos(an)*u.r,u.h+Math.sin(tt*.5+u.ph)*1.6,Math.sin(an)*u.r-20);b.rotation.y=-an+(u.sp>0?-Math.PI/2:Math.PI/2);const f=Math.sin(tt*u.fl+u.ph)*.55;u.L.rotation.z=f;u.R.rotation.z=-f;});
 if(!RM&&low&&mode==='build'){puffT-=dt;if(puffT<=0){puffT=.32;const p=puffs.find(q=>!q.visible);if(p){p.visible=true;p.userData.life=0;p.position.set(1.05,9+Math.random()*2,.3+(Math.random()-.5)*.6);p.userData.vx=.5+Math.random()*.5;}}}
 puffs.forEach(p=>{if(!p.visible)return;const u=p.userData;u.life+=dt;const k=u.life/u.max;if(k>=1||mode!=='build'){p.visible=false;p.material.opacity=0;return;}p.position.y+=dt*1.1;p.position.x+=dt*u.vx;const sc=1.2+k*3.4;p.scale.set(sc,sc,1);p.material.opacity=.4*Math.sin(Math.min(1,k*1.6)*Math.PI*.5)*(1-k);});
}
function glowTex(){const c=document.createElement('canvas');c.width=c.height=128;const x=c.getContext('2d');const gr=x.createRadialGradient(64,64,0,64,64,64);gr.addColorStop(0,'rgba(255,255,255,1)');gr.addColorStop(.25,'rgba(255,255,255,.45)');gr.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=gr;x.fillRect(0,0,128,128);return new THREE.CanvasTexture(c);}
function glow(color,size,x,y,z,tex){const s=new THREE.Sprite(new THREE.SpriteMaterial({map:tex,color:color,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false}));s.scale.set(size,size,1);s.position.set(x,y,z);return s;}
function applyWorld(w){curWorld=w;if(!R)return;const L=LOOK[w];gndMesh.material.color.setRGB(L.gnd[0]/255,L.gnd[1]/255,L.gnd[2]/255);padMesh.material.color.setHex(L.pad);sunSprite.material.color.setHex(L.sun);sunL.color.setHex(L.sun);earthBall.visible=(w==='moon');atmo.material.color.setHex(L.atm||0x58d0f5);}
const dark0=()=>M(0x14171d,{metalness:.5,roughness:.6});
function init3D(){
 try{R=new THREE.WebGLRenderer({canvas:cv,antialias:true});}catch(e){R=null;$('#nogl').hidden=false;return;}
 R.setPixelRatio(Math.min(window.devicePixelRatio||1,2));
 try{R.outputEncoding=THREE.sRGBEncoding;R.toneMapping=THREE.ACESFilmicToneMapping;R.toneMappingExposure=.92;}catch(e){}
 scene=new THREE.Scene();scene.background=new THREE.Color(0x4f84c0);
 camera=new THREE.PerspectiveCamera(40,1,.1,300000);
 try{const pm=new THREE.PMREMGenerator(R);const es=new THREE.Scene();const c=document.createElement('canvas');c.width=4;c.height=256;const x=c.getContext('2d');const gr=x.createLinearGradient(0,0,0,256);gr.addColorStop(0,'#a9c3f0');gr.addColorStop(.48,'#2b3556');gr.addColorStop(.5,'#0b0e16');gr.addColorStop(1,'#1d2331');x.fillStyle=gr;x.fillRect(0,0,4,256);es.add(new THREE.Mesh(new THREE.SphereGeometry(10,32,16),new THREE.MeshBasicMaterial({map:new THREE.CanvasTexture(c),side:THREE.BackSide})));const lt=new THREE.Mesh(new THREE.PlaneGeometry(7,3),new THREE.MeshBasicMaterial({color:0xfff4e0}));lt.position.set(-5,4,4);lt.lookAt(0,0,0);es.add(lt);scene.environment=pm.fromScene(es,.04).texture;}catch(e){}
 scene.add(new THREE.HemisphereLight(0x9bbcff,0x1b1d2b,.4));
 sunL=new THREE.DirectionalLight(0xfff0dc,1.2);sunL.position.set(-30,40,25);scene.add(sunL);
 const rim=new THREE.DirectionalLight(0x58d0f5,.6);rim.position.set(30,12,-30);scene.add(rim);
 exLight=new THREE.PointLight(0xff8a3d,0,70,2);scene.add(exLight);
 const warm=new THREE.DirectionalLight(0xff9a6b,.55);warm.position.set(40,6,-25);scene.add(warm);
 const gc=document.createElement('canvas');gc.width=gc.height=256;{const x=gc.getContext('2d');x.fillStyle='#e6e6e6';x.fillRect(0,0,256,256);for(let n=0;n<5000;n++){const v=170+Math.random()*85|0;x.fillStyle='rgb('+v+','+v+','+v+')';x.fillRect(Math.random()*256,Math.random()*256,1+Math.random()*3,1+Math.random()*3);}}
 const gtx=new THREE.CanvasTexture(gc);gtx.wrapS=gtx.wrapT=THREE.RepeatWrapping;gtx.repeat.set(28,28);
 gndMesh=new THREE.Mesh(new THREE.CircleGeometry(175,64),new THREE.MeshStandardMaterial({color:0x3e682e,map:gtx,roughness:.98,metalness:0}));gndMesh.rotation.x=-Math.PI/2;gndMesh.position.y=.02;scene.add(gndMesh);
 const grid=new THREE.GridHelper(140,70,0x2f5a93,0x172a45);grid.position.y=.05;grid.material.transparent=true;grid.material.opacity=.3;grid.visible=false;scene.add(grid);
 padMesh=new THREE.Mesh(new THREE.CircleGeometry(5.4,64),new THREE.MeshStandardMaterial({color:0x172236,roughness:.6,metalness:.4}));padMesh.rotation.x=-Math.PI/2;padMesh.position.y=.06;scene.add(padMesh);
 const ring=new THREE.Mesh(new THREE.RingGeometry(3.5,3.8,64),new THREE.MeshBasicMaterial({color:0xff8a3d,side:THREE.DoubleSide}));ring.rotation.x=-Math.PI/2;ring.position.y=.08;scene.add(ring);
 const tm=new THREE.MeshStandardMaterial({color:0x56637a,metalness:.7,roughness:.45});
 const conc=M(0x70747d,{roughness:.95,metalness:.05}),orng=M(0xe8741c,{roughness:.5,metalness:.3}),wht=M(0xe9edf3,{roughness:.6,metalness:.1}),steel=M(0x8a93a3,{roughness:.5,metalness:.6});
 // concrete apron and flame trench
 scene.add(mesh(new THREE.BoxGeometry(30,.1,26),conc,2,.03,2));
 scene.add(mesh(new THREE.BoxGeometry(1.8,.12,12),M(0x0a0b0e,{roughness:1}),0,.1,6.5));
 [[-1.3,-1.3],[1.3,-1.3],[-1.3,1.3],[1.3,1.3]].forEach(p=>scene.add(mesh(new THREE.CylinderGeometry(.14,.18,.35,12),steel,p[0],.2,p[1])));
 // service tower with crane and swing arms
 const tw=new THREE.Group();padArms=[];
 [[-.7,-.7],[.7,-.7],[-.7,.7],[.7,.7]].forEach(p=>tw.add(mesh(new THREE.BoxGeometry(.16,21,.16),tm,p[0],10.5,p[1])));
 for(let y=1;y<21;y+=1.4){[[0,.7,.6],[0,-.7,-.6],[.7,0,0],[-.7,0,0]].forEach((s,k)=>{const d=mesh(new THREE.BoxGeometry(k<2?1.5:.05,.05,k<2?.05:1.5),tm,s[0],y,s[1]);if(k<2)d.rotation.z=s[2];else d.rotation.x=.6;tw.add(d);});}
 tw.add(mesh(new THREE.BoxGeometry(1.7,.35,1.7),steel,0,21.1,0));
 tw.add(mesh(new THREE.BoxGeometry(5.5,.4,.7),orng,1.2,22,0));tw.add(mesh(new THREE.BoxGeometry(.7,1.1,.9),orng,-1.2,21.6,0));tw.add(mesh(new THREE.CylinderGeometry(.02,.02,2,6),dark0(),3.6,21,0));
 [3.5,7,10.5,14,17.5].forEach((y,n)=>{const arm=new THREE.Group();arm.position.set(0,y,0);
  arm.add(mesh(new THREE.BoxGeometry(3.4,.16,.9),n%2?orng:steel,1.9,0,0));
  arm.add(mesh(new THREE.BoxGeometry(3.4,.5,.04),tm,1.9,.3,.44));arm.add(mesh(new THREE.BoxGeometry(3.4,.5,.04),tm,1.9,.3,-.44));
  arm.add(mesh(new THREE.BoxGeometry(.4,.6,.7),wht,3.5,.1,0));
  tw.add(arm);padArms.push({g:arm,k:n%2?1:-1,d:n*.18});});
 tw.position.set(-3.4,0,0);scene.add(tw);padTower=tw;
 // water tower, hangar, tank farm
 {const wt=new THREE.Group();[[-.8,-.8],[.8,-.8],[-.8,.8],[.8,.8]].forEach(p=>wt.add(mesh(new THREE.CylinderGeometry(.07,.07,7,6),wht,p[0],3.5,p[1])));wt.add(mesh(new THREE.SphereGeometry(1.7,20,14),wht,0,8.2,0));wt.add(mesh(new THREE.CylinderGeometry(.5,.5,.6,12),wht,0,6.8,0));wt.position.set(17,0,-16);scene.add(wt);}
 {const hg=new THREE.Group();hg.add(mesh(new THREE.BoxGeometry(16,7,8),M(0xd8dde6,{roughness:.7,metalness:.2}),0,3.5,0));hg.add(mesh(new THREE.BoxGeometry(16.1,.5,8.1),M(0x2d5da8,{roughness:.6}),0,6.6,0));hg.add(mesh(new THREE.BoxGeometry(6,4.6,.1),dark0(),0,2.3,4.05));hg.position.set(-20,0,-17);scene.add(hg);}
 {const tr=M(0x2f5a2a,{roughness:1}),tk=M(0x5a4126,{roughness:1});for(let n=0;n<46;n++){const an=n*2.399,rr=34+(n*7%38);const x=Math.cos(an)*rr,z=Math.sin(an)*rr,s=.8+(n%5)*.25;const t=new THREE.Group();t.add(mesh(new THREE.CylinderGeometry(.12*s,.16*s,1.4*s,6),tk,0,.7*s,0));t.add(mesh(new THREE.ConeGeometry(1.1*s,3.2*s,8),tr,0,2.6*s,0));t.position.set(x,0,z);scene.add(t);swayT.push(t);}}
 scene.add(mesh(new THREE.BoxGeometry(4,.05,80),M(0x8a7a63,{roughness:1}),12,.05,10));
 [[20,9],[22.5,9],[21.2,12]].forEach(p=>{scene.add(mesh(new THREE.CylinderGeometry(1.2,1.2,5,20),wht,p[0],2.5,p[1]));scene.add(mesh(new THREE.SphereGeometry(1.2,16,8,0,Math.PI*2,0,Math.PI/2),wht,p[0],5,p[1]));});
 /* daytime Earth sky: blue gradient with painted cumulus, in two layers that drift at different speeds */
 {const rn=(k)=>{const v=Math.sin(k*127.1+311.7)*43758.5453;return v-Math.floor(v);};
  const mk=(layer)=>{const W=2048,H=512,c=document.createElement('canvas');c.width=W;c.height=H;const x=c.getContext('2d');
   if(!layer){const g=x.createLinearGradient(0,0,0,H);g.addColorStop(0,'#1f5fb0');g.addColorStop(.16,'#3a7fcb');g.addColorStop(.27,'#6fa6d8');g.addColorStop(.30,'#8fb8da');g.addColorStop(1,'#9ec0dc');x.fillStyle=g;x.fillRect(0,0,W,H);}
   const N=layer?15:11;
   for(let n=0;n<N;n++){const cx=rn(n*3+layer*17)*W,cy=H*(layer?.05+rn(n*5+2)*.17:.1+rn(n*5+4)*.17),sc=.7+rn(n*7+layer)*.9;
    [-W,0,W].forEach(o=>{x.save();x.translate(cx+o,cy);x.scale(sc,sc*.62);
     for(let p=0;p<9;p++){const px=(p-4)*34+(rn(n*11+p)-.5)*22,py=(rn(n*13+p)-.5)*16-Math.abs(p-4)*3,r=38+rn(n*17+p)*34;
      const g=x.createRadialGradient(px,py+10,0,px,py+10,r);g.addColorStop(0,'rgba(150,170,200,'+(layer?.22:.28)+')');g.addColorStop(1,'rgba(150,170,200,0)');x.fillStyle=g;x.beginPath();x.arc(px,py+10,r,0,6.283);x.fill();}
     for(let p=0;p<9;p++){const px=(p-4)*34+(rn(n*11+p)-.5)*22,py=(rn(n*13+p)-.5)*16-Math.abs(p-4)*3,r=36+rn(n*17+p)*32;
      const g=x.createRadialGradient(px,py,0,px,py,r);g.addColorStop(0,'rgba(236,241,248,.82)');g.addColorStop(.55,'rgba(226,234,244,.58)');g.addColorStop(1,'rgba(226,234,244,0)');x.fillStyle=g;x.beginPath();x.arc(px,py,r,0,6.283);x.fill();}
     x.restore();});}
   const tx=new THREE.CanvasTexture(c);try{tx.encoding=THREE.sRGBEncoding;}catch(e){}tx.wrapS=THREE.RepeatWrapping;return tx;};
  const mkm=(rad,layer,y)=>{const m=new THREE.Mesh(new THREE.CylinderGeometry(rad,rad,120,64,1,true),new THREE.MeshBasicMaterial({map:mk(layer),side:THREE.BackSide,transparent:true,depthWrite:false,fog:false}));m.position.y=y;m.renderOrder=layer?-0:-1;scene.add(m);return m;};
  backdrop=mkm(160,0,-26);backdrop2=mkm(150,1,-22);}
 const gt=glowTex();
 [[-14,-14],[14,-14],[-14,14],[14,14]].forEach(p=>{scene.add(mesh(new THREE.CylinderGeometry(.08,.08,6,8),tm,p[0],3,p[1]));scene.add(glow(0xfff0cc,5,p[0],6.2,p[1],gt));});
 scene.add(glow(0xff4d4d,1.4,-4.4,15.3,0,gt));
 sunSprite=glow(0xfff0dc,26000,-36000,48000,29000,gt);scene.add(sunSprite);
 planet=new THREE.Mesh(new THREE.SphereGeometry(40000,96,64),new THREE.MeshStandardMaterial({color:0x0e1624,roughness:1}));planet.position.y=-40000;scene.add(planet);
 /* Earth from orbit: painted oceans, continents and ice caps with a separate cloud shell, both turning slowly */
 {const rn=(k)=>{const v=Math.sin(k*91.7+17.3)*43758.5453;return v-Math.floor(v);};
  const W=1024,H=512,c=document.createElement('canvas');c.width=W;c.height=H;const x=c.getContext('2d');
  const og=x.createLinearGradient(0,0,0,H);og.addColorStop(0,'#2a5b9c');og.addColorStop(.5,'#1d6fc0');og.addColorStop(1,'#2a5b9c');x.fillStyle=og;x.fillRect(0,0,W,H);
  for(let n=0;n<46;n++){const cx=rn(n*3)*W,cy=H*(.18+rn(n*5)*.64),r=30+rn(n*7)*70,g=rn(n*11);
   [-W,0,W].forEach(o=>{for(let p=0;p<7;p++){const px=cx+o+(rn(n*13+p)-.5)*r*1.5,py=cy+(rn(n*17+p)-.5)*r*.9,rr=r*(.35+rn(n*19+p)*.5);const gr=x.createRadialGradient(px,py,0,px,py,rr);const col=g<.35?'200,170,110':g<.75?'70,140,70':'46,110,60';gr.addColorStop(0,'rgba('+col+',.95)');gr.addColorStop(.7,'rgba('+col+',.8)');gr.addColorStop(1,'rgba('+col+',0)');x.fillStyle=gr;x.beginPath();x.arc(px,py,rr,0,6.283);x.fill();}});}
  const pg=x.createLinearGradient(0,0,0,H);pg.addColorStop(0,'rgba(240,248,255,.95)');pg.addColorStop(.09,'rgba(240,248,255,0)');pg.addColorStop(.91,'rgba(240,248,255,0)');pg.addColorStop(1,'rgba(240,248,255,.95)');x.fillStyle=pg;x.fillRect(0,0,W,H);
  const t1=new THREE.CanvasTexture(c);try{t1.encoding=THREE.sRGBEncoding;}catch(e){}
  earthSph=new THREE.Mesh(new THREE.SphereGeometry(40030,96,64),new THREE.MeshStandardMaterial({map:t1,roughness:.9,transparent:true,opacity:0,depthWrite:false}));earthSph.position.y=-40000;earthSph.visible=false;scene.add(earthSph);
  const c2=document.createElement('canvas');c2.width=W;c2.height=H;const y=c2.getContext('2d');
  for(let n=0;n<70;n++){const cx=rn(n*23+5)*W,cy=H*(.1+rn(n*29)*.8),r=18+rn(n*31)*46;[-W,0,W].forEach(o=>{for(let p=0;p<6;p++){const px=cx+o+(rn(n*37+p)-.5)*r*2.4,py=cy+(rn(n*41+p)-.5)*r*.8,rr=r*(.4+rn(n*43+p)*.6);const gr=y.createRadialGradient(px,py,0,px,py,rr);gr.addColorStop(0,'rgba(255,255,255,.8)');gr.addColorStop(1,'rgba(255,255,255,0)');y.fillStyle=gr;y.beginPath();y.arc(px,py,rr,0,6.283);y.fill();}});}
  const t2=new THREE.CanvasTexture(c2);try{t2.encoding=THREE.sRGBEncoding;}catch(e){}
  earthCl=new THREE.Mesh(new THREE.SphereGeometry(40110,96,64),new THREE.MeshStandardMaterial({map:t2,roughness:1,transparent:true,opacity:0,depthWrite:false}));earthCl.position.y=-40000;earthCl.visible=false;scene.add(earthCl);}
 /* birds circling the pad, and venting vapour from the fuelled rocket */
 {const wm=new THREE.MeshBasicMaterial({color:0x2b3340,side:THREE.DoubleSide,fog:false});
  const wg=(d)=>{const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.BufferAttribute(new Float32Array([0,0,0,d,0,.12,0,0,.5]),3));return g;};
  for(let n=0;n<11;n++){const b=new THREE.Group(),L=new THREE.Mesh(wg(-1.1),wm),Rr=new THREE.Mesh(wg(1.1),wm);b.add(L);b.add(Rr);b.userData={L:L,R:Rr,r:48+(n%4)*16,h:20+(n*7%19),sp:(.045+(n%5)*.012)*(n%2?1:-1),ph:n*1.9,fl:7+n%4};b.scale.setScalar(.8);scene.add(b);birds.push(b);}
  const gt2=glowTex();for(let n=0;n<16;n++){const sp=new THREE.Sprite(new THREE.SpriteMaterial({map:gt2,color:0xffffff,transparent:true,opacity:0,depthWrite:false}));sp.visible=false;sp.userData={life:0,max:3.6};scene.add(sp);puffs.push(sp);}}
 atmo=new THREE.Mesh(new THREE.SphereGeometry(40800,96,64),new THREE.MeshBasicMaterial({color:0x58d0f5,transparent:true,opacity:.16,side:THREE.BackSide,blending:THREE.AdditiveBlending,depthWrite:false}));atmo.position.y=-40000;atmo.visible=false;scene.add(atmo);
 earthBall=new THREE.Mesh(new THREE.SphereGeometry(2800,48,32),new THREE.MeshStandardMaterial({color:0x2d6fc4,emissive:0x0b2d5c,roughness:.8}));earthBall.position.set(-15000,7000,-34000);earthBall.visible=false;scene.add(earthBall);
 {const NS=5200,sp=new Float32Array(NS*3),sc=new Float32Array(NS*3),ss=new Float32Array(NS),sph=new Float32Array(NS);
  /* a full sphere of stars with a spread of sizes, colour temperatures and brightness, each with its own twinkle phase */
  for(let i=0;i<NS;i++){const u=Math.random()*2-1,a=Math.random()*6.283,s=Math.sqrt(1-u*u);sp[i*3]=Math.cos(a)*s*100000;sp[i*3+1]=u*100000;sp[i*3+2]=Math.sin(a)*s*100000;
   const m=Math.random(),big=Math.random()<.035,t=Math.random();ss[i]=big?3.2+Math.random()*2:1.5+m*m*1.7;
   const c=t<.25?[.68,.8,1]:t<.5?[1,.82,.62]:[1,1,1],br=big?1:.45+Math.random()*.55;sc[i*3]=c[0]*br;sc[i*3+1]=c[1]*br;sc[i*3+2]=c[2]*br;sph[i]=Math.random()*6.283;}
  const sg=new THREE.BufferGeometry();sg.setAttribute('position',new THREE.BufferAttribute(sp,3));sg.setAttribute('aCol',new THREE.BufferAttribute(sc,3));sg.setAttribute('aSize',new THREE.BufferAttribute(ss,1));sg.setAttribute('aPh',new THREE.BufferAttribute(sph,1));
  stars=new THREE.Points(sg,new THREE.ShaderMaterial({uniforms:{uOp:{value:.3},uTime:{value:0},uPR:{value:Math.min(window.devicePixelRatio||1,2)}},vertexShader:SSV,fragmentShader:SSF,transparent:true,depthWrite:false,blending:THREE.AdditiveBlending}));
  stars.frustumCulled=false;stars.renderOrder=-5;scene.add(stars);
  /* a faint milky-way band on a distant sphere; it only fades in once the sky is dark */
  const mc=document.createElement('canvas');mc.width=1024;mc.height=512;const mx=mc.getContext('2d');
  for(let n=0;n<300;n++){const px=Math.random()*1024,py=256+(Math.random()+Math.random()+Math.random()-1.5)*80,r=34+Math.random()*100,h=Math.random(),col=h<.45?'140,165,255':h<.8?'255,224,196':'205,150,235',al=.018+Math.random()*.03;
   [-1024,0,1024].forEach(o=>{const gr=mx.createRadialGradient(px+o,py,0,px+o,py,r);gr.addColorStop(0,'rgba('+col+','+al+')');gr.addColorStop(1,'rgba('+col+',0)');mx.fillStyle=gr;mx.fillRect(px+o-r,py-r,2*r,2*r);});}
  const mt=new THREE.CanvasTexture(mc);
  mway=new THREE.Mesh(new THREE.SphereGeometry(96000,48,32),new THREE.MeshBasicMaterial({map:mt,side:THREE.BackSide,transparent:true,opacity:0,depthWrite:false,blending:THREE.AdditiveBlending,fog:false,toneMapped:false}));
  mway.rotation.set(.5,.8,.35);mway.renderOrder=-6;mway.frustumCulled=false;scene.add(mway);}
 geoP=new THREE.BufferGeometry();geoP.setAttribute('position',new THREE.BufferAttribute(P.pos,3));geoP.setAttribute('aCol',new THREE.BufferAttribute(P.col,4));geoP.setAttribute('aSize',new THREE.BufferAttribute(P.siz,1));
 points=new THREE.Points(geoP,new THREE.ShaderMaterial({uniforms:{uScale:{value:300}},vertexShader:PSV,fragmentShader:PSF,transparent:true,depthWrite:false,blending:THREE.CustomBlending,blendEquation:THREE.AddEquation,blendSrc:THREE.OneFactor,blendDst:THREE.OneMinusSrcAlphaFactor}));points.frustumCulled=false;scene.add(points);
 /* speed streaks: fixed points of "dust" around the rocket that stream past it, so climbing speed reads even when the camera follows the rocket */
 {const ND=260;dustP={n:ND,L:80,x:new Float32Array(ND),y:new Float32Array(ND),z:new Float32Array(ND)};
  for(let i=0;i<ND;i++){const a=Math.random()*6.283,r=4+Math.random()*34;dustP.x[i]=Math.cos(a)*r;dustP.z[i]=Math.sin(a)*r;dustP.y[i]=Math.random()*dustP.L*2;}
  const dg=new THREE.BufferGeometry();dg.setAttribute('position',new THREE.BufferAttribute(new Float32Array(ND*6),3));const cl=new Float32Array(ND*6);for(let i=0;i<ND;i++){const b=.35+Math.random()*.65;cl[i*6]=cl[i*6+1]=cl[i*6+2]=b;}dg.setAttribute('color',new THREE.BufferAttribute(cl,3));
  dust=new THREE.LineSegments(dg,new THREE.LineBasicMaterial({color:0xcfe0ff,vertexColors:true,transparent:true,opacity:0,depthWrite:false,blending:THREE.AdditiveBlending,fog:false}));dust.frustumCulled=false;dust.visible=false;scene.add(dust);}
 rocketRoot=new THREE.Group();scene.add(rocketRoot);rebuildRocket();applyWorld(curWorld);
 const ro=new ResizeObserver(resize);ro.observe($('#stage'));resize();
 const ptrs=new Map();let pinch=0;
 cv.addEventListener('pointerdown',e=>{cv.setPointerCapture(e.pointerId);ptrs.set(e.pointerId,[e.clientX,e.clientY]);cam.dragging=true;cam.user=4;});
 cv.addEventListener('pointermove',e=>{const p=ptrs.get(e.pointerId);if(!p)return;const dx=e.clientX-p[0],dy=e.clientY-p[1];p[0]=e.clientX;p[1]=e.clientY;
  if(ptrs.size===2){const a=[...ptrs.values()],d=Math.hypot(a[0][0]-a[1][0],a[0][1]-a[1][1]);if(pinch)cam.dist=clamp(cam.dist*(pinch/d),7,80);pinch=d;}
  else{cam.az-=dx*.007;cam.pol=clamp(cam.pol-dy*.006,.25,rky>400?2.2:1.5);}cam.user=4;});
 const up=e=>{ptrs.delete(e.pointerId);pinch=0;if(!ptrs.size)cam.dragging=false;};
 cv.addEventListener('pointerup',up);cv.addEventListener('pointercancel',up);
 cv.addEventListener('wheel',e=>{e.preventDefault();cam.dist=clamp(cam.dist*(1+Math.sign(e.deltaY)*.08),7,80);cam.user=4;},{passive:false});
}
function resize(){if(!R)return;const s=$('#stage');const w=s.clientWidth||600,h=s.clientHeight||400;R.setSize(w,h,false);if(points)points.material.uniforms.uScale.value=R.getDrawingBufferSize(new THREE.Vector2()).y*.5;camera.aspect=w/h;if(view==='hero'&&mode==='build'){if(w>900)camera.setViewOffset(w,h,-w*.2,0,w,h);else camera.setViewOffset(w,h,0,h*.2,w,h);}else camera.clearViewOffset();camera.updateProjectionMatrix();}
/* altitude -> scene height. The first few hundred metres use a gentle power curve so the rocket eases off the pad like a real vehicle (about 2 units after 2 s, 11 after 4 s), then it blends smoothly into the compressed curve used higher up. */
const vis=a=>{if(!(a>0))return 0;const f1=.14*Math.pow(a,1.15),f2=9*Math.pow(a,.6);return f1*f2/Math.pow(Math.pow(f1,4)+Math.pow(f2,4),.25);};
const sst=x=>{x=Math.min(1,Math.max(0,x));return x*x*(3-2*x);};
function updDust(dt){if(!dust)return;
 const sp=Math.abs(rkSpd),on=!RM&&mode==='flight'&&rky>30&&!exploded;
 const o=on?Math.min(1,Math.max(0,(sp-8)/70))*Math.min(1,(rky-30)/60)*(.1+.14*vacK):0;
 dust.visible=o>.01;if(!dust.visible)return;dust.material.opacity=o;
 const len=Math.min(7,Math.max(.4,sp*.02)),L=dustP.L,a=dust.geometry.attributes.position.array;
 for(let i=0;i<dustP.n;i++){const rel=((dustP.y[i]-rky+L)%(2*L)+2*L)%(2*L)-L,y=rky+rel,k=i*6;a[k]=rkx+dustP.x[i];a[k+1]=y;a[k+2]=rkz+dustP.z[i];a[k+3]=a[k];a[k+4]=y+len;a[k+5]=a[k+2];}
 dust.geometry.attributes.position.needsUpdate=true;}
function skyFor(alt){const L=LOOK[curWorld];const t=clamp(alt/70000,0,1);const k=curWorld==='moon'?0:t;scene.background.setRGB((L.sky[0]+(2-L.sky[0])*k)/255,(L.sky[1]+(4-L.sky[1])*k)/255,(L.sky[2]+(10-L.sky[2])*k)/255);
 {const kS=curWorld==='moon'?1:clamp((alt-6000)/40000,0,1);stars.material.uniforms.uOp.value=curWorld==='moon'?1:L.star+(1-L.star)*kS;if(mway)mway.material.opacity=.55*kS;}
 const a=clamp(alt/30000,0,1);planet.material.color.setRGB((L.gnd[0]+(L.orb[0]-L.gnd[0])*a)/255,(L.gnd[1]+(L.orb[1]-L.gnd[1])*a)/255,(L.gnd[2]+(L.orb[2]-L.gnd[2])*a)/255);atmo.visible=!!L.atm&&alt>4000;}
function frame3D(dt){
 // tweens
 for(let i=tweens.length-1;i>=0;i--){const t=tweens[i];t.t+=dt;const u=clamp(t.t/t.d,0,1),k=1-Math.pow(1-u,3);t.o.position.y=t.from*(1-k);if(u>=1){t.o.position.y=0;tweens.splice(i,1);}}
 // debris
 const dky=rky-dbPrev;dbPrev=rky;const inSpace=fl&&fl.y>90000;
 /* Detached parts stay in the scene until the flight is reset. In the atmosphere they fall away; in space there is no
    gravity or drag, so they keep the rocket's altitude and drift apart slowly, tumbling, where the camera can see them. */
 for(let i=debris.length-1;i>=0;i--){const d=debris[i];d.t+=dt;
  if(inSpace){const k=Math.exp(-.45*dt);d.vx*=k;d.vz*=k;d.vy*=k;d.y+=dky;}else d.vy-=9.8*dt*3;
  d.x+=d.vx*dt;d.y+=d.vy*dt;d.z+=d.vz*dt;d.g.position.set(d.x,d.y,d.z);d.g.rotation.z+=d.rz*dt*(inSpace?.5:1);d.g.rotation.x+=d.rx*dt*(inSpace?.5:1);}
 // rocket pose
 let jx=0,jz=0;
 if(mode==='flight'&&fl&&fl.phase==='shake'&&!RM){const amp=.12+.5*clamp((1.2-fl.d.twr)/.3,0,1);jx=(Math.random()-.5)*amp;jz=(Math.random()-.5)*amp;shake=amp;}else shake=0;
 rkx=jx;rkz=jz;
 if(mode==='flight'||mode==='ended'||mode==='countdown'){
  const a=fl?fl.y:0;visAlt+=(a-visAlt)*Math.min(1,dt*14);rky=vis(visAlt);
 }else rky=0;
 rkSpd+=((rky-prevRky)/Math.max(dt,1e-3)-rkSpd)*Math.min(1,dt*8);prevRky=rky;
 /* engine ignition ramps up over ~2 s instead of switching on at full power */
 if((mode==='countdown'&&cdT<1.2&&cdT>0)||mode==='flight')ignT+=dt;else if(mode!=='ended')ignT=0;
 const ign=sst(ignT/2.2);
 rocketRoot.position.set(rkx,rky,rkz);
 /* Visual only: lean the model to the programmed pitch. The numbers on screen come from the simulation, not from this rotation. */
 rocketRoot.rotation.z=fl&&fl.twoD&&!exploded?-fl.pitch*Math.PI/180:0;
 {const open=(mode==='countdown'&&cdT<2.4)||mode==='flight'||mode==='ended';
  padArms.forEach(w=>{const tg=open?w.k*1.35:0;w.g.rotation.y+=(tg-w.g.rotation.y)*Math.min(1,dt*(open?2.2:1.2));});
  if(mode==='countdown'&&cdT>0&&cdT<2.8&&R){for(let n=nEmit('vent',90,dt);n-->0;){const an=Math.random()*6.28;emit(Math.cos(an)*1.4,.3,Math.sin(an)*1.4,Math.cos(an)*3,1.5+Math.random()*2.5,Math.sin(an)*3,2.6,.9,.93,.98,.9,1,2.2);}}
  if(R&&(mode==='flight'||(mode==='countdown'&&cdT<1.2&&cdT>0))&&rky<75&&!exploded){const f=(1-rky/75)*Math.min(1,ign*1.6+.15);
   for(let n=nEmit('blast',130*f,dt);n-->0;){const an=Math.random()*6.28,sp=5+Math.random()*12;emit(Math.cos(an)*1.5,.4+Math.random()*.6,Math.sin(an)*1.5,Math.cos(an)*sp,.3+Math.random()*1.4,Math.sin(an)*sp,3+Math.random()*1.4,.82,.79,.75,1.5+Math.random()*1.1,1,2.2);}
   for(let n=nEmit('blastF',120*f,dt);n-->0;){const an=Math.random()*6.28,sp=3+Math.random()*6;emit(Math.cos(an)*1.2,.3,Math.sin(an)*1.2,Math.cos(an)*sp,.2+Math.random()*.9,Math.sin(an)*sp,.55+Math.random()*.4,1,.55,.18,.5,0,1.2);}}}
 // flames
 if(rk){
  const live=(mode==='flight'||(mode==='countdown'&&cdT<1.2&&cdT>0))&&fl&&(fl.phase==='burn'||fl.phase==='shake')&&!exploded;
  const nw=performance.now(),vacL=clamp((visAlt-18000)/60000,0,1);vacK+=(vacL-vacK)*Math.min(1,dt*3);
  /* smooth, small flicker (three sines) instead of a fresh random size every frame */
  const fk=RM?1:1+.05*Math.sin(nw/61)+.035*Math.sin(nw/23+1.3)+.02*Math.sin(nw/9.7);
  const coreOn=live&&fl.core.prop>0&&(fl.phase==='burn'||Math.random()<.5);
  const ln=ign*(1+vacK*.25),wd=(.55+.45*ign)*(1+vacK*.25);
  rk.flame.visible=!!coreOn;if(coreOn){rk.flame.scale.set(wd*fk,ln*fk*(fl.phase==='shake'?.5:1),wd*fk);}
  rk.boosters.forEach((b,i)=>{const fb=fl&&fl.boosters[i];b.flame.visible=!!(live&&fb&&fb.attached&&fb.prop>0&&fl.phase==='burn');if(b.flame.visible)b.flame.scale.set(wd*fk,ln*fk,wd*fk);});
  FLM.forEach(m=>{m.uniforms.uTime.value=nw/1000;m.uniforms.uVac.value=vacK;});
  if(coreOn&&fl.phase==='burn'&&ign>.05){const g=ign,air=1-vacK,sp=1+vacK*2.2;
   for(let n=nEmit('cf',170*g,dt);n-->0;)emit(rkx+(Math.random()-.5)*.4,rky-.2,rkz+(Math.random()-.5)*.4,(Math.random()-.5)*3*sp,-12-Math.random()*9,(Math.random()-.5)*3*sp,.5*(1-vacK*.4),1,.6+vacK*.1,.2+vacK*.45,.9,0,.4);
   for(let n=nEmit('cs',60*g*air,dt);n-->0;)emit(rkx+(Math.random()-.5)*.6,rky-1.2,rkz+(Math.random()-.5)*.6,(Math.random()-.5)*2.4,-2.5-Math.random()*2,(Math.random()-.5)*2.4,2.8,.62,.64,.7,1.6,1,2.6);
   rk.boosters.forEach((b,i)=>{const fb=fl.boosters[i];if(fb&&fb.attached&&fb.prop>0){
    for(let n=nEmit('bf'+i,110*g,dt);n-->0;)emit(rkx+b.x+(Math.random()-.5)*.25,rky-.1,rkz+(Math.random()-.5)*.25,(Math.random()-.5)*2,-10-Math.random()*6,(Math.random()-.5)*2,.42,1,.55,.15,.7,0,.4);
    for(let n=nEmit('bs'+i,40*g*air,dt);n-->0;)emit(rkx+b.x,rky-.8,rkz,(Math.random()-.5)*1.6,-2-Math.random()*1.5,(Math.random()-.5)*1.6,2.2,.6,.62,.66,1.2,1,2.4);}});}
 }
 if(exLight){const burn=rk&&mode==='flight'&&fl&&fl.phase==='burn'&&fl.core.prop>0&&!exploded;exLight.intensity=burn?3+Math.random()*1.5:(shake?1.2:0);exLight.position.set(rkx,rky-1.5,rkz);}
 if(fl&&rk&&R){
  if(fl.coreDrop&&!coreDone){coreDone=true;scene.add(rk.low);shed(rk.low,rkx,rky,rkz,0,-3,0,.6,.4);burst(rkx,rky,rkz,70,10,1,.75,.35,.9,0,.9);burst(rkx,rky,rkz,24,5,.85,.86,.92,2.2,1,2.4);
   /* the upper stage gets its own engine bell and the exhaust moves up to it, so it no longer burns from empty air */
   const bm=new THREE.MeshStandardMaterial({color:0x3a3f4a,metalness:.9,roughness:.35,side:THREE.DoubleSide});
   const up=new THREE.Group();up.position.y=2.2;up.add(new THREE.Mesh(new THREE.CylinderGeometry(.5,.5,.06,32),new THREE.MeshStandardMaterial({color:0x1d222c,metalness:.7,roughness:.4}),0,0,0));
   const bell=new THREE.Mesh(lathe(bellPts(.09,.24,.5),24),bm);bell.position.y=-.45;up.add(bell);
   const coreG=rk.parts['core-stage'][0];coreG.add(up);rk.flame.position.y=1.75;}
  if(fl.fairDrop&&!fairDone){fairDone=true;rk.fair.forEach(f=>shed(f.g,rkx,rky+6.1,rkz,f.s*5,2,0,0,-f.s*1.6));burst(rkx,rky+6.1,rkz,36,8,.9,.92,1,.8,0,.9);}
 }
 if(deployT>=0&&rk&&rk.parts['solar-wing']){deployT+=dt;const k=1-Math.pow(1-clamp(deployT/2.2,0,1),3);rk.parts['solar-wing'].forEach(w=>{w.visible=true;w.scale.set(1,1,Math.max(.05,k));});}
 // jettison
 if(fl&&rk&&fl.jett.length){while(fl.jett.length){const b=fl.jett.shift();const i=fl.boosters.indexOf(b);const rb=rk.boosters[i];if(rb&&R){scene.add(rb.g);const sg=Math.sign(rb.x)||1;debris.push({g:rb.g,x:rkx+rb.x,y:rky,z:rkz,vx:sg*6,vy:-2,vz:(Math.random()-.5)*2,rx:(Math.random()-.5)*3,rz:-sg*(1+Math.random()*2),t:0});rb.flame.visible=false;burst(rkx+rb.x,rky,rkz,34,7,1,.7,.3,.8,0,.8);burst(rkx+rb.x,rky,rkz,12,4,.85,.86,.9,1.8,1,2);}}}
 updParticles(dt);
 skyFor(visAlt);
 if(backdrop){const o=curWorld==='earth'?1-clamp(visAlt/2500,0,1):0;backdrop.visible=o>.01;backdrop.material.opacity=o;if(backdrop2){backdrop2.visible=o>.01;backdrop2.material.opacity=o*.8;}
  if(!RM&&o>.01){backdrop.material.map.offset.x+=dt*.0016;if(backdrop2)backdrop2.material.map.offset.x+=dt*.0038;const tt=performance.now()/1000;for(let i=0;i<swayT.length;i++){swayT[i].rotation.z=Math.sin(tt*.8+i*1.7)*.014;swayT[i].rotation.x=Math.cos(tt*.65+i*1.3)*.01;}}}
 animEarth(dt);updDust(dt);
 // camera
 if(!camD){camD=cam.dist;camP=cam.pol;}
 camD+=(cam.dist-camD)*Math.min(1,dt*(RM?30:5));camP+=(cam.pol-camP)*Math.min(1,dt*(RM?30:9));
 let tx=0,ty=3.2,tz=0,dist=camD;if(mode==='build')camTy=3.2;
 if(mode==='flight'||mode==='countdown'){camTy+=(rky+3.2-camTy)*Math.min(1,dt*(mode==='countdown'||RM?60:1.2+400*sst((rky-8)/50)));tx=rkx;ty=camTy;tz=rkz;}
 else if(mode==='ended'){camTy+=(rky+3.2-camTy)*Math.min(1,dt*(RM?60:5));tx=rkx;ty=camTy;tz=rkz;if(fl&&fl.outcome==='ORBIT'||fl&&fl.outcome==='POWER'){if(cam.user<=0){cam.az+=dt*.12;cam.dist=Math.min(cam.dist+dt*4,60);dist=camD;}}}
 if(mode==='build'&&cam.user<=0&&!RM){cam.az+=dt*(view==='hero'?.06:.14);}
 if(cam.user>0)cam.user-=dt;
 const lo=(mode==='flight'&&rky<80&&!RM)?.1*(1-rky/80)*Math.min(1,ign*2):0,sh=shake+lo;const sx=sh&&!RM?(Math.random()-.5)*sh:0,sy=sh&&!RM?(Math.random()-.5)*sh:0;
 camera.position.set(tx+dist*Math.sin(camP)*Math.sin(cam.az)+sx,ty+dist*Math.cos(camP)+sy,tz+dist*Math.sin(camP)*Math.cos(cam.az));
 if(rky<400&&camera.position.y<.9)camera.position.y=.9;
 camera.lookAt(tx,ty,tz);
 {const nt=rky>150?clamp(camD*.35,.1,4.5):.1;nearNow+=(nt-nearNow)*Math.min(1,dt*4);if(Math.abs(camera.near-nearNow)>.01){camera.near=nearNow;camera.updateProjectionMatrix();}}
 stars.position.copy(camera.position);stars.material.uniforms.uTime.value=performance.now()/1000;
 if(mway)mway.position.copy(camera.position);
 if(!RM){const dr=mode==='ended'?.006:.0006+Math.min(.01,Math.abs(rkSpd)*.00004);stars.rotation.y+=dt*dr;if(mway)mway.rotation.y+=dt*dr;}
 R.render(scene,camera);
}

/* ---------- build state ---------- */
function setBuild(nb,addedId,msg){hist.push(clone(build));if(hist.length>60)hist.shift();redo.length=0;build=nb;onChange(addedId,msg);}
function onChange(addedId,msg){rebuildRocket(addedId);renderAll();if(msg){logEv(msg,'');announce(msg+'. Thrust to weight '+evalBuild(build).twr.toFixed(2)+'.');}}
function addPart(id){if(mode!=='build'||!canAdd(build,id))return;const nb=clone(build);nb.counts[id]=(nb.counts[id]||0)+1;blip(520+nb.counts[id]*60,.09,'square',.035);setBuild(nb,id,PBY[id].name+' attached to rocket');}
function rmPart(id){if(mode!=='build'||!(build.counts[id]>0))return;const nb=clone(build);nb.counts[id]--;if(!nb.counts[id])delete nb.counts[id];blip(260,.08,'triangle',.04);setBuild(nb,null,PBY[id].name+' removed');}
function setMat(m){if(mode!=='build'||m===build.mat)return;const nb=clone(build);nb.mat=m;blip(420,.1,'sine',.04);setBuild(nb,null,'Structure switched to '+MATS[m].n);}
let crewPending=false;
function setCrew(n){if(mode!=='build'||n===build.crew)return;if(!crewPending){hist.push(clone(build));redo.length=0;crewPending=true;}build.crew=n;renderGauges();renderExamples();}
function loadBuild(b,label){if(mode!=='build')return;const w=build.world;hist.push(clone(build));redo.length=0;const bu=build.budget,cp=build.comp,pp=build.pitch;build=clone(b);build.world=w;build.budget=bu;build.comp=cp;if(pp)build.pitch=pp;onChange(null,label);}

/* ---------- UI render ---------- */
function gate(id,ok,label,val,sub,frac,mark,stat){return '<div class="g '+(ok===null?'neutral':ok?'':'bad')+'"><div class="gl">'+label+'</div><div class="gv">'+val+'</div><div class="bar"><i style="width:'+clamp(frac*100,0,100)+'%"></i>'+(mark!=null?'<b style="left:'+mark*100+'%"></b>':'')+'</div><div class="gs"><span class="chip">'+(ok===null?'·':ok?'✓':'✕')+' '+stat+'</span><span>'+sub+'</span></div></div>';}
/* A margin always carries its sign and its unit, so a failing gate reads as a shortfall and a
   passing one as headroom. No new classes: it rides in the existing sub-line of the gate card. */
function marginText(v,u){
 const s=v>=0?'+':'\u2212',a=Math.abs(v);
 const n=u==='USD'?money(a):u==='kg'?Math.round(a).toLocaleString('en-US')+' kg':u==='kW'?a.toFixed(1)+' kW':u==='g'?a.toFixed(1)+' g':a.toFixed(2);
 return s+n;
}
function renderGauges(){
 const d=evalBuild(build),G=d.gates,R=gateReport(build),row=id=>R.rows.filter(r=>r.id===id)[0];
 let gen=0,draw=0;for(const p of PARTS){const n=count(build,p.id);if(p.power>0)gen+=n*p.power;else draw-=n*p.power;}
 const f=sim(build);const ap=G.twr.pass?f.maxY/1000:0;
 const eff=efficiency(d);
 /* threshold, then margin, then the fix only when the gate is failing */
 const sub=(id,extra)=>{const r=row(id);return extra+' · margin '+marginText(r.margin,r.unit)+(r.pass?'':' · '+r.fix);};
 const rows=[
  gate('twr',G.twr.pass&&G.struct.pass,'Thrust / weight',d.twr.toFixed(2),sub('twr','min 1.20 · load '+d.loadG.toFixed(1)+' g of '+d.limit.toFixed(1)),d.twr/3,1.2/3,G.twr.pass?(G.struct.pass?'OK':'TOO HIGH'):'TOO LOW'),
  gate('bud',G.budget.pass,'Budget',money(d.cost),sub('budget','ceiling '+money(G.budget.limit)+(build.budget>LIM.budget?' \u00b7 competition cap '+money(LIM.budget):'')),d.cost/(G.budget.limit*1.2),1/1.2,G.budget.pass?'OK':'OVER'),
  gate('mass',G.mass.pass,'Mass',Math.round(d.mass).toLocaleString('en-US')+' kg',sub('mass','limit 5,000 kg'),d.mass/6000,5000/6000,G.mass.pass?'OK':'OVER'),
  gate('pow',G.power.pass,'Net power',(d.power>=0?'+':'')+d.power.toFixed(1)+' kW',sub('power','gen '+gen.toFixed(1)+' · draw '+draw.toFixed(1)),gen>0?draw/gen:1,null,G.power.pass?'SURPLUS':'DEFICIT'),
  gate('days',null,'Build time',d.days.toFixed(1)+' days','crew '+build.crew+' · '+Math.round(d.hours)+' work hours',d.days/60,null,'INFO'),
  gate('apo',G.twr.pass?ap>=100:false,'Est. apogee',G.twr.pass?ap.toFixed(0)+' km':'crash','target 100 km',ap/120,100/120,G.twr.pass?(ap>=100?'100 KM':'SHORT'):'NO LIFT')
 ];
 $('#gauges').innerHTML=rows.join('')+gate('eff',null,'Efficiency index',String(eff),'$'+Math.round(d.cost/Math.max(1,d.payload)).toLocaleString('en-US')+' per kg payload',eff/100,null,'SCORE').replace('<div class="g neutral">','<div class="g neutral" style="grid-column:1/-1">');
 const fails=R.failing.length+(G.twr.pass&&ap<100?1:0);
 const lb=$('#launch');lb.textContent=fails?'Launch anyway ('+fails+' failing)':'Launch';
 renderVehicleSpecs();
}
/* Specification readout of the rocket that is actually on the pad. Everything here comes from
   evalBuild / vehicleReport, so it can never disagree with the gauges or the flight. */
function renderVehicleSpecs(){
 const s=$('#rocket-specs');if(!s)return;
 const r=vehicleReport(build),R=gateReport(build);
 const kg=v=>Math.round(v).toLocaleString('en-US')+' kg';
 const val=g=>g.unit==='USD'?money(g.value):g.unit==='kg'?kg(g.value):g.unit==='x'?g.value.toFixed(2)+' \u00d7':g.unit==='g'?g.value.toFixed(2)+' g':(g.value>=0?'+':'')+g.value.toFixed(1)+' kW';
 const it=(l,v)=>'<div class="spec-item"><div class="spec-label">'+l+'</div><div class="spec-value">'+v+'</div></div>';
 s.innerHTML='<div class="spec-group"><h4>Assembled vehicle</h4><div class="spec-grid">'
  +it('Dry mass',kg(r.dryMass))+it('Propellant',kg(r.propMass))
  +it('Payload',kg(r.payloadMass))+it('Wet mass',kg(r.wetMass))
  +it('Mass margin',(r.massMargin>=0?'+':'\u2212')+kg(Math.abs(r.massMargin)))+it('Ideal delta-v',r.idealDv.toLocaleString('en-US')+' m/s')
  +it('Thrust',Math.round(r.thrust/1000)+' kN')+it('Liftoff TWR',r.twr.toFixed(2)+' \u00d7')
  +it('Net power',(r.power>=0?'+':'')+r.power.toFixed(1)+' kW')+it('Cost',money(r.cost))
  +'</div></div>'
  +'<div class="spec-group"><h4>Requirement check</h4><div class="spec-grid">'
  +R.rows.map(g=>it(g.name,(g.pass?'PASS \u00b7 ':'FAIL \u00b7 ')+val(g))).join('')
  +it('Competition cap',(R.rows.filter(r=>r.id==='budget')[0].competitive?'PASS \u00b7 ':'FAIL \u00b7 ')+money(LIM.budget))
  +'</div></div>'
  +'<p class="fine">Ideal delta-v is the loss-free velocity gain of this vehicle: the same thrust and mass-flow model the flight uses, with gravity and drag removed. The apogee above includes both losses, so it is always lower.</p>'
  +'<p class="fine">Model: drag area Cd\u00b7A = '+DRAG_CDA.toFixed(1)+' m\u00b2 at Mach 2 with an assumed Mach curve (transonic peak) whatever the shape, atmosphere (Earth: US Standard Atmosphere 1976, sea level 1.225 kg/m\u00b3; Mars exponential, 0.020 kg/m\u00b3; Moon vacuum), gravity falling with altitude, liftoff load quoted in standard g. Simplified ascent for learning, not a flight-dynamics tool.</p>';
}
const TABS=[['propulsion','Propulsion'],['power','Power'],['payload','Payload'],['structure','Structure'],['crew','Crew']];
function renderTabs(){$('#tabs').innerHTML=TABS.map(t=>'<button role="tab" id="tab-'+t[0]+'" aria-selected="'+(tab===t[0])+'" data-tab="'+t[0]+'">'+t[1]+'</button>').join('');}
function chips(p){const mm=matFor(build,p);const m=p.dry*mm.m+p.prop;let h='<span>'+Math.round(m)+' kg</span><span>'+money(p.cost*mm.c)+'</span>';if(p.thrust)h+='<span class="pos">'+(p.thrust/1000)+' kN</span>';if(p.power)h+='<span class="'+(p.power>0?'pos':'neg')+'">'+(p.power>0?'+':'')+p.power+' kW</span>';h+='<span>'+p.hours+' h</span>';return h;}
function renderCatalog(){
 const L=$('#catalog');L.setAttribute('aria-labelledby','tab-'+tab);
 if(tab==='structure'){L.innerHTML=Object.keys(MATS).map(k=>{const m=MATS[k];const sel=k===build.mat;return '<div class="card'+(sel?' sel':'')+'"><div class="ct"><b>'+m.n+'</b><span class="cnt">'+(sel?'✓ selected':'')+'</span></div><div class="chips"><span>mass ×'+m.m+'</span><span>cost ×'+m.c+'</span><span>time ×'+m.t+'</span><span>limit '+(3*m.s).toFixed(1)+' g</span><span>heat ×'+m.h+'</span></div><p class="note">'+m.note+'</p><div class="act"><button class="btn" data-mat="'+k+'" '+(sel?'disabled':'')+'>'+(sel?'In use':'Use this')+'</button></div></div>';}).join('')+'<p class="fine">Material changes the dry mass, cost and build time of the capsule, core stage and boosters. Strength sets how many g the structure survives on ascent.</p>';return;}
 if(tab==='crew'){const d=evalBuild(build);L.innerHTML='<div class="card"><div class="ct"><b>Assembly crew</b><span class="cnt">'+build.crew+' people</span></div><label for="crew" class="note">More crew builds faster. Each person above 4 costs $30k.</label><input id="crew" type="range" min="4" max="10" step="1" value="'+build.crew+'"><div class="chips"><span>'+d.days.toFixed(1)+' days</span><span>'+money(Math.max(0,(build.crew-4)*30000))+' extra</span><span>'+Math.round(d.hours)+' work hours</span></div><p class="note">Repeating a part type gets 8% faster each time. Mixing many part types adds 4% integration time each.</p></div>';return;}
 const cats=tab==='propulsion'?['core','propulsion']:[tab];
 L.innerHTML=PARTS.filter(p=>cats.includes(p.cat)).map(p=>{const n=count(build,p.id);const can=canAdd(build,p.id);
  const why=p.booster&&boosterTotal(build)>=2?'Two booster slots are full':(n>=p.max?'Slot full':'');
  return '<div class="card"><div class="ct"><b>'+p.name+'</b><span class="cnt">'+(p.fixed?'included':n+' / '+p.max)+'</span></div><div class="chips">'+chips(p)+'</div><div class="act">'+(p.fixed?'<button class="btn" disabled>Required</button>':'<button class="btn" data-rm="'+p.id+'" '+(n?'':'disabled')+' aria-label="Remove one '+p.name+'">−</button><button class="btn pri" data-add="'+p.id+'" '+(can?'':'disabled')+' title="'+why+'" aria-label="Add '+p.name+'">+ Add</button>')+'</div></div>';}).join('');
}
function renderExamples(){$('#examples').innerHTML=Object.keys(EXAMPLES).map(k=>'<button class="btn" data-ex="'+k+'">'+EXAMPLES[k].name+'</button>').join('');$('#undo').disabled=!hist.length||mode!=='build';$('#redo').disabled=!redo.length||mode!=='build';}
/* ---------- ascent profile selector ---------- */
function renderPitch(){const s=$('#pitchSel');if(!s)return;if(!s.options.length)Object.keys(PITCH_PROGRAMS).forEach(k=>{const o=document.createElement('option');o.value=k;o.textContent=PITCH_PROGRAMS[k].name;s.appendChild(o);});
 s.value=pitchKey(build);s.disabled=mode!=='build';const n=$('#pitchNote');if(n)n.textContent=PITCH_PROGRAMS[pitchKey(build)].note;}
document.addEventListener('change',e=>{if(e.target.id==='pitchSel'&&mode==='build'){const nb=clone(build);nb.pitch=e.target.value;setBuild(nb,null,'Ascent profile: '+PITCH_PROGRAMS[pitchKey(nb)].name);}});
function renderAll(){renderGauges();renderTabs();renderCatalog();renderExamples();renderPitch();}

/* ---------- log & HUD ---------- */
function logEv(s,cls,t){const L=$('#log');const d=document.createElement('div');d.className=cls||'';d.textContent=(t!=null?'T+'+tfmt(t)+'  ':'')+s;L.appendChild(d);while(L.children.length>5)L.removeChild(L.firstChild);if(mode==='build')setTimeout(()=>{if(d.parentNode&&mode==='build')d.remove();},6000);}
function setStatus(s){$('#status').textContent=s;}
function updHUD(){if(!fl)return;const stage=fl.boosters.some(b=>b.attached&&b.prop>0)?'1 · core + boosters':fl.core.prop>0?'2 · core':'coast';
 let p=fl.core.prop;fl.boosters.forEach(b=>{if(b.attached)p+=b.prop;});
 const spd=Math.abs(fl.v);$('#tele').innerHTML='<span class="tip" data-tip="Mission elapsed time since liftoff">T+</span><div>'+tfmt(fl.t)+'</div><span class="tip" data-tip="Height above sea level">Altitude</span><div>'+(fl.y>=1000?(fl.y/1000).toFixed(1)+' km':Math.round(fl.y)+' m')+'</div><span class="tip" data-tip="Current speed relative to the planet">Velocity</span><div>'+Math.round(spd)+' m/s</div><span class="tip" data-tip="Engine thrust as a percentage of maximum">Throttle</span><div>'+(fl.core.prop>0?'100%':'0%')+'</div><span class="tip" data-tip="Active propulsion phase">Stage</span><div>'+stage+'</div><span class="tip" data-tip="Remaining propellant as a percentage of liftoff load">Fuel</span><div>'+Math.round(100*p/prop0)+'%</div><span class="tip" data-tip="Maximum dynamic pressure (peak aerodynamic stress)">Max-Q</span><div>'+(fl.q/1000).toFixed(1)+' kPa</div>'+(fl.twoD?'<span class="tip" data-tip="Horizontal distance from launch site">Downrange</span><div>'+(fl.x/1000).toFixed(1)+' km</div><span class="tip" data-tip="Flight path angle relative to local horizontal and commanded pitch angle">Flight path</span><div>'+fl.gamma.toFixed(0)+'° · pitch '+fl.pitch.toFixed(0)+'°</div>':'');}

/* ---------- flight ---------- */
function setLocked(l){document.querySelectorAll('#bay button,#bay input').forEach(b=>{if(b.classList.contains('mute')||b.closest('.sb-h,.sb-nav,.sb-f'))return;b.disabled=l;});if(!l){renderAll();$('#reset').disabled=false;}}
function launch(){
 if(mode!=='build'||view!=='build')return;closeDeb();actx();
 fl=newFlight(build);prop0=fl.core.prop+fl.boosters.reduce((s,b)=>s+b.prop,0);samples=[];lastSample=-1;simAcc=0;paused=false;visAlt=0;exploded=false;
 flightLog.physicsAt=null;flightLog.visualAt=null;flightLog.visualConverged=false;flightLog.hiddenFrames=0;
 flightLog.hiddenAt=null;flightLog.resumedAt=null;flightLog.outcome=null;
 debris.forEach(d=>scene&&scene.remove(d.g));debris.length=0;rebuildRocket();coreDone=false;fairDone=false;deployT=-1;if(rk&&rk.parts['solar-wing'])rk.parts['solar-wing'].forEach(w=>{w.visible=false;});
 mode='countdown';cdT=5.2;setLocked(true);$('#launch').hidden=true;$('#log').innerHTML='';
 $('#tele').hidden=false;updHUD();$('#speedRow').hidden=false;renderSpeed();$('#hint').textContent='Drag to track flight · Scroll to zoom';setStatus('Countdown');
 cam.dist=17;cam.pol=1.3;announce('Launch sequence started');startRumble();
}
function renderSpeed(){$('#speedRow').innerHTML=[1,6,20,60].map(s=>'<button class="btn" data-speed="'+s+'" aria-pressed="'+(speed===s)+'" style="min-height:32px;padding:5px 10px'+(speed===s?';border-color:var(--thrust)':'')+'">'+s+'× '+(s===1?'real time':'')+'</button>').join('')+'<button class="btn" data-pause="1" aria-pressed="'+paused+'" style="min-height:32px;padding:5px 10px">'+(paused?'Resume':'Pause')+'</button>';}
function tick(dt){
 if(mode==='countdown'){cdT-=dt;const n=Math.ceil(cdT);const c=$('#count');c.hidden=cdT<=0;if(n>=1&&c.textContent!==String(n)){c.textContent=n;c.classList.remove('pop');void c.offsetWidth;c.classList.add('pop');blip(520-n*60,.12,'sine',.04);};if(cdT<=0){c.hidden=true;mode='flight';setStatus('Ascent');ev(fl,'Ignition');flushEv();blip(90,.5,'sawtooth',.06);}return;}
 if(mode!=='flight')return;
 if(!paused){simAcc+=dt*speed;let n=0;while(simAcc>=DT&&n++<400){stepFlight(fl);simAcc-=DT;
  if(fl.t-lastSample>=1){lastSample=fl.t;samples.push({t:fl.t,alt:fl.y/1000,v:fl.v,x:fl.x/1000});}
  if(fl.phase==='done'||fl.phase==='crash'||fl.phase==='breakup'){break;}}}
 flushEv();updHUD();
 let th=0;if(fl.phase==='burn'&&fl.thrusting)th=.7;if(fl.phase==='shake')th=.45;setRumble(th);
 if(fl.phase==='crash'||fl.phase==='breakup'){if(!exploded){exploded=true;if(rkGroup){/* wings break off and keep flying instead of vanishing with the hull */if(rk&&rk.parts['solar-wing'])rk.parts['solar-wing'].forEach(w=>{if(!w.visible)return;const sg=Math.sign(w.position.z)||1;scene.add(w);shed(w,rkx,rky,rkz+sg*.56,0,1,sg*6,sg*2,.8);});rkGroup.visible=false;}explode(rkx,rky,rkz,260);blip(70,.9,'sawtooth',.08);}}
 if(fl.phase==='done'||fl.phase==='crash'||fl.phase==='breakup')endFlight();
}
function flushEv(){if(!fl||!fl.newEvents)return;fl.newEvents.forEach(s=>{const cls=/lost|fail|crash|below/i.test(s)?'bad':/Apogee|Liftoff/.test(s)?'ok':'';logEv(s,cls,fl.t);announce(s);if(/separation|jettison|cutoff|Max-Q/i.test(s))banner(s);});fl.newEvents.length=0;}
function endFlight(){
 if(mode==='ended')return;mode='ended';samples.push({t:fl.t,alt:fl.y/1000,v:fl.v,x:fl.x/1000});stopRumble();$('#speedRow').hidden=true;
 /* Physics completion is recorded separately from the visual one: a hidden tab can finish the
    flight long before a frame is drawn. */
 flightLog.physicsAt=performance.now();flightLog.outcome=fl.outcome;rlAdd(fl.outcome);
 const o=fl.outcome;setStatus(o==='ORBIT'?'100 km milestone reached':o==='PAD_CRASH'?'Lost on pad':o==='BREAKUP'?'Structural failure':o==='POWER'?'Power failure':'Suborbital');
 if(o==='ORBIT'){blip(660,.2,'sine',.05);setTimeout(()=>blip(880,.3,'sine',.05),180);}
 if((o==='ORBIT'||o==='POWER')&&count(build,'solar-wing')){deployT=0;logEv('Solar arrays deployed','ok',fl.t);banner('Solar arrays deployed');}
 const wait=o==='ORBIT'||o==='POWER'?3600:1500;
 debTimer=setTimeout(showDeb,wait);
}

/* ---------- recent launches list ---------- */
const RL_KEY='ng-recent-launches';
function rlSave(e){try{const a=JSON.parse(localStorage.getItem(RL_KEY)||'[]');a.unshift(e);localStorage.setItem(RL_KEY,JSON.stringify(a.slice(0,8)));}catch(x){}}
function rlLoad(){try{return JSON.parse(localStorage.getItem(RL_KEY)||'[]');}catch(x){return [];}}
function rlItem(e){const li=document.createElement('li');li.className=e.ok?'ok':'bad';[['b',e.name],['span',e.desc],['em',e.date]].forEach(p=>{const n=document.createElement(p[0]);n.textContent=p[1];li.appendChild(n);});return li;}
function rlRender(){const ul=$('#rlList');if(!ul)return;rlLoad().slice().reverse().forEach(e=>ul.insertBefore(rlItem(e),ul.firstChild));while(ul.children.length>7)ul.removeChild(ul.lastChild);}
function rlAdd(o){const ul=$('#rlList');const km=Math.round((fl.maxY||0)/1000);
 const ok=o==='ORBIT';const res=ok?'100 km milestone, '+km+' km':o==='PAD_CRASH'?'Lost on the pad':o==='BREAKUP'?'Lost, structure failed at '+km+' km':o==='POWER'?'Power failure at altitude':'Fell short at '+km+' km';
 const d=new Date();const e={name:mission.name||'Untitled',desc:(mission.payload||mission.purp||'Test flight')+' · '+res,ok:ok,date:d.toLocaleDateString('en-US',{month:'short',day:'2-digit'})};
 rlSave(e);if(ul){ul.insertBefore(rlItem(e),ul.firstChild);while(ul.children.length>7)ul.removeChild(ul.lastChild);}}
/* ---------- debrief ---------- */
function gateText(k,g,d,b){
 const m=MATS[b.mat].n;
 if(k==='twr')return g.pass?'Thrust is '+g.value.toFixed(2)+'× the rocket’s weight. The minimum is 1.20.':'Thrust is only '+g.value.toFixed(2)+'× the rocket’s weight. It must be at least 1.20 to leave the pad.';
 if(k==='budget')return g.pass?'Hardware and crew cost '+money(g.value)+', under the '+money(g.limit)+' ceiling.':'Hardware and crew cost '+money(g.value)+', which is '+money(g.value-g.limit)+' over the '+money(g.limit)+' ceiling.';
 if(k==='mass')return g.pass?'Launch mass is '+Math.round(g.value)+' kg, within the 5,000 kg pad limit.':'Launch mass is '+Math.round(g.value)+' kg, which is '+Math.round(g.value-g.limit)+' kg over the pad limit.';
 if(k==='power')return g.pass?'Generation beats consumption by '+g.value.toFixed(1)+' kW.':'Consumption exceeds generation by '+(-g.value).toFixed(1)+' kW. Payloads go dark at altitude.';
 return g.pass?'Liftoff load is '+g.value.toFixed(2)+' g. '+m+' holds up to '+g.limit.toFixed(1)+' g.':'Liftoff load is '+g.value.toFixed(2)+' g but '+m+' only holds '+g.limit.toFixed(1)+' g. The structure breaks on ascent.';
}
const GN={twr:'Thrust-to-weight',budget:'Budget',mass:'Pad mass',power:'Net power',struct:'Structure'};
function chart(label,unit,key,col){
 const W=320,H=130,l=38,b=20,t=8,r=10;const S=samples;const mt=Math.max(1,S[S.length-1].t);let mv=1;S.forEach(s=>{mv=Math.max(mv,s[key]);});
 const X=v=>l+(W-l-r)*v/mt,Y=v=>H-b-(H-b-t)*Math.max(0,v)/mv;
 const pts=S.map(s=>X(s.t).toFixed(1)+','+Y(s[key]).toFixed(1)).join(' ');const e=S[S.length-1];
 const evs=fl.events.filter(x=>/separation|cutoff|jettison/.test(x.s)).map(x=>'<line class="ev" x1="'+X(x.t)+'" x2="'+X(x.t)+'" y1="'+t+'" y2="'+(H-b)+'"/>').join('');
 const yTicks=5;const xTicks=5;
 const yAxis='<g>'+Array.from({length:yTicks},(_,i)=>{const v=mv*(1-i/(yTicks-1));const y=Y(v);return '<line class="tick" x1="'+(l-4)+'" x2="'+l+'" y1="'+y+'" y2="'+y+'"/><text x="'+(l-8)+'" y="'+(y+4)+'" text-anchor="end" font-size="9">'+(key==='alt'?Math.round(v):v.toFixed(1))+'</text>';}).join('')+'</g>';
 const xAxis='<g>'+Array.from({length:xTicks},(_,i)=>{const v=mt*i/(xTicks-1);const x=X(v);return '<line class="tick" x1="'+x+'" x2="'+x+'" y1="'+(H-b)+'" y2="'+(H-b+4)+'"/><text x="'+x+'" y="'+(H-b+16)+'" text-anchor="middle" font-size="9">'+Math.round(v)+'</text>';}).join('')+'</g>';
 return '<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="'+label+' over time, peak '+mv.toFixed(key==='alt'?0:0)+' '+unit+'"><line class="ax" x1="'+l+'" x2="'+l+'" y1="'+t+'" y2="'+(H-b)+'"/><line class="ax" x1="'+l+'" x2="'+(W-r)+'" y1="'+(H-b)+'" y2="'+(H-b)+'"/>'+yAxis+xAxis+evs+'<polyline class="ln" points="'+pts+'"/><circle cx="'+X(e.t)+'" cy="'+Y(e[key])+'" r="3"/><text x="4" y="'+(t+8)+'">'+Math.round(mv)+'</text><text x="4" y="'+(H-b)+'">0</text><text class="x-title" x="'+(W/2)+'" y="'+(H-2)+'" text-anchor="middle" font-size="10" fill="var(--muted)">Time (s)</text><text class="y-title" x="'+(t-12)+'" y="'+(H/2)+'" text-anchor="middle" font-size="10" fill="var(--muted)" transform="rotate(-90,'+(t-12)+','+(H/2)+')">'+label+' ('+unit+')</text></svg>';
}
/* ---------- mission report export ---------- */
function curReport(){return missionReport(build,fl,{name:mission.name,purpose:[mission.payload||mission.purp||'',mission.dest||''].filter(Boolean).join(' to '),samples:samples,generatedAt:new Date().toISOString()});}
function exportReport(kind){
 try{const r=curReport();
  if(kind==='json'){const u=URL.createObjectURL(new Blob([JSON.stringify(r,null,2)],{type:'application/json'}));const a=document.createElement('a');a.href=u;a.download='nitrogravity-report-'+(mission.name||'mission').replace(/[^a-z0-9]+/gi,'-').toLowerCase()+'.json';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),2000);}
  else{const u=URL.createObjectURL(new Blob([reportHTML(r)],{type:'text/html'}));const w=window.open(u,'_blank');if(!w)banner('Pop-up blocked: allow pop-ups to open the printable report');setTimeout(()=>URL.revokeObjectURL(u),60000);}
 }catch(err){banner('Could not build the report: '+err.message);console.error(err);}}

function optCard(){
 const box=$('#optOut');if(!box)return;const obj=($('#optObj')||{}).value||'cost';
 if(!box.dataset.run){box.dataset.run='1';box.insertAdjacentHTML('beforeend','<p class="mcs">Searching and flying dispersed flights...</p>');setTimeout(()=>{optCard();},30);return;}
 delete box.dataset.run;const r=optimizeDesign(build,{objective:obj,n:80,reliability:!!($('#optRel')||{}).checked});window._opt=r.candidates;
 const nm={cost:'cost',efficiency:'efficiency',mass:'mass',time:'build time'}[obj];
 const row=(c,i)=>'<div class="fix"><div><b>'+c.label+'</b><p>'+money(c.cost)+', '+Math.round(c.mass)+' kg, '+c.days.toFixed(1)+' days, efficiency '+c.eff+'. Reaches the 100 km milestone in '+Math.round(c.pOrbit*100)+'% of dispersed flights.</p></div><button class="btn pri" data-optapply="'+i+'">Apply</button></div>';
 box.innerHTML='<p class="mcs">Searched '+r.evaluated+' designs, '+r.feasible+' pass every gate. Your current design: '+money(r.baseline.cost)+', efficiency '+r.baseline.eff+', '+Math.round(r.baseline.pOrbit*100)+'% robust. Ranked by '+nm+'.</p>'
  +(r.candidates.length?'<div class="list">'+r.candidates.map(row).join('')+'</div>':'<p class="fine">No design in this space reliably reaches the 100 km ascent milestone. Try adjusting the educational scenario.</p>')
  +'<button class="btn" data-deb="opt">Search again</button>';
}
/* ---------- trade studies (debrief) ---------- */
function tornadoHTML(){
 const T=tornado(build),mx=Math.max(1,...T.rows.map(r=>Math.max(Math.abs(r.apogeeAtLoKm-T.nominalApogeeKm),Math.abs(r.apogeeAtHiKm-T.nominalApogeeKm))));
 const fmt=(r,v)=>r.unit==='m/s'?v+' m/s':(v===1?'1.00':v.toFixed(2))+'x';
 return '<div class="trn">'+T.rows.map(r=>{const dl=r.apogeeAtLoKm-T.nominalApogeeKm,dh=r.apogeeAtHiKm-T.nominalApogeeKm;const seg=(d,lab)=>'<i class="'+(d>=0?'up':'dn')+'" style="width:'+Math.max(1,Math.round(Math.abs(d)/mx*46))+'%;'+(d>=0?'left:50%':'right:50%')+'" title="'+lab+': '+(d>=0?'+':'')+d.toFixed(1)+' km"></i>';return '<div class="trr"><span>'+r.name+' '+fmt(r,r.lo)+' to '+fmt(r,r.hi)+'</span><div class="trb">'+seg(dl,fmt(r,r.lo))+seg(dh,fmt(r,r.hi))+'</div><em>'+r.swingKm.toFixed(1)+' km</em></div>';}).join('')+'</div><p class="mcs">Apogee change from the nominal '+T.nominalApogeeKm.toFixed(0)+' km when one input moves to each end of its range. Bars right of centre raise apogee.</p>';
}
function sweepRun(){
 const out=$('#swOut');if(!out)return;const xk=$('#swX').value,yk=$('#swY').value;if(xk===yk){out.innerHTML='<p class="fine">Pick two different inputs.</p>';return;}
 const nx=7,ny=7,X=SWEEP_PARAMS[xk],Y=SWEEP_PARAMS[yk],xs=[],ys=[],cells=[];for(let i=0;i<nx;i++)xs.push(X.lo+(X.hi-X.lo)*i/(nx-1));for(let j=0;j<ny;j++)ys.push(Y.lo+(Y.hi-Y.lo)*j/(ny-1));
 let j=0;const b0=build;const step=()=>{const o=$('#swOut');if(!o)return;const row=[];for(let i=0;i<nx;i++)row.push(sweepCell(b0,xk,yk,xs[i],ys[j],'pOrbit',24));cells.push(row);j++;
  if(j<ny){o.innerHTML='<p class="mcs">Running sweep: row '+j+' of '+ny+' ('+ny*nx*24+' flights)</p>';setTimeout(step,0);return;}
  const lab=(P,v)=>P.unit==='m/s'?Math.round(v)+'':v.toFixed(2);
  let h='<div class="tbw"><table class="hm"><tr><th>'+Y.n+' \\ '+X.n+'</th>'+xs.map(v=>'<th>'+lab(X,v)+'</th>').join('')+'</tr>';
  for(let r=ny-1;r>=0;r--)h+='<tr><th>'+lab(Y,ys[r])+'</th>'+cells[r].map(c=>'<td style="background:rgba(70,200,140,'+(.08+.8*c.pOrbit).toFixed(2)+')">'+Math.round(c.pOrbit*100)+'%</td>').join('')+'</tr>';
  o.innerHTML=h+'</table></div><p class="mcs">Chance of reaching the 100 km ascent milestone, 24 seeded flights per cell with all other inputs held nominal. Centre of the grid is not always the design point; read the axes.</p>';};
 out.innerHTML='<p class="mcs">Running sweep...</p>';setTimeout(step,0);
}
function tradeRun(){
 const out=$('#trOut');if(!out)return;const cands=tradeCandidates(build),pts=[];let i=0;const b0=build;
 const step=()=>{const o=$('#trOut');if(!o)return;pts.push(tradePoint(cands[i],60));i++;if(i<cands.length){o.innerHTML='<p class="mcs">Flying design '+i+' of '+cands.length+'...</p>';setTimeout(step,0);return;}
  const front=tradeFront(pts);window._opt=front;
  const cx=pts.map(p=>p.cost),cmin=Math.min(...cx),cmax=Math.max(...cx),W=320,H=170,l=34,bt=22,tp=8,rt=10;const X=v=>l+(W-l-rt)*(cmax>cmin?(v-cmin)/(cmax-cmin):.5),Y=v=>H-bt-(H-bt-tp)*v;
  const fp=front.map(p=>X(p.cost).toFixed(1)+','+Y(p.pOrbit).toFixed(1)).join(' ');
  const svg='<svg viewBox="0 0 '+W+' '+H+'" role="img" aria-label="Cost against simulated chance of reaching 100 km"><line class="ax" x1="'+l+'" x2="'+l+'" y1="'+tp+'" y2="'+(H-bt)+'"/><line class="ax" x1="'+l+'" x2="'+(W-rt)+'" y1="'+(H-bt)+'" y2="'+(H-bt)+'"/>'+[0,.5,1].map(v=>'<text x="2" y="'+(Y(v)+3)+'">'+Math.round(v*100)+'%</text>').join('')+'<text x="'+l+'" y="'+(H-6)+'">'+money(cmin)+'</text><text x="'+(W-rt)+'" y="'+(H-6)+'" text-anchor="end">'+money(cmax)+'</text>'+pts.map(p=>'<circle cx="'+X(p.cost).toFixed(1)+'" cy="'+Y(p.pOrbit).toFixed(1)+'" r="'+(p.pareto?4:2.5)+'" style="fill:'+(p.pareto?'var(--thrust)':'var(--muted)')+';opacity:'+(p.pareto?1:.55)+'"><title>'+p.label+': '+money(p.cost)+', '+Math.round(p.pOrbit*100)+'%</title></circle>').join('')+'<polyline class="ln" points="'+fp+'" style="stroke:var(--thrust);stroke-width:1.2;stroke-dasharray:3 3;fill:none"/></svg>';
  o.innerHTML='<div class="charts">'+svg+'</div><p class="mcs">'+pts.length+' designs pass every gate. Orange points are on the front: nothing else is both cheaper and more likely to reach the 100 km ascent milestone.</p><div class="list">'+front.map((p,k)=>'<div class="fix"><div><b>'+p.label+'</b><p>'+money(p.cost)+', '+Math.round(p.mass)+' kg, reaches the 100 km milestone in '+Math.round(p.pOrbit*100)+'% of dispersed flights.</p></div><button class="btn pri" data-optapply="'+k+'">Apply</button></div>').join('')+'</div>';};
 out.innerHTML='<p class="mcs">Flying '+cands.length+' designs...</p>';setTimeout(step,0);
}
function mcCard(){
 const box=$('#mcOut');if(!box)return;const rel=!!($('#mcRel')||{}).checked;const r=monteCarlo(build,{n:300,reliability:rel});const mx=Math.max(1,...r.hist.bins);
 const bars=r.hist.bins.map((c,i)=>{const lo=r.hist.lo+i*r.hist.width;const ok=lo+r.hist.width>=TARGET_ALT/1000;return '<i style="height:'+Math.max(2,Math.round(c/mx*56))+'px" class="'+(ok?'hi':'')+'" title="'+lo.toFixed(0)+' km: '+c+' flights"></i>';}).join('');
 const pc=x=>Math.round(x*100)+'%';
  box.innerHTML='<div class="mcg"><div><b>'+pc(r.pOrbit)+'</b><span>chance of reaching 100 km</span></div><div><b>'+r.apogeeKm.p50.toFixed(0)+' km</b><span>median apogee</span></div><div><b>'+r.apogeeKm.p5.toFixed(0)+'–'+r.apogeeKm.p95.toFixed(0)+' km</b><span>90% of flights</span></div></div>'
  +'<div class="mch" role="img" aria-label="Apogee histogram">'+bars+'</div><div class="mcs">Apogee, '+r.hist.lo.toFixed(0)+' to '+(r.hist.lo+r.hist.width*r.hist.bins.length).toFixed(0)+' km. Orange bars reach 100 km.</div>'
  +(r.failureModes?'<div class="mcs">Random part failures counted: core engine '+Math.round(r.failureModes.rates.coreOut*1000)/10+'% per flight, each booster '+Math.round(r.failureModes.rates.boosterOut*1000)/10+'%, structure strength scatter '+Math.round(r.failureModes.rates.structSigma*100)+'%. '+r.failureModes.coreOut.count+' flights lost the core engine, '+r.failureModes.boosterOut.count+' lost a booster, '+r.failureModes.structural.breakups+' broke up. Without injected failure the 100 km reach rate is '+Math.round(r.failureModes.noInjectedFailure.pOrbitGiven*100)+'%. These rates are assumptions, not engine data.</div>':'')
  +'<div class="mcs">Most sensitive to: '+r.sens.slice(0,3).map(x=>({thrust:'thrust',isp:'Isp',drag:'drag',mass:'dry mass',rho:'air density',wind:'wind'})[x.input]+' ('+(x.corr>0?'+':'−')+Math.abs(x.corr).toFixed(2)+')').join(', ')+'.</div>';
}
function showDeb(){
 const d=fl.d,o=fl.outcome,G=d.gates,eff=efficiency(d);const allOk=d.allPass&&o==='ORBIT';
 let head,cls,sub;
 if(allOk){head='100 km ascent milestone reached. Payload online.';cls='ok';sub='Simulation objective achieved';}
 else if(o==='ORBIT'||o==='POWER'){head=o==='POWER'?'Mission lost: power starvation.':'Reached the 100 km milestone, but the design broke the rules.';cls=o==='POWER'?'bad':'warn';sub=o==='POWER'?'Failed at altitude':'Rule violation';}
 else if(o==='PAD_CRASH'){head='Liftoff failed: not enough thrust.';cls='bad';sub='Lost on the pad';}
 else if(o==='BREAKUP'){head='Structure failed under load.';cls='bad';sub='Lost in flight';}
 else{head='Ran out of delta-v at '+(fl.maxY/1000).toFixed(0)+' km.';cls='bad';sub='Suborbital';}
 const gates=Object.keys(G).map(k=>'<div class="gc'+(G[k].pass?'':' fail')+'"><div class="t"><span>'+GN[k]+'</span><em>'+(G[k].pass?'✓ Pass':'✕ Fail')+'</em></div><div class="v">'+({twr:G[k].value.toFixed(2),budget:money(G[k].value),mass:Math.round(G[k].value)+' kg',power:(G[k].value>=0?'+':'')+G[k].value.toFixed(1)+' kW',struct:G[k].value.toFixed(2)+' g'})[k]+'</div><p>'+gateText(k,G[k],d,build)+'</p></div>').join('');
 const asc=G.twr.pass?'<div class="gc'+(fl.maxY>=100000?'':' fail')+'"><div class="t"><span>Ascent</span><em>'+(fl.maxY>=100000?'✓ Reached 100 km':'✕ Short')+'</em></div><div class="v">'+(fl.maxY/1000).toFixed(1)+' km apogee'+(fl.twoD?' · '+(fl.x/1000).toFixed(1)+' km downrange':'')+'</div><p>'+(fl.maxY>=100000?'Enough delta-v to reach the 100 km altitude milestone.':'The propellant ran out too early. Cut mass or add thrust and fuel.')+'</p></div>':'';
 const cmp=lastRun?['cost','days','eff'].map(k=>{const dv=({cost:d.cost-lastRun.cost,days:d.days-lastRun.days,eff:eff-lastRun.eff})[k];const good=k==='eff'?dv>0:dv<0;const name={cost:'Cost',days:'Build time',eff:'Efficiency'}[k];const txt=k==='cost'?(dv>=0?'+':'−')+money(Math.abs(dv)):k==='days'?(dv>=0?'+':'−')+Math.abs(dv).toFixed(1)+' d':(dv>=0?'+':'')+dv;return '<span class="d '+(dv===0?'':good?'up':'dn')+'">'+name+' '+txt+'</span>';}).join(''):'<span class="d">First attempt</span>';
 let fixes='';
 if(!allOk){const adv=advise(build);fixes=adv.length?adv.map((a,i)=>'<div class="fix"><div><b>'+a.label+'</b><p>'+(a.fixed.length?'Fixes '+a.fixed.map(x=>(FAIL_TXT(x)||x).toLowerCase()).join(', ')+'. ':'')+(a.left.length?'Still failing: '+a.left.map(x=>(FAIL_TXT(x)||x).toLowerCase()).join(', ')+'. ':'Clears every check. ')+'New thrust-to-weight '+a.d.twr.toFixed(2)+', cost '+money(a.d.cost)+'.</p></div><button class="btn pri" data-apply="'+i+'">Apply</button></div>').join(''):'<p class="fine">No single change fixes this. Try an example design or reset.</p>';}
 else{const imp=improve(build);fixes=imp.length?imp.map((a,i)=>'<div class="fix"><div><b>'+a.label+'</b><p>Efficiency '+eff+' → '+a.eff+'. Cost '+money(a.d.cost)+', build time '+a.d.days.toFixed(1)+' days.</p></div><button class="btn pri" data-apply="'+i+'">Apply</button></div>').join(''):'<p class="fine">No single swap beats this design. Strong build.</p>';window._imp=imp;}
 window._adv=allOk?window._imp:advise(build);
 lastRun={cost:d.cost,days:d.days,eff:eff};
 const el=$('#deb');
 el.innerHTML='<div class="sheet"><div class="head '+cls+'"><small>'+sub+' · Mission debrief</small><h2 id="debT">'+head+'</h2></div>'
  +'<div class="deltas"><span class="d">Efficiency index '+eff+'</span><span class="d">'+money(d.cost)+'</span><span class="d">'+d.days.toFixed(1)+' days to build</span><span class="d">'+Math.round(d.mass)+' kg</span>'+(fl.maxQ>0?'<span class="d">Max-Q '+(fl.maxQ/1000).toFixed(1)+' kPa at '+(fl.maxQAlt/1000).toFixed(1)+' km, Mach '+fl.maxQMach.toFixed(1)+'</span>':'')+cmp+'</div>'
  +'<div class="grid2">'+gates+asc+'</div>'
  +(samples.length>2?'<div class="charts">'+chart('Altitude','km','alt')+chart('Velocity','m/s','v')+'</div>':'')
  +(()=>{if(build.world&&build.world!=='earth')return '';const M=transferCheck(build,'moon'),R=transferCheck(build,'mars');if(!M||!R)return '';const k=x=>(x/1000).toFixed(2);const days=x=>x<30?x.toFixed(1)+' days':Math.round(x)+' days';return '<div class="mc"><h3>Beyond the 100 km milestone: Moon and Mars</h3><p class="mcn">Patched-conic Hohmann estimates (circular, coplanar orbits, no gravity losses beyond low Earth orbit). Parking orbit 300 km; capture orbit 100 km at the Moon, 300 km at Mars.</p><div class="tbw"><table class="tb"><tr><th>Leg</th><th>Moon</th><th>Mars</th></tr><tr><td>Ground to low Earth orbit</td><td>'+k(M.legs[0].dvMs)+' km/s</td><td>'+k(R.legs[0].dvMs)+' km/s</td></tr><tr><td>Departure burn</td><td>'+k(M.legs[1].dvMs)+' km/s</td><td>'+k(R.legs[1].dvMs)+' km/s</td></tr><tr><td>Capture burn</td><td>'+k(M.legs[2].dvMs)+' km/s</td><td>'+k(R.legs[2].dvMs)+' km/s</td></tr><tr><th>Total</th><th>'+k(M.totalMs)+' km/s</th><th>'+k(R.totalMs)+' km/s</th></tr><tr><td>Cruise</td><td>'+days(M.transferDays)+'</td><td>'+days(R.transferDays)+', window every '+Math.round(R.windowDays)+' days</td></tr><tr><td>This vehicle can deliver</td><td>'+k(M.vehicleIdealMs)+' km/s</td><td>'+k(R.vehicleIdealMs)+' km/s</td></tr><tr><td>Short by</td><td>'+k(M.shortfallMs)+' km/s</td><td>'+k(R.shortfallMs)+' km/s</td></tr><tr><td>Extra upper-stage propellant for '+Math.round(M.payloadKg)+' kg of payload (Isp '+M.isp+' s, tanks ignored)</td><td>'+Math.round(M.upperStagePropKg)+' kg</td><td>'+Math.round(R.upperStagePropKg)+' kg</td></tr></table></div></div>';})()
  +(()=>{const tl=missionTimeline(fl),bd=deltaVBudget(fl),R=x=>Math.round(x);if(!tl.length)return '';const row=(n,v,note)=>'<tr><td>'+n+'</td><td>'+R(v)+' m/s</td><td>'+note+'</td></tr>';return '<div class="mc"><h3>Mission timeline</h3><div class="tbw"><table class="tb"><tr><th>T+</th><th>Event</th><th>Altitude</th><th>Speed</th><th>Mass</th></tr>'+tl.map(r=>'<tr><td>'+r.t.toFixed(0)+' s</td><td>'+r.text+'</td><td>'+r.altKm.toFixed(1)+' km</td><td>'+R(r.speedMs)+' m/s</td><td>'+R(r.massKg)+' kg</td></tr>').join('')+'</table></div><h3 style="margin-top:14px">Delta-v budget to engine cutoff</h3><div class="tbw"><table class="tb"><tr><th>Item</th><th>Delta-v</th><th>What it is</th></tr>'+row('Ideal (vacuum)',bd.idealMs,'What the propellant could give with no gravity or air')+row('Gravity loss',-bd.gravityLossMs,'Fighting gravity while thrusting')+row('Drag loss',-bd.dragLossMs,'Air resistance')+row('Back-pressure loss',-bd.backPressureLossMs,'Engines throttled by ambient air')+row('Steering loss',-bd.steeringLossMs,'Thrust not along the flight path')+row('Other',-bd.otherMs,'Rounding and centrifugal relief')+'<tr><th>Speed at cutoff</th><th>'+R(bd.speedAtCutoffMs)+' m/s</th><th></th></tr></table></div></div>';})()
  +(fl.orbit?'<div class="mc"><h3>Orbital insertion</h3><p class="mcn">The orbit the vehicle would coast on from engine cutoff. Spherical, non-rotating world, no drag after cutoff. The mission goal above is still the 100 km line.</p><div class="mcg"><div><b>'+(fl.orbit.apogeeKm==null?'escape':Math.round(fl.orbit.apogeeKm)+' km')+'</b><span>apogee</span></div><div><b>'+(fl.orbit.perigeeKm==null?'n/a':(fl.orbit.perigeeKm<0?'below surface':Math.round(fl.orbit.perigeeKm)+' km'))+'</b><span>perigee</span></div><div><b>'+Math.round(fl.orbit.horizontalSpeed)+' m/s</b><span>sideways speed (circular here: '+Math.round(fl.orbit.circularSpeedHere)+')</span></div></div><p class="mcs">'+fl.orbit.verdict+'</p></div>':'')
  +(()=>{const sb=stageBudget(build);return sb.stages.length?'<div class="mc"><h3>Stage budget (vacuum)</h3><p class="mcn">Thrust and Isp are vacuum values. In air the engines lose thrust to back-pressure (core 10%, boosters 7% at sea level), so real ascent delta-v is lower.</p><div class="tbw"><table class="tb"><tr><th>Phase</th><th>Burn</th><th>Delta-v</th><th>Mass in &rarr; out</th><th>T/W at ignition</th></tr>'+sb.stages.map(r=>'<tr><td>'+r.name+'</td><td>'+r.burn.toFixed(0)+' s</td><td>'+Math.round(r.dv)+' m/s</td><td>'+Math.round(r.m0)+' &rarr; '+Math.round(r.m1)+' kg</td><td>'+r.twr0.toFixed(2)+'</td></tr>').join('')+'<tr><th>Total</th><th></th><th>'+Math.round(sb.totalDv)+' m/s</th><th></th><th></th></tr></table></div></div>':'';})()
  +'<div class="mc"><h3>Trade studies</h3><p class="mcn">What moves the result most, and what it costs to be robust. Same flight model, seeded, so results repeat.</p>'+tornadoHTML()+'<h3 style="margin-top:14px">Two-input sweep</h3><div id="swOut"><select id="swX" aria-label="Horizontal input">'+Object.keys(SWEEP_PARAMS).map(k=>'<option value="'+k+'"'+(k==='thrust'?' selected':'')+'>'+SWEEP_PARAMS[k].n+'</option>').join('')+'</select> by <select id="swY" aria-label="Vertical input">'+Object.keys(SWEEP_PARAMS).map(k=>'<option value="'+k+'"'+(k==='drag'?' selected':'')+'>'+SWEEP_PARAMS[k].n+'</option>').join('')+'</select> <button class="btn" data-deb="sweep">Run sweep</button></div><h3 style="margin-top:14px">Cost against robustness</h3><div id="trOut"><button class="btn" data-deb="trade">Compare every design</button></div></div>'
  +'<div class="mc"><h3>Design optimizer</h3><p class="mcn">Tries every booster mix and structural material with your payload and crew kept as they are. A design only counts if it passes every gate and reaches the 100 km ascent milestone in at least 90% of dispersed flights.</p><div id="optOut"><select id="optObj" aria-label="Optimize for"><option value="cost">Lowest cost</option><option value="efficiency">Best efficiency</option><option value="mass">Lowest mass</option><option value="time">Fastest build</option></select> <label class="mcs"><input type="checkbox" id="optRel"> Count random part failures</label> <button class="btn" data-deb="opt">Find best designs</button></div></div>'
  +'<div class="mc"><h3>Dispersion analysis (Monte Carlo)</h3><p class="mcn">Re-flies this design 300 times with assumed small errors in thrust, Isp, drag, mass, air density and wind. Spreads are assumptions, not measured data.</p><div id="mcOut"><label class="mcs"><input type="checkbox" id="mcRel" checked> Include random part failures (engine out, booster out, weaker structure)</label> <button class="btn" data-deb="mc">Run 300 flights</button></div></div>'
  +'<div><h3 style="font:600 12px var(--display);letter-spacing:.16em;text-transform:uppercase;color:var(--muted);margin:0 0 8px">'+(allOk?'Make it cheaper, faster or more efficient':'What to change')+'</h3><div class="list">'+fixes+'</div></div>'
  +'<div class="row"><button class="btn pri" data-deb="rebuild">Rebuild this design</button><button class="btn" data-deb="replay">Launch again</button><button class=\"btn\" data-deb=\"rjson\">Download report (JSON)</button><button class=\"btn\" data-deb=\"rprint\">Open printable report</button></div></div>';
 el.hidden=false;el.scrollTop=0;const f=$('[data-deb=rebuild]',el);if(f)f.focus({preventScroll:true});announce(head);
}
/* ---------- engineering validation report ---------- */
function fmtV(v){return typeof v==='number'?(Math.abs(v)>=1000?v.toFixed(1):String(+v.toPrecision(7))):String(v);}
function openValidation(){
 const dlg=$('#valDlg');dlg.textContent='';const rows=validationReport();const bad=rows.filter(r=>!r.pass).length;
 const box=document.createElement('div');box.className='val-box';
 const mk=(t,c,x)=>{const e=document.createElement(t);if(c)e.className=c;if(x!=null)e.textContent=x;return e;};
 const close=mk('button','val-x','Close');close.addEventListener('click',closeValidation);box.appendChild(close);
 const h=mk('h2',null,'Engineering validation');h.id='valT';box.appendChild(h);
 box.appendChild(mk('p',null,'These checks run in your browser, on the same functions the simulator uses, against reference values worked out by hand. They test the implemented model against textbook equations. They do not validate it against real launch data.'));
 box.appendChild(mk('div','val-sum '+(bad?'bad':'good'),bad?bad+' of '+rows.length+' checks FAILED':'All '+rows.length+' checks passed'));
 const t=mk('table','val-t');const hd=mk('tr');['Check','Expected','Actual','Tolerance','Result'].forEach(x=>hd.appendChild(mk('th',null,x)));t.appendChild(hd);
 let firstFailRow=null;
 rows.forEach(r=>{const tr=mk('tr');const c0=mk('td',null,r.name+(r.note?'  ('+r.note+')':''));
  tr.appendChild(c0);tr.appendChild(mk('td',null,fmtV(r.expected)+(r.unit?' '+r.unit:'')));tr.appendChild(mk('td',null,fmtV(r.actual)+(r.unit&&typeof r.actual==='number'?' '+r.unit:'')));
  tr.appendChild(mk('td',null,typeof r.tol==='number'?'± '+fmtV(r.tol):r.tol));tr.appendChild(mk('td',r.pass?'p':'f',r.pass?'PASS':'FAIL'));t.appendChild(tr);
  if(!r.pass&&!firstFailRow)firstFailRow=tr;});
 box.appendChild(t);
 try{const A=validateAgainstFlight(null,'standard'),G=validateAgainstFlight(null,'gentle');
  box.appendChild(mk('h2',null,'Comparison with a real flight'));
  box.appendChild(mk('p',null,'The model is pointed at the Apollo 11 Saturn V first stage built from NASA published masses, thrust and burn time, flown to engine cutoff, and compared with the published flight. This shows how far the model is from one real rocket. It is not a pass or fail test, and one vehicle does not validate the whole model.'));
  const t2=mk('table','val-t');const h2=mk('tr');['Quantity','Published','Model, standard pitch','Error','Model, gentle pitch','Error'].forEach(x=>h2.appendChild(mk('th',null,x)));t2.appendChild(h2);
  const f1=(v,u)=>(Math.abs(v)>=100?Math.round(v):v.toFixed(1))+' '+u,pc=e=>e==null||!isFinite(e)?'n/a':(e>0?'+':'')+Math.round(e)+'%';
  A.rows.forEach((r,i)=>{const g=G.rows[i],tr=mk('tr');tr.appendChild(mk('td',null,r.name));tr.appendChild(mk('td',null,f1(r.published,r.unit)));tr.appendChild(mk('td',null,f1(r.model,r.unit)));tr.appendChild(mk('td',Math.abs(r.errorPct)<=15?'p':'f',pc(r.errorPct)));tr.appendChild(mk('td',null,f1(g.model,g.unit)));tr.appendChild(mk('td',Math.abs(g.errorPct)<=15?'p':'f',pc(g.errorPct)));t2.appendChild(tr);});
  box.appendChild(t2);
  box.appendChild(mk('p',null,'Assumed, because the sources do not give them: drag area (Cd 0.4 at Mach 2 on the 10.09 m diameter), the pitch program (the flown one is not in the sources, so two stock programs are shown and neither is tuned), and a sea-level thrust fraction of 0.90. Green means within 15%. Altitude, speed and flight-path angle at cutoff depend heavily on the pitch program. Sources: '+A.sources.join('; ')+'.'));
 }catch(err){console.error(err);}
 box.appendChild(mk('h2',null,'Model assumptions and limits'));
 const ul=mk('ul');MODEL_ASSUMPTIONS.forEach(x=>ul.appendChild(mk('li',null,x)));box.appendChild(ul);
 dlg.appendChild(box);dlg.hidden=false;close.focus();
 if(firstFailRow)requestAnimationFrame(()=>firstFailRow.scrollIntoView({block:'center',behavior:'smooth'}));}
function closeValidation(){const d=$('#valDlg');d.hidden=true;const b=$('#valBtn');if(b)b.focus();}
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('#valDlg').hidden)closeValidation();});
document.addEventListener('click',e=>{const d=$('#valDlg');if(e.target===d)closeValidation();if(e.target.closest&&e.target.closest('[data-val]'))openValidation();});
function closeDeb(){clearTimeout(debTimer);$('#deb').hidden=true;}
function backToBuild(){closeDeb();mode='build';fl=null;exploded=false;visAlt=0;rky=0;if(R){debris.forEach(d=>scene.remove(d.g));debris.length=0;P.life.fill(0);rebuildRocket();rkGroup.visible=true;coreDone=fairDone=false;deployT=-1;}
 $('#log').innerHTML='';$('#tele').hidden=true;$('#speedRow').hidden=true;$('#count').hidden=true;$('#launch').hidden=false;$('#hint').textContent='Drag to track flight · Scroll to zoom · L to launch';setStatus('Build');cam.dist=17;cam.pol=1.32;cam.user=0;stopRumble();setLocked(false);}

/* ---------- hero, nav, worlds ---------- */
const COPY={
 earth:{eye:'Mission : <b>Reach the 100 km milestone</b>',t:'Earth',c:'Our home world pulls hard: 9.81 m/s² and a thick atmosphere that fights every metre of the climb. Design a rocket that beats gravity, drag and the budget, then fly it.',s:[['Surface gravity','9.81','m/s²'],['Air density','1.225','kg/m³'],['Planet radius','6,371','km'],['Planet type','Terrestrial','']]},
 moon:{eye:'Mission : <b>Lunar ascent</b>',t:'Moon',c:'One sixth of Earth’s gravity and no air at all. Thrust is easy here, so the real test is building light, cheap and fast. Watch the Earth hang in the black sky.',s:[['Surface gravity','1.62','m/s²'],['Air density','Vacuum',''],['Planet radius','1,737','km'],['Body type','Satellite','']]},
 mars:{eye:'Mission : <b>The red frontier</b>',t:'Mars',c:'A dusty, cold world with a very thin atmosphere and 38% of Earth’s gravity. Fewer drag losses, but every kilogram you carry still counts against the budget.',s:[['Surface gravity','3.71','m/s²'],['Air density','0.020','kg/m³'],['Planet radius','3,390','km'],['Planet type','Terrestrial','']]}
};
const WN={earth:'Earth',moon:'Moon',mars:'Mars'};
function countUp(){if(RM)return;document.querySelectorAll('#hStrip b[data-v]').forEach((el,k)=>{const v=el.dataset.v,m=v.match(/^[\d,]*\.?\d+$/);if(!m)return;const dec=(v.split('.')[1]||'').length,end=parseFloat(v.replace(/,/g,'')),t0=performance.now()+500+k*90,dur=1100,com=v.includes(',');
  const fmt=n=>com?n.toLocaleString('en-US',{minimumFractionDigits:dec,maximumFractionDigits:dec}):n.toFixed(dec);el.textContent=fmt(0);
  (function f(t){const p=Math.max(0,Math.min(1,(t-t0)/dur)),e=1-Math.pow(1-p,4);el.textContent=fmt(end*e);if(p<1)requestAnimationFrame(f);else el.textContent=v;})(performance.now());});}
function renderHero(){const w='earth',c=COPY[w];
 $('#wtabs').innerHTML='';
 $('#hEye').innerHTML=c.eye;$('#hCopy').textContent=c.c;
 const ht=$('#hTitle');ht.setAttribute('aria-label',c.t);ht.innerHTML=[...c.t].map((ch,i)=>'<span class="lt" aria-hidden="true" style="--i:'+i+'">'+ch+'</span>').join('');
 $('#hStrip').innerHTML=c.s.map((x,i)=>'<div style="--i:'+i+'"><small>'+x[0]+'</small><b data-v="'+x[1]+'">'+x[1]+'</b>'+(x[2]?'<span class="u">'+x[2]+'</span>':'')+'</div>').join('');
 countUp();
 $('#wsel').innerHTML='';}
function setWorld(w){if(mode!=='build')return;document.body.dataset.world='earth';applyWorld('earth');renderHero();renderAll();}
function setView(v){if(mode!=='build'&&v==='hero')return;view=v;$('#app').classList.toggle('hero',v==='hero');$('#app').classList.toggle('ws',v==='workshop');if(window.NGWS)NGWS.show(v==='workshop');if(v==='workshop'&&innerWidth>900&&bayOpen()&&!wsAuto){wsAuto=1;setBay(false);}document.querySelectorAll('.sb-nav [data-view],#mnav nav [data-view]').forEach(b=>b.setAttribute('aria-current',String(b.dataset.view===v)));renderTop();
 cam.user=0;cam.pol=v==='hero'?1.42:1.32;cam.dist=v==='hero'?(innerWidth<900?34:24):17;if(v==='hero'&&!RM&&camD){camD=cam.dist*1.7;camP=cam.pol-.28;}if(v==='build')renderAll();
 setTimeout(resize,30);}

/* ---------- side panel (engineering bay) ---------- */
function setBay(open){$('#app').classList.toggle('bay-closed',!open);document.querySelectorAll('[data-bay=toggle]').forEach(b=>{const l=open?'Collapse sidebar':'Expand sidebar';b.setAttribute('aria-expanded',String(open));b.setAttribute('aria-label',l);b.title=l;});}
let peekCollapsed=false;
function closePeek(){$('#peek').hidden=true;if(peekCollapsed){peekCollapsed=false;setBay(true);}}
let wsAuto=0;
function renderTop(){const t=$('#tbT'),s=$('#tbS');if(!t)return;t.textContent=view==='hero'?'Mission':view==='workshop'?'3D Workshop':'Build & launch';s.textContent=view==='workshop'?'Model every part by hand':view==='hero'?'Earth launch pad':mission.name+' · '+DESTS[parseDest(mission.dest)].n;}
function bayOpen(){return !$('#app').classList.contains('bay-closed');}

/* ---------- events ---------- */
document.addEventListener('click',e=>{
 const t=e.target.closest('button,[data-tab]');if(!t)return;
 if(t.dataset.demo==='run'){const demo=clone(EXAMPLES.B);demo.name='Example B · 100 km ascent milestone';loadBuild(demo,'Example flight');setView('build');launch();return;}
 if(t.dataset.bay){setBay(t.dataset.bay==='toggle'?!bayOpen():t.dataset.bay==='open');return;}
 if(t.dataset.umSubmit!==undefined){submitUserMat();return;}
 if(t.dataset.pk){pkAct(t.dataset.pk);return;}
 if(t.dataset.pkd){mission.dest=DESTS[t.dataset.pkd].n.toLowerCase();renderPeek();return;}
 if(t.dataset.pkp){const P=PURPS[t.dataset.pkp];mission.purp=P.n.toLowerCase();mission.dest=DESTS[P.dest].n.toLowerCase();renderPeek();return;}
 if(t.dataset.pkm){setMat(t.dataset.pkm);cache.clear();renderPeek();return;}
 if(t.dataset.view){setView(t.dataset.view);return;}
 if(t.dataset.world){setWorld(t.dataset.world);return;}
 if(t.dataset.tab){tab=t.dataset.tab;renderTabs();renderCatalog();return;}
 if(t.dataset.add)return addPart(t.dataset.add);
 if(t.dataset.rm)return rmPart(t.dataset.rm);
 if(t.dataset.mat)return setMat(t.dataset.mat);
 if(t.dataset.ex){return loadBuild(EXAMPLES[t.dataset.ex],'Loaded example '+EXAMPLES[t.dataset.ex].name);}
 if(t.dataset.speed){speed=+t.dataset.speed;renderSpeed();return;}
 if(t.dataset.pause){paused=!paused;renderSpeed();return;}
 if(t.dataset.apply!==undefined){const a=(window._adv||[])[+t.dataset.apply];if(a){backToBuild();setBuild(clone(a.b),null,a.label);}return;}
 if(t.dataset.deb==='rebuild'){backToBuild();return;}
 if(t.dataset.deb==='replay'){backToBuild();launch();return;}
 if(t.dataset.deb==='mc'){mcCard();return;}
 if(t.dataset.deb==='opt'){optCard();return;}
 if(t.dataset.deb==='sweep'){sweepRun();return;}
 if(t.dataset.deb==='trade'){tradeRun();return;}
 if(t.dataset.optapply!==undefined){const a=(window._opt||[])[+t.dataset.optapply];if(a){backToBuild();setBuild(clone(a.b),null,'Optimized: '+a.label);}return;}
 if(t.dataset.deb==='rjson'){exportReport('json');return;}
 if(t.dataset.deb==='rprint'){exportReport('print');return;}
 if(t.id==='launch')return launch();
 if(t.id==='undo'&&hist.length&&mode==='build'){redo.push(clone(build));build=hist.pop();onChange(null,'Undo');return;}
 if(t.id==='redo'&&redo.length&&mode==='build'){hist.push(clone(build));build=redo.pop();onChange(null,'Redo');return;}
 if(t.id==='reset'&&mode==='build'){setBuild(fresh(),null,'Reset to starter build');return;}
 if(t.classList.contains('mute')){muted=!muted;document.querySelectorAll('.mute').forEach(b=>{b.textContent=muted?'Sound off':'Sound on';b.setAttribute('aria-pressed',String(muted));});if(muted)stopRumble();return;}
});
document.addEventListener('change',e=>{if(e.target.id==='crew')crewPending=false;});
document.addEventListener('input',e=>{if(e.target.id==='crew'){setCrew(+e.target.value);const d=evalBuild(build);const c=$('#crew');if(c){const ch=c.parentNode.querySelector('.chips');if(ch)ch.innerHTML='<span>'+d.days.toFixed(1)+' days</span><span>'+money(Math.max(0,(build.crew-4)*30000))+' extra</span><span>'+Math.round(d.hours)+' work hours</span>';const ct=c.parentNode.querySelector('.cnt');if(ct)ct.textContent=build.crew+' people';}}});
document.addEventListener('keydown',e=>{if(e.target.matches&&e.target.matches('input,textarea,select'))return;if(e.ctrlKey||e.metaKey||e.altKey)return;
 const k=e.key.toLowerCase();
 if(k==='escape'&&!$('#deb').hidden){backToBuild();return;}
 if(!$('#deb').hidden)return;
 if(view!=='build')return;
 if(k==='l'&&mode==='build'){launch();}
 else if(k==='r'&&mode==='build'){setBuild(fresh(),null,'Reset to starter build');}
 else if(k==='z'&&mode==='build'){if(e.shiftKey){$('#redo').click();}else{$('#undo').click();}}
});


/* ---------- mission setup side peek ---------- */
build.world='earth';
const mission={name:'Aurora-1',dest:'100 km altitude',purp:'',payload:''};
const STEPS=['Mission','Limits','Materials','Plan'];
const userForm={name:'',rho:'',ys:'',melt:'',k:'',comp:'',use:'',part:'Whole structure',cost:'',err:null,ok:''};
const escA=v=>String(v==null?'':v).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
function userMatForm(){const F=userForm,bad=f=>F.err&&F.err.field===f?' class="bad" aria-invalid="true" aria-describedby="um-err"':'',ferr=f=>F.err&&F.err.field===f?'<small class="ferr" id="um-err" role="alert">'+F.err.msg+'</small>':'';
 const inp=(f,label,ph,hint,mode)=>'<div class="fld"><label for="um-'+f+'">'+label+'</label><input id="um-'+f+'" data-um="'+f+'" type="text"'+(mode?' inputmode="'+mode+'"':'')+' value="'+escA(F[f])+'" placeholder="'+ph+'" autocomplete="off"'+bad(f)+'>'+ferr(f)+(hint?'<small>'+hint+'</small>':'')+'</div>';
 return '<h4>Add your own material</h4><p class="note">Enter the data sheet values for a material you want to test. It is checked against your design like the built-in ones.</p>'
  +'<div class="um">'
  +inp('name','Material name','e.g. Ti-6Al-4V','')
  +'<div class="row2">'+inp('rho','Density (g/cm³)','e.g. 4.43','Aluminium is 2.7.','decimal')+inp('ys','Yield strength (MPa)','e.g. 880','Aluminium is about 250.','decimal')+'</div>'
  +'<div class="row2">'+inp('melt','Melting range','e.g. 1604-1660 C','In °C.')+inp('k','Thermal conductivity (W/m·K)','e.g. 6.7','Aluminium is about 120.','decimal')+'</div>'
  +inp('comp','Composition','e.g. Ti 90, Al 6, V 4','Shares in percent, separated by commas.')
  +'<div class="fld"><label for="um-use">Where it is used</label><input id="um-use" data-um="use" list="um-uses" type="text" value="'+escA(F.use)+'" placeholder="e.g. Crew capsule shell" autocomplete="off"'+bad('use')+'><datalist id="um-uses">'+USES.map(u=>'<option value="'+escA(u.use)+'">').join('')+'</datalist>'+ferr('use')+'</div>'
  +'<div class="fld"><label for="um-part">Rocket attachment</label><select id="um-part" data-um="part"'+bad('part')+'>'+UM_PARTS.map(n=>'<option'+(n===F.part?' selected':'')+'>'+escA(n)+'</option>').join('')+'</select>'+ferr('part')+'<small>The part it goes on. The simulator uses one structure material for the whole rocket.</small></div>'
  +inp('cost','Cost compared with aluminium (optional)','blank = 1','Times aluminium, 0.3 to 4. Build time follows it.','decimal')
  +(F.ok?'<p class="fine" role="status">Added <b>'+escA(F.ok)+'</b> and selected it as the structure material. Change any value and press the button again to update it.</p>':'')
  +'<button class="btn pri" data-um-submit="1">'+(MATS.user?'Update and use this material':'Add and use this material')+'</button>'
  +'<p class="fine">Density, yield strength and melting point set mass, load limit and heat tolerance. Conductivity, composition, use and attachment are recorded with the material and shown on its card.</p></div>';}
function submitUserMat(){const r=userMaterial(userForm);
 if(r.error){userForm.err=r.error;userForm.ok='';renderPeek(true);const el=document.getElementById('um-'+r.error.field);if(el){el.focus();el.scrollIntoView({block:'center'});}return;}
 userForm.err=null;userForm.ok=r.mat.n;cache.clear();
 if(build.mat==='user')renderAll();else setMat('user');
 renderPeek(true);const c=document.getElementById('mat-user');if(c)c.scrollIntoView({block:'center',behavior:'smooth'});}let pkStep=0;
function parseDest(t){t=(t||'').toLowerCase();return /geo|gto|stationary|35/.test(t)?'gto':/sun|sso|polar/.test(t)?'sso':/moon|lunar/.test(t)?'moon':/mars/.test(t)?'mars':'leo';}
function parsePurp(t){t=(t||'').toLowerCase();return /weather|climate|forecast|storm|monsoon/.test(t)?'weather':/comm|tv|internet|broadcast|telecom/.test(t)?'comms':/earth|imag|survey|map|agri|ocean/.test(t)?'earth':/crew|human|astronaut|passenger/.test(t)?'crew':/nav|gps|position/.test(t)?'nav':/science|astro|telescope|research|space/.test(t)?'science':t.trim()?'tech':null;}
const MCOL={'Aluminium':'#9fb3c8','Iron':'#d5dce5','Chromium':'#7fb6c9','Nickel':'#b8c2a6','Titanium':'#7a8496','Carbon fibre':'#4a5262','Epoxy resin':'#c28f5a','Copper':'#d98b5f','Lithium':'#c084fc','Silicon':'#e0c870','Vanadium':'#86efac','Ceramic':'#e0a06a','Stainless steel':'#d5dce5','Magnesium':'#fca5a5'};
const colOf=n=>MCOL[n]||'#64748b';
const VT={yes:'Good fit',maybe:'Maybe',no:'Poor fit'};
const fmt=n=>Math.round(n).toLocaleString('en-US');
function plan(){return recommend({dest:parseDest(mission.dest),purp:parsePurp(mission.purp),payload:mission.payload,budget:build.budget});}
function parseMat(t){t=(t||'').toLowerCase();if(MATS.user&&t.trim()&&t.indexOf(MATS.user.n.toLowerCase())>=0)return 'user';return /lith/.test(t)?'al-lithium':/custom|blend|mix/.test(t)?'custom':/steel|iron/.test(t)?'steel':/titan/.test(t)?'titanium':/carbon|compos|cfrp|fib/.test(t)?'cfrp':/print|3d|additive/.test(t)?'printed':/reclaim|scrap|recycl|reuse/.test(t)?'reclaimed':/alum/.test(t)?'al-standard':null;}
function setBudget(v){build.budget=clamp(Math.round(v),1e6,500e6);cache.clear();renderAll();}
function pkPhotos(){const P=$('.pk-ph');if(P&&!P.querySelector('img')&&IM.length){IM.forEach(b=>{const i=new Image();i.alt='';i.src='data:image/jpeg;base64,'+b;P.insertBefore(i,P.firstChild);});}}
function pkAct(a){const P=$('#peek');
 if(a==='open'){pkStep=0;if(innerWidth>900&&innerWidth<1280&&bayOpen()){peekCollapsed=true;setBay(false);}P.hidden=false;pkPhotos();renderPeek();setTimeout(()=>{const x=$('#f-name');if(x)x.focus();},60);return;}
 if(a==='close'){closePeek();return;}
 if(a==='back'){pkStep=Math.max(0,pkStep-1);renderPeek();return;}
 if(a==='next'){if(pkStep<STEPS.length-1){pkStep++;renderPeek();}else{closePeek();setView('build');renderAll();logEv('Mission '+mission.name+': '+mission.dest+', budget '+money(build.budget),'');}return;}
 if(typeof a==='string'&&a.indexOf('step')===0){pkStep=+a.slice(4);renderPeek();}}
function compBar(c){return '<div class="cbar" role="img" aria-label="Composition">'+c.map(x=>'<i style="width:'+x[1]+'%;background:'+colOf(x[0])+'"></i>').join('')+'</div><div class="cl">'+c.map(x=>'<span><b style="color:'+colOf(x[0])+'">●</b> '+x[0]+' '+x[1]+'%</span>').join('')+'</div>';}
function propRows(k){const p=PROPS[k];if(!p){const m=MATS[k];return '<p class="note">'+(m.note||'')+'</p>';}
 return '<div class="tbw"><table class="tb"><tr><th>Density</th><td>'+p.rho+' g/cm³</td></tr><tr><th>Yield strength</th><td>'+p.ys+' MPa</td></tr><tr><th>Melting range</th><td>'+p.melt+'</td></tr><tr><th>Thermal conductivity</th><td>'+p.k+' W/m·K</td></tr><tr><th>Composition</th><td>'+p.alloy+'</td></tr>'+(MATS[k]&&MATS[k].user?'<tr><th>Where it is used</th><td>'+MATS[k].use+'</td></tr><tr><th>Rocket attachment</th><td>'+MATS[k].part+'</td></tr>':'')+'</table></div><p class="note">'+p.why+'</p>';}
function renderPeek(keep){if($('#peek').hidden)return;renderTop();const top=$('#pkBody').scrollTop;
 $('#pkSteps').innerHTML=STEPS.map((s,i)=>'<button data-pk="step'+i+'" aria-current="'+(i===pkStep)+'" class="'+(i<pkStep?'done':'')+'">'+(i+1)+' '+s+'</button>').join('');
 $('#pkS').textContent='Step '+(pkStep+1)+' of '+STEPS.length+'. All rockets launch from Earth.';
 $('#pkBack').disabled=pkStep===0;$('#pkNext').textContent=pkStep===STEPS.length-1?'Start building':'Next';
 let h='';const B=$('#pkBody');
 if(pkStep===0){
  const dk=parseDest(mission.dest),pk=parsePurp(mission.purp);
  h+='<div class="fld"><label for="f-name">Mission name</label><input id="f-name" data-f="name" type="text" value="'+escA(mission.name)+'" autocomplete="off"></div>'
   +'<div class="fld"><label for="f-dest">Destination</label><input id="f-dest" data-f="dest" type="text" value="'+escA(mission.dest)+'" placeholder="e.g. 100 km altitude, geostationary, Moon" autocomplete="off"><small>Read as <b>'+DESTS[dk].n+'</b> · '+DESTS[dk].alt+'. '+DESTS[dk].note+'</small></div>'
   +'<div class="fld"><label for="f-purp">Purpose of the launch</label><input id="f-purp" data-f="purp" type="text" value="'+escA(mission.purp)+'" placeholder="e.g. weather prediction" autocomplete="off"><small>'+(pk?'Read as <b>'+(PURPS[pk]?PURPS[pk].n:'Technology demo')+'</b>. '+(PURPS[pk]?PURPS[pk].tip:'Treated as a technology demo.'):'Type a purpose, for example weather prediction, communications, earth observation, crew transport or navigation.')+'</small></div>';}
 else if(pkStep===1){
  const pk=PURPS[parsePurp(mission.purp)];const d=evalBuild(build);
  h+='<div class="fld"><label for="f-pl">Payload mass (kg)</label><input id="f-pl" data-f="payload" type="text" inputmode="decimal" value="'+escA(mission.payload)+'" placeholder="'+(pk?pk.pl:'500')+' suggested" autocomplete="off"><small>Satellite or capsule mass the rocket must deliver. Leave blank to use the suggestion.</small></div>'
   +'<div class="fld"><label for="f-bud">Total budget (US dollars)</label><input id="f-bud" data-f="budget" type="text" inputmode="numeric" value="'+Math.round(build.budget)+'" autocomplete="off"><small>Competition ceiling is '+money(LIM.budget)+'. Currently <b>'+money(build.budget)+'</b>.</small></div>'
   +'<div class="fld"><label for="f-crew">Assembly crew (people)</label><input id="f-crew" data-f="crew" type="text" inputmode="numeric" value="'+build.crew+'" autocomplete="off"><small>4 to 10. More people build faster. Each person above 4 costs $30,000.</small></div>'
   +'<div class="use"><b>Starter build right now</b><p>'+money(d.cost)+', '+fmt(d.mass)+' kg, '+d.days.toFixed(0)+' days. This updates as you type.</p></div>';}
 else if(pkStep===2){
  const sel=build.mat,P=PURPS[parsePurp(mission.purp)];
  h+='<div class="fld"><label for="f-mat">Structure material</label><input id="f-mat" data-f="mat" type="text" value="'+(MATS[sel].n||sel)+'" placeholder="e.g. titanium, carbon fibre, custom" autocomplete="off"><small>Read as <b>'+(MATS[sel].n||sel)+'</b>. Type any material below. The cards test each one against your design.</small></div>';
  h+=Object.keys(MATS).map(k=>{const m=MATS[k],r=suitability(k,build);
   return '<div class="opt" id="mat-'+k+'" role="group"><b>'+(m.n||k)+'<span class="vd '+r.verdict+'">'+VT[r.verdict]+'</span>'+(P&&P.mat===k?'<span class="vd yes">Best for purpose</span>':'')+'</b>'+compBar(m.comp||[])+'<div class="cl"><span>Mass x'+m.m.toFixed(2)+'</span><span>Cost x'+m.c.toFixed(2)+'</span><span>Time x'+m.t.toFixed(2)+'</span><span>Strength x'+m.s.toFixed(2)+'</span><span>Heat x'+m.h.toFixed(2)+'</span></div>'+propRows(k)+'<ul class="rs">'+r.reasons.map(x=>'<li class="'+x.k+'">'+x.t+'</li>').join('')+'</ul></div>';}).join('');
  h+=userMatForm();
  h+='<h4>Custom blend</h4><p class="note">Type a share for each ingredient. Totals are scaled to 100%.</p>'+Object.keys(CONST).map(k=>'<div class="cmrow"><label for="cm-'+k+'">'+CONST[k].n+' %</label><input id="cm-'+k+'" data-cm="'+k+'" type="text" inputmode="decimal" value="'+(build.comp[k]||0)+'"></div>').join('');
  h+='<h4>What to use where</h4>'+USES.map(u=>'<div class="use"><b>'+u.use+'</b><p>'+u.why+'</p><div class="pk">'+u.pick.map(p=>'<span>'+(MATS[p].n||p)+'</span>').join('')+'</div></div>').join('');}
 else{
  const R=plan();
  if(R.error){h+='<div class="use"><b>Not reachable</b><p>'+R.error+'</p></div>';}
  else{const P=R.purp,pr=PROPS[R.mat];
   h+='<h4>Suggested design for '+R.dest.n+(P?' · '+P.n:'')+'</h4><div class="kp"><div><small>Liftoff mass</small><b>'+fmt(R.liftoff/1000)+' t</b><em>payload '+fmt(R.payload)+' kg ('+R.mpl+'%)</em></div><div><small>Liftoff thrust</small><b>'+fmt(R.thrustKN)+' kN</b><em>thrust to weight 1.35</em></div><div><small>Build time</small><b>'+R.days+' days</b><em>with a crew of '+build.crew+'</em></div><div><small>Estimated cost</small><b>'+money(R.cost)+'</b><em>'+(R.fits?'within your '+money(R.budget):'over your '+money(R.budget)+' by '+money(R.cost-R.budget))+'</em></div><div><small>Power on board</small><b>'+R.power+' kW</b><em>solar arrays plus battery</em></div><div><small>Delta-v needed</small><b>'+(R.dv/1000).toFixed(1)+' km/s</b><em>includes 1.5 km/s losses</em></div></div>'
    +(R.fits?'':'<div class="use"><b>Over budget</b><p>Raise the budget to at least '+money(R.cost)+', reduce the payload, or choose a nearer destination.</p></div>')
    +'<h4>Stages and fuel</h4><div class="tbw"><table class="tb"><tr><th>Stage</th><th>Fuel</th><th>Propellant</th><th>Dry</th></tr>'+R.rows.map(x=>'<tr><td>'+x.stage+'</td><td>'+x.fuel+'</td><td>'+fmt(x.prop)+' kg</td><td>'+fmt(x.dry)+' kg</td></tr>').join('')+'</table></div>'
    +R.fuels.map(f=>{const F=FUELS[f];return '<div class="use"><b>'+F.n+' · Isp '+F.isp+' s</b><p>'+F.note+'</p><p>Composition: '+F.form+'.</p><p>Reaction: '+F.burn+'.</p><p>Density '+F.rho+' g/cm³. '+F.temp+'</p></div>';}).join('')
    +'<h4>Best material: '+(MATS[R.mat].n||R.mat)+'</h4><div class="use">'+(P?'<p>'+P.tip+'</p>':'')+propRows(R.mat)+'<div class="pk"><button class="btn pri" data-pkm="'+R.mat+'">Use this material</button></div></div>'
    +(P?'<div class="use"><b>Payload instruments</b><p>'+P.inst+'</p></div>':'')
    +'<p class="fine">Planning estimates from the rocket equation with typical stage structure fractions. The simulator launch checks are stricter.</p>';}}
 B.innerHTML=h;B.scrollTop=keep===true?top:0;}
function rePeek(){setTimeout(()=>{const ae=document.activeElement,id=ae&&ae.id;renderPeek();if(id){const el=document.getElementById(id);if(el)el.focus();}},0);}
document.addEventListener('input',e=>{const t=e.target;if(t.dataset&&t.dataset.um&&t.dataset.um in userForm){userForm[t.dataset.um]=t.value;if(userForm.err&&userForm.err.field===t.dataset.um){userForm.err=null;t.classList.remove('bad');t.removeAttribute('aria-invalid');const m=$('#um-err');if(m)m.remove();}}});
document.addEventListener('change',e=>{const t=e.target;if(!t.dataset)return;
 if(t.dataset.f){const f=t.dataset.f;
  if(f==='budget'){setBudget(numOr(t.value,DEFAULT_BUDGET));}
  else if(f==='mat'){const k=parseMat(t.value);if(k)setMat(k);}
  else if(f==='crew'){setCrew(clamp(Math.round(numOr(t.value,4)),4,10));}
  else{mission[f]=t.value;if(f==='purp'){const pk=PURPS[parsePurp(t.value)];if(pk&&!mission.payload&&false){}}}
  if(f!=='name'&&f!=='payload')rePeek();return;}
 if(t.dataset.cm){build.comp[t.dataset.cm]=clamp(numOr(t.value,0),0,100);setCustom(build.comp);cache.clear();if(build.mat==='custom')renderAll();rePeek();}});
document.addEventListener('keydown',e=>{if(e.target.matches&&e.target.closest&&e.target.closest('#peek')&&e.key==='Enter'&&e.target.tagName==='INPUT'){e.target.blur();e.stopPropagation();}
 if(e.key==='Escape'&&!$('#peek').hidden){closePeek();e.stopPropagation();}},true);

/* ---------- main loop and frame lifecycle ----------
   Chromium stops firing requestAnimationFrame when the page is occluded or the window is
   minimised, so neither the physics nor the drawing may depend on it. One clock drives both:
   the rAF loop is the fast path and a watchdog pump covers a stalled loop from the wall clock.
   Physics is authoritative and always advances; drawing is deferred while the tab is hidden and
   picks up again when it is visible. Nothing here can complete a flight: only stepFlight decides. */
let last=performance.now();
const FRAME_BUDGET=.1,PUMP_MS=1000/30,RAF_STALL_MS=250;
const flightLog={frames:0,raf:0,pump:0,drawn:0,hiddenFrames:0,simMs:0,drawMs:0,physicsAt:null,visualAt:null,
 visualConverged:false,hiddenAt:null,resumedAt:null,blurred:null,outcome:null};
let lastRafAt=0;
const simDone=()=>!!fl&&(fl.phase==='done'||fl.phase==='crash'||fl.phase==='breakup')&&!!fl.outcome;
function noteVisual(){
 if(flightLog.visualConverged||!R||!flightLog.drawn||!simDone())return;
 if(Math.abs(vis(fl.y)-rky)<2.5){flightLog.visualConverged=true;flightLog.visualAt=performance.now();}
}
function advance(now,src){
 const dt=Math.min(document.hidden?1:FRAME_BUDGET,Math.max(0,(now-last)/1000));last=now;
 flightLog.frames++;if(src==='raf')flightLog.raf++;else flightLog.pump++;
 let t=performance.now();
 try{tick(dt);}catch(err){console.error(err);}
 const simMs=performance.now()-t;
 flightLog.simMs=flightLog.simMs?flightLog.simMs*.9+simMs*.1:simMs;
 if(document.hidden)flightLog.hiddenFrames++;
 else if(R&&view!=='workshop'){
  t=performance.now();
  try{frame3D(dt);flightLog.drawn++;}catch(err){console.error(err);}
  const d=performance.now()-t;
  flightLog.drawMs=flightLog.drawMs?flightLog.drawMs*.9+d*.1:d;
 }
 noteVisual();
}
function loop(now){lastRafAt=now;advance(now,'raf');requestAnimationFrame(loop);}
function framePump(){const now=performance.now();if(now-lastRafAt<RAF_STALL_MS)return;advance(now,'pump');}
function startFramePump(){if(framePump.timer)return;framePump.timer=setInterval(framePump,PUMP_MS);}
document.addEventListener('visibilitychange',()=>{
 if(document.hidden){flightLog.hiddenAt=performance.now();return;}
 flightLog.resumedAt=performance.now();last=performance.now();
 if(R&&fl){try{frame3D(1/60);flightLog.drawn++;}catch(e){}noteVisual();}
});
window.addEventListener('focus',()=>{last=performance.now();});
window.addEventListener('blur',()=>{flightLog.blurred=performance.now();});
rlRender();init3D();renderAll();renderHero();document.body.dataset.world='earth';setView('hero');logEv('Starter build loaded. Add parts, then launch.','');
window.NG_READY={initialized:true,renderer:!!R,startupMs:Math.round(performance.now())};
window.__ngFlight={
 get status(){
  const done=simDone();
  return {mode,phase:fl&&fl.phase,outcome:fl&&fl.outcome,hidden:!!document.hidden,speed,paused,
   physics:{complete:done,t:fl?fl.t:0,altKm:fl?fl.y/1000:0,maxKm:fl?fl.maxY/1000:0,events:fl?fl.events.slice():[]},
   visual:{frames:flightLog.frames,rafFrames:flightLog.raf,pumpFrames:flightLog.pump,drawn:flightLog.drawn,
    hiddenFrames:flightLog.hiddenFrames,altKm:visAlt/1000,rocketY:rky,lagKm:fl?Math.abs(fl.y-visAlt)/1000:null,
    converged:flightLog.visualConverged,physicsAt:flightLog.physicsAt,visualAt:flightLog.visualAt,
    hiddenAt:flightLog.hiddenAt,resumedAt:flightLog.resumedAt,blurred:flightLog.blurred,
    simMs:+flightLog.simMs.toFixed(2),drawMs:+flightLog.drawMs.toFixed(2)},
   camera:camera?{x:+camera.position.x.toFixed(2),y:+camera.position.y.toFixed(2),z:+camera.position.z.toFixed(2)}:null};
 }};
window.__ng={get mode(){return mode;},get fl(){return fl;},launch,get build(){return build;},
 projectRocket(){if(!camera||!R)return null;const el=$('#stage').getBoundingClientRect();
  const v=new THREE.Vector3(rkx,rky+3,rkz).project(camera);
  return {x:+((v.x*.5+.5)*el.width).toFixed(1),y:+((-.5*v.y+.5)*el.height).toFixed(1),w:el.width,h:el.height,
   onScreen:Math.abs(v.x)<=1&&Math.abs(v.y)<=1&&v.z<=1,rocketY:+rky.toFixed(2),altKm:fl?+fl.y.toFixed(0)/1000:0};}};
requestAnimationFrame(loop);startFramePump();
})();
