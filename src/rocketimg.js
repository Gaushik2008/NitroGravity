/* Read a side-view rocket drawing and turn it into a Workshop design.
   Works on line drawings and silhouettes (black on white, CAD style, with dimension lines and text).
   Idea: the outline of a rocket is a closed shape, so the white regions it encloses are the rocket's body sections,
   nose and fins, while dimension lines, arrows and labels never enclose anything big. Everything is measured from
   those regions. No network, no model: the same drawing always gives the same rocket.
   Pure (no DOM) so it runs in Node tests. Input: { w, h, data } with RGBA bytes, like canvas ImageData. */
const RocketImg=(function(){
 const MAXSIDE=1000;

 function toGray(img){
  let {w,h,data}=img,s=1;
  if(Math.max(w,h)>MAXSIDE)s=MAXSIDE/Math.max(w,h);
  const W=Math.max(1,Math.round(w*s)),H=Math.max(1,Math.round(h*s)),g=new Uint8Array(W*H);
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){
   // box average of the source pixels that fall in this cell, composited over white
   const x0=Math.floor(x/s),x1=Math.max(x0+1,Math.floor((x+1)/s)),y0=Math.floor(y/s),y1=Math.max(y0+1,Math.floor((y+1)/s));
   let sum=0,n=0;
   for(let yy=y0;yy<y1&&yy<h;yy++)for(let xx=x0;xx<x1&&xx<w;xx++){const i=(yy*w+xx)*4,a=data[i+3]/255;
    sum+=(0.299*data[i]+0.587*data[i+1]+0.114*data[i+2])*a+255*(1-a);n++;}
   g[y*W+x]=n?sum/n:255;}
  return {W:W,H:H,g:g};
 }
 function otsu(g){
  const hist=new Array(256).fill(0);for(let i=0;i<g.length;i++)hist[g[i]]++;
  let tot=g.length,sum=0;for(let i=0;i<256;i++)sum+=i*hist[i];
  let wB=0,sB=0,best=0,thr=128;
  for(let t=0;t<256;t++){wB+=hist[t];if(!wB)continue;const wF=tot-wB;if(!wF)break;sB+=t*hist[t];
   const mB=sB/wB,mF=(sum-sB)/wF,v=wB*wF*(mB-mF)*(mB-mF);if(v>best){best=v;thr=t;}}
  return Math.min(200,Math.max(90,thr));
 }

 /* Label the white regions (4-connected). Returns { lab, comps } where comps[k] has area and bounding box. */
 function label(dark,W,H){
  const lab=new Int32Array(W*H).fill(-1),comps=[],stack=new Int32Array(W*H);
  for(let i=0;i<W*H;i++){
   if(dark[i]||lab[i]>=0)continue;
   const id=comps.length;let sp=0;stack[sp++]=i;lab[i]=id;
   const c={id:id,area:0,minx:W,maxx:0,miny:H,maxy:0,border:false};
   while(sp){const p=stack[--sp],x=p%W,y=(p-x)/W;c.area++;
    if(x<c.minx)c.minx=x;if(x>c.maxx)c.maxx=x;if(y<c.miny)c.miny=y;if(y>c.maxy)c.maxy=y;
    if(x===0||y===0||x===W-1||y===H-1)c.border=true;
    if(x>0&&!dark[p-1]&&lab[p-1]<0){lab[p-1]=id;stack[sp++]=p-1;}
    if(x<W-1&&!dark[p+1]&&lab[p+1]<0){lab[p+1]=id;stack[sp++]=p+1;}
    if(y>0&&!dark[p-W]&&lab[p-W]<0){lab[p-W]=id;stack[sp++]=p-W;}
    if(y<H-1&&!dark[p+W]&&lab[p+W]<0){lab[p+W]=id;stack[sp++]=p+W;}}
   c.w=c.maxx-c.minx+1;c.h=c.maxy-c.miny+1;comps.push(c);}
  return {lab:lab,comps:comps};
 }
 const gap=(a,b)=>Math.max(0,Math.max(a.minx-b.maxx,b.minx-a.maxx,a.miny-b.maxy,b.miny-a.maxy));

 /* ---- nose shape: which classic profile does the measured outline follow? ---- */
 function noseCurve(shape,u,R,L){ // radius fraction (r/R) at fraction u of the length measured from the tip
  if(shape==='cone')return u;
  if(shape==='parabola')return (2*u-.5*u*u)/1.5;
  if(shape==='blunt')return Math.sqrt(Math.max(0,1-(1-u)*(1-u)));
  const rho=(R*R+L*L)/(2*R),z=L*u;return (Math.sqrt(Math.max(0,rho*rho-(L-z)*(L-z)))+R-rho)/R;
 }
 function classifyNose(samples,R,L){ // samples: [[u, r/R]]
  const err={};for(const sh of ['ogive','cone','parabola','blunt']){let e=0;for(const q of samples){const d=noseCurve(sh,q[0],R,L)-q[1];e+=d*d;}err[sh]=e;}
  // ogive is the usual nose; another profile has to fit clearly better to replace it
  let best='ogive';for(const sh of ['cone','parabola','blunt'])if(err[sh]<err[best]*.6)best=sh;
  return best;
 }

 function analyze(img,opts){
  if(!img||!img.w||!img.h||!img.data)return {ok:false,reason:'The image could not be read.'};
  const {W,H,g}=toGray(img),thr=otsu(g);
  // dark pixels, thickened by one pixel so hairline gaps at joints cannot leak
  const d0=new Uint8Array(W*H);for(let i=0;i<W*H;i++)d0[i]=g[i]<thr?1:0;
  let dark=new Uint8Array(d0);
  const GROW=1;
  for(let pass=0;pass<GROW;pass++){const src=new Uint8Array(dark);
   for(let y=0;y<H;y++)for(let x=0;x<W;x++){const i=y*W+x;if(src[i])continue;
    if((x>0&&src[i-1])||(x<W-1&&src[i+1])||(y>0&&src[i-W])||(y<H-1&&src[i+W]))dark[i]=1;}}
  let inkN=0;for(let i=0;i<W*H;i++)inkN+=d0[i];
  if(inkN<W*H*.002)return {ok:false,reason:'The image looks empty. Use a side view of the rocket drawn with dark lines on a light background.'};
  const L=label(dark,W,H),all=L.comps;
  const minA=Math.max(40,W*H*.0003);
  const enclosed=all.filter(c=>!c.border&&c.area>=minA);
  if(!enclosed.length)return {ok:false,reason:'No closed outline was found. The rocket needs a continuous outline (nose, body and fins) so its sections can be measured.'};
  // end-on circles are not part of the side view
  const circular=c=>{const asp=c.w/c.h,fill=c.area/(c.w*c.h);return asp>.8&&asp<1.25&&fill>.68&&fill<.88;};
  const cands=enclosed.filter(c=>!circular(c));
  if(!cands.length)return {ok:false,reason:'Only round shapes were found. Provide a side view of the rocket.'};
  // seed: the largest elongated region, normally a body tube
  /* Drawing sheets show several views (a tilted 3D view, side, bottom, end-on). Only a flat side view has a body tube that
     fills its bounding box, a tilted view does not. Prefer those, biggest first. A click on the preview overrides the choice. */
  const fillOf=c=>c.area/(c.w*c.h);
  let seed=null;
  if(opts&&opts.at){const px=Math.round(opts.at[0]),py=Math.round(opts.at[1]);
   for(let r=0;r<=8&&!seed;r+=2)for(let dy=-r;dy<=r&&!seed;dy+=2)for(let dx=-r;dx<=r&&!seed;dx+=2){const x=px+dx,y=py+dy;if(x<0||y<0||x>=W||y>=H)continue;const l=L.lab[y*W+x];if(l>=0&&cands.some(c=>c.id===l))seed=all[l];}
   if(!seed)return {ok:false,reason:'Nothing enclosed was found where you clicked. Click inside the rocket body of the side view.'};}
  if(!seed){
   const flat=cands.filter(c=>c.w/c.h>=3.5&&fillOf(c)>=.55),long=cands.filter(c=>c.w/c.h>=1.8);
   const pool=flat.length?flat:long.length?long:cands;
   seed=pool.reduce((a,c)=>c.area>a.area?c:a,pool[0]);}
  // grow the view: regions touching the seed, or touching regions already in
  const g0=Math.max(5,Math.round(W*.006)),view=[seed],seen=new Set([seed.id]);
  for(let i=0;i<view.length;i++)for(const c of cands){if(seen.has(c.id))continue;if(gap(view[i],c)<=g0){seen.add(c.id);view.push(c);}}
  const axis=(seed.miny+seed.maxy)/2,Rpx=seed.h/2+GROW+.5;
  const crosses=c=>c.miny<=axis+1&&c.maxy>=axis-1&&c.h>=seed.h*.5;
  const bodyC=view.filter(crosses),finC=view.filter(c=>!crosses(c));
  if(!bodyC.length)return {ok:false,reason:'No body tube was found.'};
  const bset=new Set(bodyC.map(c=>c.id));
  let x0=Math.min.apply(null,bodyC.map(c=>c.minx)),x1=Math.max.apply(null,bodyC.map(c=>c.maxx));
  /* A drawn nose tip often does not close (the two outline strokes meet at a point), so the nose is not an enclosed region.
     Measure the outline itself beyond each end of the body: the spread of dark pixels near the axis, smoothed. */
  const bandLo=Math.max(0,Math.round(axis-Rpx*1.15)),bandHi=Math.min(H-1,Math.round(axis+Rpx*1.15));
  const outline=(x)=>{let top=-1,bot=-1;for(let y=bandLo;y<=bandHi;y++)if(dark[y*W+x]){if(top<0)top=y;bot=y;}return top<0?0:(bot-top+1)/2;};
  const reach=(from,step)=>{const ex=[];let x=from,low=0;while(x>=0&&x<W&&ex.length<Rpx*14){const e=outline(x);ex.push(e);if(e<2.5){if(++low>=3)break;}else low=0;x+=step;}
   const sm=ex.map((_,i)=>{const w=ex.slice(Math.max(0,i-3),i+4).sort((a,b)=>a-b);return w[w.length>>1];});
   let k=sm.length;while(k>0&&sm[k-1]<2.5)k--;return sm.slice(0,k);};
  const extR=reach(x1+1,1),extL=reach(x0-1,-1);
  // Only a tapering continuation counts (narrower than the body and not a stray extension line).
  const taper=a=>a.length>=Rpx*.4&&a[0]<=Rpx*1.3&&a[a.length-1]<a[0]*.7;
  let useR=taper(extR),useL=taper(extL);if(useR&&useL){if(extR.length>=extL.length)useL=false;else useR=false;}   // the nose is the longer taper, not the nozzle
  const xa=useL?x0-extL.length:x0,xb=useR?x1+extR.length:x1;
  // radius profile of the body (half the height of the body regions in each column)
  const prof=new Float32Array(xb-xa+1);
  for(let x=x0;x<=x1;x++){let top=H,bot=-1;for(let y=0;y<H;y++){const l=lab(L,x,y,W);if(l>=0&&bset.has(l)){if(y<top)top=y;if(y>bot)bot=y;}}
   prof[x-xa]=bot>=top?(bot-top+1)/2+GROW+.5:0;}
  if(useR)extR.forEach((e,i)=>{prof[x1+1+i-xa]=e+GROW;});
  if(useL)extL.forEach((e,i)=>{prof[x0-1-i-xa]=e+GROW;});
  const jx0=x0,jx1=x1;x0=xa;x1=xb;
  const n=prof.length,avg=(a,b)=>{let s=0,k=0;for(let i=Math.max(0,a);i<Math.min(n,b);i++){s+=prof[i];k++;}return k?s/k:0;};
  const noseRight=avg(n-Math.ceil(n*.08),n)<avg(0,Math.ceil(n*.08));
  // s runs from the tail (0) to the nose tip, in pixels
  const rAt=s=>prof[noseRight?Math.min(n-1,Math.max(0,Math.round(s))):Math.min(n-1,Math.max(0,n-1-Math.round(s)))];
  const Ltot=n;
  const toS0=(a,b)=>noseRight?[a-x0,b-x0]:[n-1-(b-x0),n-1-(a-x0)];
  // body radius: the most common wide radius
  const R=Rpx;
  // tail flange / nozzle: ignore tail slices that are far wider or far narrower than the body
  let sTail=0;while(sTail<Ltot*.2&&(rAt(sTail)>R*1.12||rAt(sTail)<R*.7))sTail++;
  // nose base: walking back from the tip, the first slice that reaches the full body radius
  let sNose=Ltot-1;while(sNose>sTail&&rAt(sNose)<R*.96)sNose--;
  // when the drawing splits the nose off with a joint line, that line is the nose base (a tangent ogive only
  // approaches the full radius, so the radius test alone cuts it short)
  const tipC=bodyC.map(c=>{const r=toS0(c.minx,c.maxx);return {a:r[0],b:r[1]};}).reduce((q,c)=>(!q||c.b>q.b?c:q),null);
  if(tipC&&tipC.a>sTail+Ltot*.1&&tipC.b-tipC.a<Ltot*.4&&tipC.a<sNose)sNose=tipC.a;
  // a nose measured from the open outline starts exactly where the closed body regions end
  if(useR||useL){const jS=noseRight?(useR?jx1-x0:-1):(useL?Ltot-1-(jx0-x0):-1);if(jS>sTail+Ltot*.05&&jS<Ltot*.95)sNose=jS;}
  const noseL=Ltot-1-sNose;
  if(noseL<Ltot*.03)return {ok:false,reason:'No tapered nose was found at either end of the body.'};
  const samples=[];for(let k=1;k<=12;k++){const u=k/13;samples.push([u,Math.min(1.05,rAt(Ltot-1-u*noseL)/R)]);}
  const shape=classifyNose(samples,1,noseL/R);

  // tube sections: body regions ordered tail to nose, cut at the nose base, separated by the drawn joint lines
  const toS=toS0;
  let segs=bodyC.map(c=>{const r=toS(c.minx,c.maxx);return {a:Math.max(r[0],sTail),b:Math.min(r[1]+1,sNose+1),r:c.h/2};})
   .filter(q=>q.b-q.a>Ltot*.015&&q.r>R*.75).sort((p,q)=>p.a-q.a);
  // a nose region that was not split from its tube by a joint line has been cut already; merge slivers
  const merged=[];for(const q of segs){const last=merged[merged.length-1];if(last&&(q.b-q.a<Ltot*.04||last.b-last.a<Ltot*.04)){last.b=Math.max(last.b,q.b);}else merged.push({a:q.a,b:q.b});}
  if(!merged.length)merged.push({a:sTail,b:sNose+1});
  merged[0].a=sTail;merged[merged.length-1].b=sNose+1;
  for(let i=1;i<merged.length;i++)merged[i].a=merged[i-1].b;

  // fins: regions beside the body that reach beyond it
  let fin=null;
  const finSide=(sign)=>finC.filter(c=>sign<0?(axis-c.miny>R*1.12):(c.maxy-axis>R*1.12));
  const fu=finSide(-1),fd=finSide(1);
  const fset=fu.length>=fd.length?fu:fd,up=fu.length>=fd.length;
  if(fset.length){
   const ids=new Set(fset.map(c=>c.id)),ext=up?axis-Math.min.apply(null,fset.map(c=>c.miny))+1:Math.max.apply(null,fset.map(c=>c.maxy))-axis+1;
   const span=ext-R;
   if(span>R*.15){
    const rows=[];  // per row from the root outward: [leading edge s, trailing edge s]
    const yA=up?Math.round(axis-R):Math.round(axis+R),yB=up?Math.round(axis-ext+1):Math.round(axis+ext-1),step=up?-1:1;
    for(let y=yA;up?y>=yB:y<=yB;y+=step){let lo=1e9,hi=-1e9;
     for(let x=x0-4;x<=x1+4&&x<W;x++){if(x<0)continue;const l=lab(L,x,y,W);if(l>=0&&ids.has(l)){const s=noseRight?x-x0:n-1-(x-x0);if(s<lo)lo=s;if(s>hi)hi=s;}}
     if(hi>=lo)rows.push([hi,lo]);}   // hi = forward (leading) edge, lo = aft (trailing) edge
    if(rows.length>=4){
     const m=Math.max(1,Math.round(rows.length*.12)),mean=(a,i)=>{let s=0;for(let k=0;k<m;k++)s+=a[Math.min(rows.length-1,Math.max(0,i+k))];return s/m;};
     const rootLE=mean(rows.map(r=>r[0]),0),rootTE=mean(rows.map(r=>r[1]),0),tipLE=mean(rows.map(r=>r[0]),rows.length-m),tipTE=mean(rows.map(r=>r[1]),rows.length-m);
     fin={span:span,root:Math.max(2,rootLE-rootTE+1),tip:Math.max(0,tipLE-tipTE+1),sweep:Math.max(0,rootLE-tipLE),lift:Math.max(0,rootTE-sTail),n:4};
    }}}

  // overlay for the preview: 1 = body region, 2 = fin region
  const mask=new Uint8Array(W*H);for(let i=0;i<W*H;i++){const l=L.lab[i];if(l<0)continue;if(bset.has(l))mask[i]=1;else if(finC.some(c=>c.id===l))mask[i]=2;}
  return {ok:true,w:W,h:H,gray:g,mask:mask,
   px:{length:merged[merged.length-1].b-merged[0].a+noseL,radius:R,nose:noseL,sections:merged.map(q=>q.b-q.a)},
   shape:shape,noseRight:noseRight,fin:fin,sections:merged.map(q=>q.b-q.a),nose:noseL,radius:R,length:Ltot,
   note:fin?'':'No fins were found. Add fins in the Workshop or the rocket will be unstable.'};
 }
 function lab(L,x,y,W){return L.lab[y*W+x];}

 /* Build a Workshop design from the analysis. totalLength is the real length (m) of the drawn rocket, nose to tail. */
 /* A good starting size: body radius 0.45 m, but no section longer than 5 m, and never thinner than the Workshop allows (0.1 m). */
 function scaleFor(a){const longest=Math.max.apply(null,a.sections.concat([a.nose]));return Math.max(.1/a.radius,Math.min(.45/a.radius,5/longest));}
 function defaultLength(a){return +(a.length*scaleFor(a)).toFixed(2);}
 function toDesign(a,WS,totalLength){
  const sc=(totalLength||defaultLength(a))/a.length,eng0=.9,R=Math.min(1.25,Math.max(.1,a.radius*sc));
  const P=[],name='Imported drawing';
  const reO=.6*R,eps=20,rt=Math.min(12,Math.max(1,reO/Math.sqrt(eps)*100));
  P.push({kind:'engine',name:'Engine',rt:+rt.toFixed(1),eps:eps,pc:7,stage:1});
  const secs=a.sections.slice();
  secs.forEach((len,i)=>{const L=Math.min(8,Math.max(.1,len*sc));
   const top=i===secs.length-1&&secs.length>1;
   P.push(top?{kind:'payload',name:'Payload section',r:R,L:L,m:200,stage:0}:{kind:'tank',name:secs.length>2?'Tank '+(i+1):'Tank',r:R,L:L,t:3,fuel:'kerolox',stage:1});});
  P.push({kind:'nose',name:'Nose cone',r:R,L:Math.min(8,Math.max(.1,a.nose*sc)),t:2,shape:a.shape,stage:0});
  if(a.fin){const f=a.fin;P.push({kind:'fin',name:'Fins',n:f.n,span:Math.min(1.5,f.span*sc),root:Math.min(2,f.root*sc),tip:Math.min(1.5,f.tip*sc),sweep:Math.min(1.5,f.sweep*sc),t:6,lift:Math.max(0,eng0+f.lift*sc),stage:0});}
  const d=WS.sanitize({name:name,parts:P});
  return d;
 }
 return {analyze:analyze,toDesign:toDesign,defaultLength:defaultLength};
})();
if(typeof module!=='undefined')module.exports=RocketImg;
