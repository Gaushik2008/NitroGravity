/* Workshop view: a 3D modelling bench drawn on a 2D canvas (own software renderer, so it works without WebGL).
   Pick a part, drag its handles or type exact dimensions, watch mass, thrust and stability update, then fly it. */
(function(){
 'use strict';
 const $=(s,r)=>(r||document).querySelector(s),$$=(s,r)=>Array.from((r||document).querySelectorAll(s));
 const root=$('#ws');if(!root||typeof WS==='undefined')return;
 const cv=$('#wsCv'),cx=cv.getContext('2d');
 const K=WS.KINDS,KEY='ng.ws.v1',VKEY='ng.ws.versions',SKINK={tank:1,nose:1,decoupler:1,booster:1,fin:1};
 const FIELDS={
  nose:[['shape','Profile','sel'],['r','Base radius','m',.1,1.25,.01],['L','Length','m',.2,5,.05],['t','Wall','mm',.5,8,.1]],
  payload:[['m','Mass','kg',10,1500,5],['r','Radius','m',.1,1.25,.01],['L','Length','m',.2,4,.05]],
  avionics:[['r','Radius','m',.1,1.25,.01],['L','Length','m',.1,1,.05]],
  decoupler:[['r','Radius','m',.1,1.25,.01],['L','Length','m',.05,.5,.01]],
  tank:[['fuel','Propellant','sel'],['r','Radius','m',.1,1.25,.01],['L','Length','m',.3,8,.05],['t','Wall','mm',.5,12,.1]],
  engine:[['rt','Throat radius','cm',1,12,.1],['eps','Expansion ratio','',4,60,1],['pc','Chamber pressure','MPa',2,25,.5]],
  booster:[['fuel','Propellant','sel'],['r','Radius','m',.1,.6,.01],['L','Tank length','m',.5,5,.05],['t','Wall','mm',.5,8,.1],['rt','Throat radius','cm',1,8,.1],['eps','Expansion ratio','',4,40,1],['pc','Chamber pressure','MPa',2,15,.5],['n','Count','',1,6,1],['lift','Height on body','m',0,6,.05]],
  fin:[['n','Count','',2,6,1],['span','Span','m',.1,1.5,.01],['root','Root chord','m',.1,2,.01],['tip','Tip chord','m',0,1.5,.01],['sweep','Sweep','m',0,1.5,.01],['t','Thickness','mm',2,12,.5],['lift','Height on body','m',0,6,.05]]
 };
 const FUELN={kerolox:'Kerosene + LOX',lh2:'Liquid hydrogen + LOX',solid:'Solid (APCP)',hybrid:'Hybrid'};
 let D=load(),sel=null,A=null,M=null,undo=[],redo=[],wire=false,mode='edit',pb=null,drag=null,raf=0,debrief=null,hand=[];
 const cam={yaw:.7,pitch:.28,dist:12,ty:3.2};
 function load(){try{const s=localStorage.getItem(KEY);if(s)return WS.sanitize(JSON.parse(s));}catch(e){}return WS.TEMPLATES.starter.make();}
 function save(){try{localStorage.setItem(KEY,JSON.stringify(D));}catch(e){}}
 const snap=()=>JSON.stringify(D);
 function push(){undo.push(snap());if(undo.length>60)undo.shift();redo=[];}
 function restore(s){D=WS.sanitize(JSON.parse(s));if(sel&&!D.parts.some(p=>p.id===sel))sel=null;refresh(true);}
 function esc(s){return String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));}
 const fmt=(n,d)=>Number(n).toLocaleString('en-US',{maximumFractionDigits:d==null?0:d,minimumFractionDigits:d==null?0:d});

 /* ---------- analysis + panels ---------- */
 function refresh(full){A=WS.analyze(D);M=WS.mesh(D);save();panels(full);if(Math.abs(A.height-(cam.fh||0))>.01){fitCam(true);cam.fh=A.height;}else fitCam(false);draw();}
 if(window.ResizeObserver)new ResizeObserver(()=>{size();if(A)draw();}).observe(cv);
 function fitCam(force){const h=Math.max(2,A.height);if(force||!cam.set){cam.ty=h/2;cam.dist=Math.max(6,h*1.9);cam.set=1;}}
 function panels(full){
  const L=$('#wsList');
  const rows=[...A.rows].reverse();
  L.innerHTML=rows.map(w=>{const p=w.p,k=K[p.kind];return '<li><button class="ws-row'+(p.id===sel?' on':'')+'" data-sel="'+p.id+'"><i style="background:'+WS.colorOf(D,p)+'"></i><span class="nm">'+esc(p.name||k.name)+'</span><em>'+(SKINK[p.kind]&&p.mat?MATS[p.mat].n+' · ':'')+(p.stage>0?'Stage '+p.stage:(p.kind==='fin'||p.kind==='booster'?'Side':'Top'))+'</em></button></li>';}).join('')||'<li class="ws-empty">No parts yet. Add one below.</li>';
  $('#wsName').value=D.name;
  const s=$('#wsStats'),m=A.mass;
  const nb=A.checks.filter(c=>c.k==='bad').length,chip=A.ok?'<b class="ok">Ready to launch</b>':'<b class="bad">'+nb+' to fix</b>';
  s.innerHTML=[['Launch mass',fmt(m.wet)+' kg'],['Propellant',fmt(m.prop)+' kg'],['Thrust-to-weight',A.twr?A.twr.toFixed(2):'0'],['Delta-v',fmt(A.dv)+' m/s'],['Stability',(A.margin||0).toFixed(1)+' cal'],['Height',A.height.toFixed(1)+' m'],['Cost','$'+(A.cost/1e6).toFixed(2)+'M'],['Build',Math.max(1,Math.round(A.days))+' days']].map(x=>'<div><span>'+x[0]+'</span><b>'+x[1]+'</b></div>').join('')+'<div class="st">'+chip+'</div>';
  $('#wsChecks').innerHTML=A.checks.map(c=>'<li class="'+c.k+'"><i></i><span>'+esc(c.t)+'</span></li>').join('')||'<li class="info"><i></i><span>Add parts to see checks.</span></li>';
  $('#wsUndo').disabled=!undo.length;$('#wsRedo').disabled=!redo.length;$('#wsGo').disabled=!A.ready;$('#wsGo').title=A.ok?'Fly this rocket':A.ready?'Checks are failing. You can still fly it and see what happens.':'Add the missing parts first';
  if(full!==false)inspector();
 }
 function inspector(){
  const box=$('#wsInsp'),p=D.parts.find(q=>q.id===sel);
  if(!p){box.innerHTML='<p class="ws-hint">Select a part in the list or click it in the 3D view to edit its shape, size and material.</p>';return;}
  const k=K[p.kind],q=A.parts.find(z=>z.p===p);
  let h='<h3>'+esc(k.name)+'</h3><label class="f"><span>Name</span><input data-f="name" type="text" maxlength="28" value="'+esc(p.name||'')+'" placeholder="'+k.name+'"></label>';
  if(SKINK[p.kind])h+='<label class="f"><span>Material of this part</span><select data-f="mat"><option value="">Rocket default ('+MATS[D.mat].n+')</option>'+Object.keys(MATS).filter(x=>x!=='custom'||MATS.custom).map(x=>'<option value="'+x+'"'+(p.mat===x?' selected':'')+'>'+MATS[x].n+'</option>').join('')+'</select></label>';
  FIELDS[p.kind].forEach(f=>{const key=f[0];
   if(f[2]==='sel'){const opts=key==='fuel'?Object.keys(FUELN).map(o=>[o,FUELN[o]]):Object.keys(WS.SHAPES).map(o=>[o,WS.SHAPES[o].lab]);
    h+='<label class="f"><span>'+f[1]+'</span><select data-f="'+key+'">'+opts.map(o=>'<option value="'+o[0]+'"'+(p[key]===o[0]?' selected':'')+'>'+o[1]+'</option>').join('')+'</select></label>';}
   else h+='<label class="f"><span>'+f[1]+(f[2]?' <em>'+f[2]+'</em>':'')+'</span><div class="num"><input data-f="'+key+'" data-r="1" type="range" min="'+f[3]+'" max="'+f[4]+'" step="'+f[5]+'" value="'+p[key]+'"><input data-f="'+key+'" type="number" min="'+f[3]+'" max="'+f[4]+'" step="'+f[5]+'" value="'+p[key]+'"></div></label>';});
  if(K[p.kind].stack)h+='<label class="f"><span>Gap below <em>m</em></span><div class="num"><input data-f="dy" data-r="1" type="range" min="0" max="2" step=".05" value="'+p.dy+'"><input data-f="dy" type="number" min="0" max="3" step=".05" value="'+p.dy+'"></div></label>';
  if(p.kind==='engine'||p.kind==='tank'||p.kind==='decoupler'||p.kind==='booster'||p.kind==='fin')h+='<label class="f"><span>Fires or drops in stage</span><select data-f="stage">'+[0,1,2,3,4].map(n=>'<option value="'+n+'"'+(p.stage===n?' selected':'')+'>'+(n?'Stage '+n:'Never (stays on)')+'</option>').join('')+'</select></label>';
  if(q){const r=[];r.push(['Mass',fmt(q.dry,1)+' kg']);if(q.prop)r.push(['Propellant',fmt(q.prop)+' kg']);if(q.F)r.push(['Thrust (vacuum)',fmt(q.F/1000,1)+' kN']);if(q.isp)r.push(['Isp',fmt(q.isp)+' s']);if(q.mdot&&q.prop)r.push(['Burn time',fmt(q.prop/q.mdot)+' s']);
   h+='<dl class="ws-read">'+r.map(x=>'<div><dt>'+x[0]+'</dt><dd>'+x[1]+'</dd></div>').join('')+'</dl>';}
  h+='<div class="ws-btns"><button data-act="up" title="Move up the stack">Up</button><button data-act="down" title="Move down the stack">Down</button><button data-act="dup">Duplicate</button><button data-act="del" class="danger">Delete</button></div>';
  box.innerHTML=h;
 }
 /* field edits */
 function setField(p,key,raw,live){
  let v=raw;const lim=WS.LIMITS[key];
  if(key==='name')v=String(raw).slice(0,28);
  else if(key==='fuel'||key==='shape'||key==='mat')v=raw;
  else{v=parseFloat(raw);if(!isFinite(v))return;const f=(FIELDS[p.kind]||[]).find(x=>x[0]===key);const a=f?f[3]:lim?lim[0]:0,b=f?f[4]:lim?lim[1]:1e9;v=Math.max(a,Math.min(b,v));if(key==='stage'||key==='n')v=Math.round(v);}
  if(p[key]===v)return;if(!live)push();p[key]=v;
 }
 $('#wsInsp').addEventListener('input',e=>{const t=e.target,key=t.dataset.f;if(!key)return;const p=D.parts.find(q=>q.id===sel);if(!p)return;
  if(!drag){push();drag={f:1};}
  setField(p,key,t.value,true);
  if(t.dataset.r)$$('input[data-f="'+key+'"]:not([data-r])',$('#wsInsp')).forEach(n=>n.value=p[key]);else if(t.type==='number')$$('input[data-r][data-f="'+key+'"]',$('#wsInsp')).forEach(n=>n.value=p[key]);
  A=WS.analyze(D);M=WS.mesh(D);save();panels(false);draw();});
 $('#wsInsp').addEventListener('change',e=>{const t=e.target,key=t.dataset.f;if(!key)return;const p=D.parts.find(q=>q.id===sel);if(!p)return;
  if(drag&&drag.f){drag=null;}else{setField(p,key,t.value,false);}
  A=WS.analyze(D);M=WS.mesh(D);save();panels(t.tagName==='SELECT'||t.type==='text'?true:false);draw();if(t.tagName==='SELECT')inspector();});
 $('#wsInsp').addEventListener('click',e=>{const a=e.target.closest('[data-act]');if(!a)return;const i=D.parts.findIndex(p=>p.id===sel);if(i<0)return;push();
  if(a.dataset.act==='del'){D.parts.splice(i,1);sel=null;}
  else if(a.dataset.act==='dup'){const c=JSON.parse(JSON.stringify(D.parts[i]));c.id='p'+Math.random().toString(36).slice(2,7);c.name=c.name?c.name+' copy':'';D.parts.splice(i+1,0,c);sel=c.id;}
  else{const j=a.dataset.act==='up'?i+1:i-1;if(j<0||j>=D.parts.length){undo.pop();return;}const t=D.parts[i];D.parts[i]=D.parts[j];D.parts[j]=t;}
  refresh(true);});
 $('#wsList').addEventListener('click',e=>{const b=e.target.closest('[data-sel]');if(!b)return;sel=b.dataset.sel;panels(true);draw();});
 $('#wsName').addEventListener('change',e=>{push();D.name=e.target.value.slice(0,40)||'My rocket';save();});
 $('#wsAddKind').innerHTML=Object.keys(K).map(k=>'<option value="'+k+'">'+K[k].name+'</option>').join('');
 $('#wsAdd').addEventListener('click',()=>{const kind=$('#wsAddKind').value;push();const p=WS.mk(kind);let at=D.parts.length;
  if(kind==='engine')at=0;else if(K[kind].stack){const i=D.parts.findIndex(q=>q.id===sel);const nose=D.parts.findIndex(q=>q.kind==='nose');at=i>=0&&K[D.parts[i].kind].stack?i+1:(nose>=0?nose:D.parts.length);if(kind==='nose')at=D.parts.length;}
  if(kind==='fin'||kind==='booster')at=D.parts.length;
  D.parts.splice(at,0,p);sel=p.id;refresh(true);});
 $('#wsTpl').innerHTML=Object.keys(WS.TEMPLATES).map(k=>'<option value="'+k+'">'+WS.TEMPLATES[k].name+'</option>').join('');
 $('#wsTplGo').addEventListener('click',()=>{const k=$('#wsTpl').value;commit('Before loading '+WS.TEMPLATES[k].name,true);push();D=WS.TEMPLATES[k].make();sel=null;cam.set=0;refresh(true);fitCam(true);draw();});
 $('#wsUndo').addEventListener('click',()=>{if(!undo.length)return;redo.push(snap());restore(undo.pop());});
 $('#wsRedo').addEventListener('click',()=>{if(!redo.length)return;undo.push(snap());restore(redo.pop());});
 $('#wsExport').addEventListener('click',()=>{const b=new Blob([JSON.stringify(D,null,1)],{type:'application/json'}),a=document.createElement('a');a.href=URL.createObjectURL(b);a.download=(D.name||'rocket').replace(/[^\w-]+/g,'-').toLowerCase()+'.rocket.json';document.body.appendChild(a);a.click();setTimeout(()=>{URL.revokeObjectURL(a.href);a.remove();},500);});
 $('#wsImport').addEventListener('change',e=>{const f=e.target.files[0];if(!f)return;const r=new FileReader();r.onload=()=>{try{const j=JSON.parse(r.result);if(!j||!Array.isArray(j.parts))throw 0;commit('Before import',true);push();D=WS.sanitize(j);sel=null;cam.set=0;refresh(true);fitCam(true);draw();}catch(x){alert('That file is not a Nitro Gravity rocket.');}e.target.value='';};r.readAsText(f);});

 /* Import a drawing or silhouette of a rocket (side view) and build the matching parts. See rocketimg.js. */
 let IMG=null;const imsg=(t,bad)=>{const m=$('#wsImgMsg');m.textContent=t||'';m.classList.toggle('bad',!!bad);};
 const cancelImg=()=>{IMG=null;SRC=null;$('#wsImgPan').hidden=true;};
 $('#wsImg').addEventListener('change',e=>{const f=e.target.files[0];e.target.value='';if(!f)return;cancelImg();imsg('Reading the image...');
  const url=URL.createObjectURL(f),im=new Image();
  im.onerror=()=>{URL.revokeObjectURL(url);imsg('That file is not an image this browser can read.',true);};
  im.onload=()=>{URL.revokeObjectURL(url);
   const sc=Math.min(1,1400/Math.max(im.naturalWidth,im.naturalHeight)),c=document.createElement('canvas');c.width=Math.max(1,Math.round(im.naturalWidth*sc));c.height=Math.max(1,Math.round(im.naturalHeight*sc));
   const x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,c.width,c.height);x.drawImage(im,0,0,c.width,c.height);
   let id;try{id=x.getImageData(0,0,c.width,c.height);}catch(err){imsg('The browser would not let this image be read.',true);return;}
   SRC={w:id.width,h:id.height,data:id.data};showImg(RocketImg.analyze(SRC),true);};
  im.src=url;});

 /* Show the whole drawing with the detected rocket tinted (body blue, fins orange). Clicking another view re-reads from there. */
 let SRC=null;
 function showImg(a,first){
  if(!a.ok){imsg(a.reason,true);if(!first)return;return;}
  IMG=a;imsg(a.note||'Check the tinted view is the side of the rocket. If not, click the side view in the picture.',!!a.note);
  const pc=$('#wsImgCv');pc.width=a.w;pc.height=a.h;const px=pc.getContext('2d'),pd=px.createImageData(a.w,a.h);
  for(let i=0;i<a.w*a.h;i++){const gv=a.gray[i],m=a.mask[i],o=i*4;
   pd.data[o]=m===1?gv*.5:m===2?255:gv;pd.data[o+1]=m===1?gv*.5+110:m===2?gv*.5+95:gv;pd.data[o+2]=m===1?255:m===2?70:gv;pd.data[o+3]=255;}
  px.putImageData(pd,0,0);pc.style.cursor='crosshair';pc.style.width='100%';pc.style.height='auto';
  const f2=a.fin;$('#wsImgSum').innerHTML='Nose: <b>'+WS.SHAPES[a.shape].lab.toLowerCase()+'</b>. Body sections: <b>'+a.sections.length+'</b>'+(a.sections.length>1?' (the top one becomes a payload section, the rest propellant tanks)':'')+'. Fins: <b>'+(f2?'found':'none')+'</b>. An engine is added at the tail.';
  $('#wsImgLen').value=RocketImg.defaultLength(a);$('#wsImgPan').hidden=false;}
 $('#wsImgCv').addEventListener('click',e=>{if(!SRC||!IMG)return;const r=e.currentTarget.getBoundingClientRect();
  const at=[(e.clientX-r.left)*IMG.w/r.width,(e.clientY-r.top)*IMG.h/r.height];const a=RocketImg.analyze(SRC,{at:at});
  if(!a.ok){imsg(a.reason,true);return;}showImg(a);});
 $('#wsImgCancel').addEventListener('click',()=>{cancelImg();imsg('');});
 $('#wsImgBuild').addEventListener('click',()=>{if(!IMG)return;const len=Math.min(40,Math.max(1,parseFloat($('#wsImgLen').value)||RocketImg.defaultLength(IMG)));
  commit('Before image import',true);push();D=RocketImg.toDesign(IMG,WS,len);sel=null;cam.set=0;refresh(true);fitCam(true);draw();
  const keep=IMG.fin?'':' No fins were found, so add some before flying.';cancelImg();imsg('Built from your image.'+keep);});
 $$('[data-wsview]').forEach(b=>b.addEventListener('click',()=>{const v=b.dataset.wsview;const h=Math.max(2,A.height);
  if(v==='front'){cam.yaw=0;cam.pitch=0;}else if(v==='side'){cam.yaw=Math.PI/2;cam.pitch=0;}else if(v==='top'){cam.yaw=0;cam.pitch=1.45;}else{cam.yaw=.7;cam.pitch=.28;}
  cam.ty=h/2;cam.dist=Math.max(6,h*1.9);draw();}));
 $('#wsWire').addEventListener('click',e=>{wire=!wire;e.currentTarget.setAttribute('aria-pressed',String(wire));draw();});


 /* ---------- version control: named snapshots, restore any time, nothing is ever asked or lost ---------- */
 function vlist(){try{return JSON.parse(localStorage.getItem(VKEY))||[];}catch(e){return[];}}
 function vsave(l){try{localStorage.setItem(VKEY,JSON.stringify(l.slice(-40)));}catch(e){}}
 function commit(name,auto){if(!D.parts.length)return;const l=vlist(),j=snap(),last=l[l.length-1];if(auto&&last&&last.j===j)return;
  const n=(l.reduce((a,v)=>Math.max(a,v.n||0),0))+1;l.push({id:'v'+Date.now().toString(36)+n,n:n,t:Date.now(),name:name||(D.name+' v'+n),j:j,kg:Math.round(A?A.mass.wet:0),ok:A?A.ok:false});vsave(l);vpanel();}
 function vpanel(){const l=vlist().slice().reverse(),ul=$('#wsVers');if(!ul)return;
  ul.innerHTML=l.map(v=>'<li><div><b>'+esc(v.name)+'</b><span>v'+v.n+' · '+new Date(v.t).toLocaleString([], {month:'short',day:'numeric',hour:'2-digit',minute:'2-digit'})+' · '+fmt(v.kg)+' kg</span></div><button data-vr="'+v.id+'">Restore</button><button data-vd="'+v.id+'" aria-label="Delete version" class="danger">×</button></li>').join('')||'<li class="ws-empty">No versions yet. Save one before you try something risky.</li>';}
 $('#wsVSave').addEventListener('click',()=>{const nm=$('#wsVName').value.trim();commit(nm||'',false);$('#wsVName').value='';});
 $('#wsVers').addEventListener('click',e=>{const r=e.target.closest('[data-vr]'),x=e.target.closest('[data-vd]');
  if(r){const v=vlist().find(q=>q.id===r.dataset.vr);if(!v)return;commit('Before restoring v'+v.n,true);push();D=WS.sanitize(JSON.parse(v.j));sel=null;cam.set=0;refresh(true);fitCam(true);draw();}
  else if(x){vsave(vlist().filter(q=>q.id!==x.dataset.vd));vpanel();}});
 vpanel();
 /* ---------- renderer ---------- */
 const rgb=h=>[parseInt(h.slice(1,3),16),parseInt(h.slice(3,5),16),parseInt(h.slice(5,7),16)];
 const COL={};Object.keys(K).forEach(k=>COL[K[k].color]=rgb(K[k].color));
 let W=0,H=0,dpr=1,P=null;
 function size(){const r=cv.getBoundingClientRect();dpr=Math.min(2,window.devicePixelRatio||1);W=Math.max(10,r.width);H=Math.max(10,r.height);cv.width=Math.round(W*dpr);cv.height=Math.round(H*dpr);}
 function basis(){const t=[0,cam.ty,0],cp=Math.cos(cam.pitch),e=[t[0]+cam.dist*cp*Math.sin(cam.yaw),t[1]+cam.dist*Math.sin(cam.pitch),t[2]+cam.dist*cp*Math.cos(cam.yaw)];
  let f=[t[0]-e[0],t[1]-e[1],t[2]-e[2]];const n=Math.hypot(f[0],f[1],f[2]);f=f.map(x=>x/n);
  let r=[f[2]*0-f[1]*0,0,0];r=[-f[2],0,f[0]];const rn=Math.hypot(r[0],r[2])||1;r=[r[0]/rn,0,r[2]/rn];
  const u=[r[1]*f[2]-r[2]*f[1],r[2]*f[0]-r[0]*f[2],r[0]*f[1]-r[1]*f[0]];
  return {e:e,f:f,r:r,u:u};}
 function proj(v,B){const dx=v[0]-B.e[0],dy=v[1]-B.e[1],dz=v[2]-B.e[2],d=dx*B.f[0]+dy*B.f[1]+dz*B.f[2];const fl=H*1.15;
  return [W/2+fl*(dx*B.r[0]+dy*B.r[1]+dz*B.r[2])/d,H/2-fl*(dx*B.u[0]+dy*B.u[1]+dz*B.u[2])/d,d];}
 const LIGHT=(()=>{const l=[-.45,.75,.5],n=Math.hypot(l[0],l[1],l[2]);return l.map(x=>x/n);})();
 function mix(a,b,t){return [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];}
 function sky(){const a=pb?Math.min(1,pb.cur.y/90000):0,g=cx.createLinearGradient(0,0,0,H),top=mix([20,30,52],[2,4,10],a),bot=mix([34,48,76],[6,10,20],a);
  g.addColorStop(0,'rgb('+top.map(Math.round)+')');g.addColorStop(1,'rgb('+bot.map(Math.round)+')');cx.fillStyle=g;cx.fillRect(0,0,W,H);}
 function grid(B){cx.lineWidth=1;cx.strokeStyle='rgba(255,255,255,.07)';
  for(let i=-6;i<=6;i++){let a=proj([i,0,-6],B),b=proj([i,0,6],B);if(a[2]>.1&&b[2]>.1){cx.beginPath();cx.moveTo(a[0],a[1]);cx.lineTo(b[0],b[1]);cx.stroke();}a=proj([-6,0,i],B);b=proj([6,0,i],B);if(a[2]>.1&&b[2]>.1){cx.beginPath();cx.moveTo(a[0],a[1]);cx.lineTo(b[0],b[1]);cx.stroke();}}}
 function faces(B,tr){const out=[];const list=M.faces;
  for(let i=0;i<list.length;i++){const f=list[i];
   const pv=[];let ok=true,zs=0;
   for(let k=0;k<f.v.length;k++){let v=f.v[k];if(tr)v=tr(v,f.pid);const s=proj(v,B);if(s[2]<.2){ok=false;break;}pv.push(s);zs+=s[2];}
   if(!ok)continue;
   const a=f.v[0],b=f.v[1],c=f.v[2];let n=[(b[1]-a[1])*(c[2]-a[2])-(b[2]-a[2])*(c[1]-a[1]),(b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]),(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])];
   const nl=Math.hypot(n[0],n[1],n[2])||1;n=[n[0]/nl,n[1]/nl,n[2]/nl];if(tr&&pb&&pb.roll){const r=pb.roll,cr=Math.cos(r),sr=Math.sin(r);n=[n[0]*cr-n[1]*sr,n[0]*sr+n[1]*cr,n[2]];}
   const vx=B.e[0]-f.v[0][0],vy=B.e[1]-f.v[0][1],vz=B.e[2]-f.v[0][2];if(n[0]*vx+n[1]*vy+n[2]*vz<0)n=[-n[0],-n[1],-n[2]];
   out.push({f:f,p:pv,z:zs/pv.length,n:n});}
  out.sort((x,y)=>y.z-x.z);return out;}
 function paint(list){
  for(const o of list){const base=COL[o.f.col]||(COL[o.f.col]=rgb(o.f.col));const on=o.f.pid===sel&&mode==='edit';
   const lam=Math.max(0,o.n[0]*LIGHT[0]+o.n[1]*LIGHT[1]+o.n[2]*LIGHT[2]);let sh=.3+.78*lam;if(o.f.cap)sh*=.9;
   let c=base.map(x=>Math.min(255,x*sh));if(on)c=mix(c,[255,122,53],.38);
   const col='rgb('+c.map(Math.round)+')';cx.beginPath();cx.moveTo(o.p[0][0],o.p[0][1]);for(let i=1;i<o.p.length;i++)cx.lineTo(o.p[i][0],o.p[i][1]);cx.closePath();
   if(wire){cx.strokeStyle=on?'rgba(255,150,90,.9)':'rgba(190,205,230,.45)';cx.lineWidth=.7;cx.stroke();}
   else{cx.fillStyle=col;cx.fill();cx.strokeStyle=col;cx.lineWidth=.8;cx.stroke();}}}
 function handles(B){hand=[];if(mode!=='edit')return;const p=D.parts.find(q=>q.id===sel),w=p&&A.rows.find(r=>r.p===p);if(!p||!w||w.side)return;
  const h=[];if(FIELDS[p.kind].some(f=>f[0]==='L'))h.push({k:'L',w:[0,w.y1,0]});
  if(FIELDS[p.kind].some(f=>f[0]==='r')){const rr=p.r||0,rx=B.r[0],rz=B.r[2];h.push({k:'r',w:[rx*rr,(w.y0+w.y1)/2,rz*rr]});}
  h.forEach(q=>{const s=proj(q.w,B);q.x=s[0];q.y=s[1];hand.push(q);cx.beginPath();cx.arc(s[0],s[1],8,0,7);cx.fillStyle='#fff';cx.fill();cx.lineWidth=3;cx.strokeStyle='#ff7a35';cx.stroke();
   cx.fillStyle='#ff7a35';cx.font='600 11px Inter,system-ui,sans-serif';cx.textAlign='left';cx.fillText(q.k==='L'?'Length '+p.L.toFixed(2)+' m':'Radius '+p.r.toFixed(2)+' m',s[0]+13,s[1]+4);});}
 function draw(){if(!W)size();if(mode==='fly'){drawFly();return;}
  cx.setTransform(dpr,0,0,dpr,0,0);sky();const B=basis();grid(B);
  // axis line
  const a=proj([0,-.4,0],B),b=proj([0,A.height+.8,0],B);cx.strokeStyle='rgba(255,255,255,.1)';cx.setLineDash([4,5]);cx.beginPath();cx.moveTo(a[0],a[1]);cx.lineTo(b[0],b[1]);cx.stroke();cx.setLineDash([]);
  paint(faces(B));
  // CG and CP markers
  if(A.parts.length){[['CG',A.cg,'#7fd1c7'],['CP',A.cp,'#ffc857']].forEach(m=>{const s=proj([0,m[1],0],B);cx.beginPath();cx.arc(s[0],s[1],5,0,7);cx.fillStyle=m[2];cx.fill();cx.strokeStyle='#0b1220';cx.lineWidth=2;cx.stroke();cx.fillStyle=m[2];cx.font='600 11px Inter,system-ui,sans-serif';cx.textAlign='right';cx.fillText(m[0],s[0]-9,s[1]+4);});}
  handles(B);
  if(!D.parts.length){cx.fillStyle='rgba(255,255,255,.55)';cx.font='500 15px Inter,system-ui,sans-serif';cx.textAlign='center';cx.fillText('Empty bench. Add a part or load a template.',W/2,H/2);}
 }
 /* ---------- flight playback ---------- */
 function drawFly(){cx.setTransform(dpr,0,0,dpr,0,0);sky();const s=pb.cur,B=basis(),ppm=H*1.15/cam.dist;
  const gy=H/2+ (s.y+ (cam.ty))*ppm*.0+ Math.min(1,0)* 0;
  // ground slides away: visible for the first couple of hundred metres
  const gh=(s.y)*ppm*.5;const gl=H*.78+gh;if(gl<H){cx.fillStyle='#1a2233';cx.fillRect(0,gl,W,H-gl);cx.fillStyle='#0f1522';cx.fillRect(0,gl,W,2);}
  // speed streaks
  cx.strokeStyle='rgba(255,255,255,.16)';cx.lineWidth=1;const v=Math.abs(s.v),off=(s.y*.9)%140;for(let i=0;i<14;i++){const x=(i*97+13)%W,y=((i*61)%H+off*1.0)%H,l=Math.min(60,v*.12);cx.beginPath();cx.moveTo(x,y);cx.lineTo(x,y-l);cx.stroke();}
  const cg=A.cg,gone=s.gone||{},pivot={},hsh=id=>{let h=0;for(let i=0;i<id.length;i++)h=(h*31+id.charCodeAt(i))|0;return h;};
  A.parts.forEach(q=>{pivot[q.p.id]=[q.p.kind==='booster'?(q.p.n>1?1:0):0,q.ycg];});
  const roll=pb.roll,cr=Math.cos(roll||0),sr=Math.sin(roll||0),bt=pb.breakT?Math.max(0,pb.cur.t-pb.breakT):0;
  /* separated stages stay in the scene: they peel away from the rocket, tumble and fall behind it */
  const tr=(v,pid)=>{let x=v[0],y=v[1],z=v[2];
   if(gone[pid]){const h=hsh(pid),dtm=Math.max(0,s.t-gone[pid]),a=(h&255)/255*6.28,sp=.6+((h>>8)&15)/15,pv=pivot[pid]||[0,y];
    const ang=((h>>12)&1?1:-1)*dtm*(.5+((h>>4)&7)/8),ca=Math.cos(ang),sa=Math.sin(ang),py=pv[1];
    const dx=x-0,dy=y-py;x=dx*ca-dy*sa;y=dx*sa+dy*ca+py;
    x+=Math.cos(a)*sp*dtm*.6;z+=Math.sin(a)*sp*dtm*.6;y+=-(.8*dtm+.5*1.6*dtm*dtm);return [x,y,z];}
   if(roll){const yy=y-cg;x=v[0]*cr-yy*sr;y=v[0]*sr+yy*cr+cg;}
   if(bt){const h=hsh(pid),a=(h&255)/255*6.28,d=((h>>8)&255)/255+.3;x+=Math.cos(a)*d*bt*2.2;y+=((h>>16)&15)/15*bt-bt*bt*.6;z+=Math.sin(a)*d*bt*2.2;}
   return [x,y,z];};
  const list=faces(B,tr);
  // flame
  if(s.F>0&&!pb.breakT){const fl=A.parts.filter(q=>q.eng&&!pb.cur.gone[q.p.id]);const tflick=.8+.4*Math.sin(pb.cur.t*60);
   fl.forEach(q=>{const g=WS.engineGeom(q.p.rt,q.p.eps),w=q.w,len=Math.min(6,Math.max(1.2,q.F/12000))*tflick*(1-Math.min(.5,s.y/70000));const c=proj([0,w.y0,0],B),d=proj([0,w.y0-len,0],B),r=proj([g.re*1.05,w.y0,0],B),wd=Math.max(5,Math.abs(r[0]-proj([0,w.y0,0],B)[0])*1.6);
    const gr=cx.createLinearGradient(c[0],c[1],d[0],d[1]);gr.addColorStop(0,'rgba(255,240,200,.95)');gr.addColorStop(.35,'rgba(255,140,50,.8)');gr.addColorStop(1,'rgba(255,90,30,0)');cx.fillStyle=gr;cx.beginPath();cx.moveTo(c[0]-wd,c[1]);cx.lineTo(d[0],d[1]);cx.lineTo(c[0]+wd,c[1]);cx.closePath();cx.fill();});
   A.parts.filter(q=>q.booster&&!pb.cur.gone[q.p.id]).forEach(q=>{});}
  paint(list);
  // HUD
  cx.fillStyle='rgba(255,255,255,.85)';cx.font='600 12px Inter,system-ui,sans-serif';cx.textAlign='left';
  const line=(i,a,b)=>{cx.fillStyle='rgba(255,255,255,.5)';cx.fillText(a,16,28+i*20);cx.fillStyle='#fff';cx.fillText(b,104,28+i*20);};
  line(0,'Time','T+'+s.t.toFixed(1)+' s');line(1,'Altitude',(s.y/1000).toFixed(2)+' km');line(2,'Velocity',Math.round(s.v)+' m/s');line(3,'Mass',fmt(s.m)+' kg');line(4,'Dyn. pressure',(s.q/1000).toFixed(1)+' kPa');line(5,'Stage',s.stage?String(s.stage):'Coast');
  if(s.tumble){cx.fillStyle='#ff6b5b';cx.font='700 14px Inter,system-ui,sans-serif';cx.textAlign='center';cx.fillText('TUMBLING',W/2,H*.12);}
 }
 function startFly(){if(!A.ready)return;const f=WS.fly(D,A);if(!f.samples.length){return;}pb={f:f,i:0,t:0,speed:3,cur:f.samples[0],roll:0,breakT:0,evi:0,done:false};mode='fly';
  cam.yaw=.55;cam.pitch=.12;cam.dist=Math.max(12,A.height*3.2);cam.ty=A.height*.55;root.classList.add('flying');$('#wsDeb').hidden=true;$('#wsFly').hidden=false;$('#wsLog').innerHTML='';last=0;loop();}
 let last=0;
 function loop(){cancelAnimationFrame(raf);raf=requestAnimationFrame(ts=>{if(mode!=='fly')return;const elapsed=last?Math.max(0,(ts-last)/1000):.016;const dt=Math.min(.05,elapsed);last=ts;
  if(!pb.done){pb.t+=elapsed*pb.speed*(pb.f.samples.length>400?2.2:1);const S=pb.f.samples;while(pb.i<S.length-1&&S[pb.i+1].t<=pb.t)pb.i++;pb.cur=S[pb.i];
   while(pb.evi<pb.f.events.length&&pb.f.events[pb.evi].t<=pb.cur.t){const li=document.createElement('li');li.textContent='T+'+pb.f.events[pb.evi].t.toFixed(1)+'  '+pb.f.events[pb.evi].s;$('#wsLog').appendChild(li);pb.evi++;}
   if(pb.cur.tumble)pb.roll+=dt*pb.speed*3.2;
   if(pb.cur.break&&!pb.breakT)pb.breakT=pb.cur.t;
   if(pb.breakT)pb.cur=Object.assign({},pb.cur,{t:pb.t});
   cam.yaw+=dt*.12;
   if(pb.i>=S.length-1||(pb.breakT&&pb.t>pb.breakT+4)||(pb.cur.tumble&&pb.t>pb.cur.t+2.2&&pb.cur.tumble)){pb.done=true;showDebrief();}}
  draw();loop();});}
 function stopFly(){mode='edit';cancelAnimationFrame(raf);pb=null;root.classList.remove('flying');$('#wsDeb').hidden=true;$('#wsFly').hidden=true;cam.yaw=.7;cam.pitch=.28;fitCam(true);draw();}
 const OUT={ORBIT:['100 km milestone reached','The simplified ascent crossed 100 km. This does not establish orbital insertion.'],SUBORBITAL:['Fell short','The rocket ran out of speed before 100 km. More delta-v is needed.'],TUMBLE:['Lost control','The simplified stability model predicts a tumble.'],BREAKUP:['Structure failed','A tank failed the simplified structural screen.'],PAD_CRASH:['Stayed on the pad','Thrust was below weight.'],BLOCKED:['Cannot launch','Fix the red checks first.']};
 function showDebrief(){const f=pb.f,o=OUT[f.outcome]||['Flight ended',''],good=f.outcome==='ORBIT';const d=$('#wsDeb');
  const tips=[];if(f.outcome==='SUBORBITAL')tips.push('Add propellant or a second stage, raise Isp with a higher expansion ratio upper engine, or cut dry mass.');
  if(f.outcome==='TUMBLE')tips.push('Make the fins larger or move them lower, or add mass to the nose end.');if(f.outcome==='BREAKUP')tips.push('Increase wall thickness on the highlighted tank.');
  d.innerHTML='<div class="ws-deb '+(good?'good':'bad')+'"><h3>'+o[0]+'</h3><p>'+o[1]+'</p><dl><div><dt>Apogee</dt><dd>'+(f.maxY/1000).toFixed(1)+' km</dd></div><div><dt>Max-Q</dt><dd>'+(f.maxQ/1000).toFixed(1)+' kPa</dd></div><div><dt>Peak load</dt><dd>'+f.maxA.toFixed(1)+' g</dd></div><div><dt>Mass at launch</dt><dd>'+fmt(A.mass.wet)+' kg</dd></div></dl>'+(tips.length?'<p class="tip">'+tips.join(' ')+'</p>':'')+'<div class="ws-btns"><button data-fly="again">Fly again</button><button class="pri" data-fly="back">Back to the bench</button></div></div>';d.hidden=false;}
 $('#wsGo').addEventListener('click',startFly);
 $('#wsDeb').addEventListener('click',e=>{const b=e.target.closest('[data-fly]');if(!b)return;if(b.dataset.fly==='again')startFly();else stopFly();});
 $('#wsStop').addEventListener('click',stopFly);
 $$('[data-wsspeed]').forEach(b=>b.addEventListener('click',()=>{if(pb)pb.speed=+b.dataset.wsspeed;$$('[data-wsspeed]').forEach(x=>x.setAttribute('aria-pressed',String(x===b)));}));

 /* ---------- pointer: orbit, zoom, pick, handles ---------- */
 const ptr=new Map();let pinch=0;
 cv.addEventListener('pointerdown',e=>{cv.setPointerCapture(e.pointerId);const r=cv.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;ptr.set(e.pointerId,{x:x,y:y,sx:x,sy:y});
  if(ptr.size===2){const a=[...ptr.values()];pinch=Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y);drag=null;return;}
  const h=hand.find(q=>Math.hypot(q.x-x,q.y-y)<16);
  if(h&&mode==='edit'){const p=D.parts.find(q=>q.id===sel);push();drag={h:h.k,p:p,x:x,y:y,v0:p[h.k],B:basis()};return;}
  drag={orbit:1,moved:0};});
 cv.addEventListener('pointermove',e=>{const r=cv.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top,pt=ptr.get(e.pointerId);if(!pt){cv.style.cursor=hand.some(q=>Math.hypot(q.x-x,q.y-y)<16)?'grab':'';return;}
  const dx=x-pt.x,dy=y-pt.y;pt.x=x;pt.y=y;
  if(ptr.size===2){const a=[...ptr.values()],d=Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y);if(pinch)cam.dist=Math.max(2.5,Math.min(60,cam.dist*pinch/d));pinch=d;draw();return;}
  if(!drag)return;
  if(drag.orbit){drag.moved+=Math.abs(dx)+Math.abs(dy);cam.yaw-=dx*.008;cam.pitch=Math.max(-1.45,Math.min(1.45,cam.pitch+dy*.006));draw();return;}
  if(drag.h){const B=drag.B,fl=H*1.15,d=cam.dist;let v;
   if(drag.h==='L'){v=drag.v0-(y-drag.y)*d/(fl*Math.max(.2,Math.cos(cam.pitch)));}
   else{const s=(x-drag.x)*d/fl;v=drag.v0+s*(B.r[0]*Math.cos(0)+0)*1;v=drag.v0+(x-drag.x)*d/fl;}
   const f=FIELDS[drag.p.kind].find(q=>q[0]===drag.h);v=Math.round(v/f[5])*f[5];v=Math.max(f[3],Math.min(f[4],v));drag.p[drag.h]=+v.toFixed(3);A=WS.analyze(D);M=WS.mesh(D);save();panels(false);$$('#wsInsp input[data-f="'+drag.h+'"]').forEach(n=>n.value=drag.p[drag.h]);draw();}});
 function up(e){const pt=ptr.get(e.pointerId);ptr.delete(e.pointerId);if(ptr.size<2)pinch=0;
  if(drag&&drag.orbit&&drag.moved<5&&pt&&mode==='edit'){pick(pt.x,pt.y);}
  if(drag&&drag.h){panels(true);}drag=null;}
 cv.addEventListener('pointerup',up);cv.addEventListener('pointercancel',up);
 cv.addEventListener('wheel',e=>{e.preventDefault();cam.dist=Math.max(2.5,Math.min(60,cam.dist*Math.exp(e.deltaY*.001)));draw();},{passive:false});
 function pick(x,y){const B=basis(),list=faces(B);let hit=null;
  for(let i=list.length-1;i>=0&&!hit;i--){const p=list[i].p;let inside=false;for(let a=0,b=p.length-1;a<p.length;b=a++){if(((p[a][1]>y)!==(p[b][1]>y))&&(x<(p[b][0]-p[a][0])*(y-p[a][1])/(p[b][1]-p[a][1])+p[a][0]))inside=!inside;}if(inside)hit=list[i].f.pid;}
  sel=hit;panels(true);draw();}
 cv.addEventListener('keydown',e=>{if(e.key==='Delete'||e.key==='Backspace'){const b=$('[data-act=del]');if(b)b.click();}});
 document.addEventListener('keydown',e=>{if(root.hidden||e.target.closest('input,select,textarea'))return;if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='z'){e.preventDefault();(e.shiftKey?$('#wsRedo'):$('#wsUndo')).click();}});
 if(window.ResizeObserver)new ResizeObserver(()=>{if(root.hidden)return;size();draw();}).observe(cv);
 window.addEventListener('resize',()=>{if(!root.hidden){size();draw();}});

 window.NGWS={show(on){root.hidden=!on;if(on){size();refresh(true);}else if(mode==='fly')stopFly();},get design(){return D;},get analysis(){return A;},launch:startFly,select(id){sel=id;panels(true);draw();},state(){return {mode:mode,pb:pb&&{t:pb.t,done:pb.done,outcome:pb.f.outcome}};}};
})();
