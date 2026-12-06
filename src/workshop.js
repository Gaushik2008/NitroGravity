/* Workshop: model every part of a rocket by hand and test it.
   Pure logic, no DOM. Units: metres, millimetres (wall), centimetres (throat), kilograms, newtons, seconds.
   Parts are stacked bottom to top; strap-on boosters and fins are mounted on the side.
   Mass comes from shell area x wall x density, propellant from tank volume, thrust from F = Cf x Pc x At,
   stability from the Barrowman centre of pressure against the centre of gravity. */
const WS=(function(){
 const S=(typeof module!=='undefined'&&module.exports)?require('./sim.js'):{G0:G0,DT:DT,TARGET_ALT:TARGET_ALT,WORLDS:WORLDS,MATS:MATS,PROPS:PROPS,FUELS:FUELS,LIM:LIM,DEFAULT_BUDGET:DEFAULT_BUDGET,COMPETITION:COMPETITION};
 const G=S.G0,PI=Math.PI,E_GPA={'al-standard':72,'al-lithium':76,steel:200,titanium:110,cfrp:130,printed:70,reclaimed:68,custom:72};
 const KINDS={
  nose:{name:'Nose cone',stack:true,def:{r:.5,L:1.6,t:2,shape:'ogive',stage:0},color:'#d9e1ee'},
  payload:{name:'Payload',stack:true,def:{r:.45,L:1.2,m:200,stage:0},color:'#7fd1c7'},
  avionics:{name:'Avionics',stack:true,def:{r:.42,L:.3,stage:0},color:'#a9b4ff'},
  decoupler:{name:'Decoupler',stack:true,def:{r:.5,L:.15,stage:1},color:'#8a93a6'},
  tank:{name:'Propellant tank',stack:true,def:{r:.5,L:4,t:3,fuel:'kerolox',stage:1},color:'#f2f4f8'},
  engine:{name:'Engine',stack:true,def:{rt:4,eps:20,pc:7,stage:1},color:'#c9772f'},
  booster:{name:'Strap-on booster',stack:false,def:{r:.22,L:2.6,t:2,fuel:'solid',rt:2.6,eps:10,pc:6,n:2,lift:0,stage:1},color:'#e8c9a0'},
  fin:{name:'Fins',stack:false,def:{span:.55,root:.8,tip:.3,sweep:.35,n:4,t:6,lift:0,stage:0},color:'#ff7a35'}
 };
 const SHAPES={ogive:{cd:.2,lab:'Ogive'},cone:{cd:.3,lab:'Cone'},parabola:{cd:.22,lab:'Parabolic'},blunt:{cd:.6,lab:'Blunt'}};
 const LIMITS={r:[.1,1.25],L:[.1,8],t:[.5,12],m:[10,1500],rt:[1,12],eps:[4,60],pc:[2,25],n:[1,6],lift:[0,6],stage:[0,4],span:[.1,1.5],root:[.1,2],tip:[0,1.5],sweep:[0,1.5],dy:[0,3]};
 const clamp=(v,a,b)=>Math.max(a,Math.min(b,v)),num=(v,d)=>{v=parseFloat(v);return isFinite(v)?v:d;};
 function matOf(d,p){const k=(p&&p.mat)||d.mat||'al-standard';const P=S.PROPS[k]||S.PROPS['al-standard'];const M=S.MATS[k]||S.MATS['al-standard'];
  return {k:k,rho:(P.rho||2.84)*1000,ys:P.ys||250,E:(E_GPA[k]||72)*1000,c:M.c||1,t:M.t||1};}

 /* ---- shapes: profile = [[y,r],...] from bottom to top ---- */
 function noseProfile(shape,R,L){const N=16,pts=[];const rho=(R*R+L*L)/(2*R);
  for(let i=0;i<=N;i++){const z=L*(1-i/N),s=z/L;let r;   // z = distance from the tip
   if(shape==='cone')r=R*s;
   else if(shape==='parabola')r=R*(2*s-.5*s*s)/1.5;
   else if(shape==='blunt')r=R*Math.sqrt(Math.max(0,1-(1-s)*(1-s)));
   else r=Math.sqrt(Math.max(0,rho*rho-(L-z)*(L-z)))+R-rho;
   pts.push([i/N*L,Math.max(0,r)]);}
  pts[pts.length-1][1]=shape==='blunt'?R*.18:0;return pts;}
 function engineGeom(rtcm,eps){const rt=rtcm/100,re=rt*Math.sqrt(eps),rc=rt*1.7,Lb=Math.max(2*rt,.8*(re-rt)/Math.tan(15*PI/180)),Lc=2*rt,Lh=3*rt;
  const pts=[];for(let i=0;i<=10;i++){const s=1-i/10;pts.push([Lb*i/10,rt+(re-rt)*Math.pow(s,.6)]);}
  pts.push([Lb+Lc,rc]);pts.push([Lb+Lc+Lh,rc]);return {pts:pts,L:Lb+Lc+Lh,re:re,rt:rt,rc:rc};}
 function cyl(r,L){const c=Math.min(.06*r,L/4);return [[0,r*.9],[c,r],[L-c,r],[L,r*.9]];}
 function profileOf(p){
  switch(p.kind){
   case 'nose':return noseProfile(p.shape,p.r,p.L);
   case 'engine':return engineGeom(p.rt,p.eps).pts;
   case 'tank':case 'payload':case 'avionics':case 'decoupler':return cyl(p.r,p.L);
   default:return null;}}
 function lengthOf(p){return p.kind==='engine'?engineGeom(p.rt,p.eps).L:p.kind==='fin'?0:p.kind==='booster'?(engineGeom(p.rt,p.eps).L+p.L+2.4*p.r):p.L;}
 function radiusOf(p){return p.kind==='engine'?Math.max(engineGeom(p.rt,p.eps).re,engineGeom(p.rt,p.eps).rc):p.r||0;}
 function shellArea(pts){let a=0;for(let i=0;i<pts.length-1;i++){const dy=pts[i+1][0]-pts[i][0],dr=pts[i+1][1]-pts[i][1];a+=PI*(pts[i][1]+pts[i+1][1])*Math.hypot(dy,dr);}return a;}
 function shellCentre(pts){let a=0,m=0;for(let i=0;i<pts.length-1;i++){const dy=pts[i+1][0]-pts[i][0],dr=pts[i+1][1]-pts[i][1],s=PI*(pts[i][1]+pts[i+1][1])*Math.hypot(dy,dr);a+=s;m+=s*(pts[i][0]+pts[i+1][0])/2;}return a?m/a:0;}

 /* ---- design helpers ---- */
 let _id=1;
 function mk(kind,over){const o=Object.assign({id:'p'+(_id++),kind:kind,dy:0,mat:''},JSON.parse(JSON.stringify(KINDS[kind].def)),over||{});return o;}
 function sanitize(d){d=d||{};const out={name:String(d.name||'My rocket').slice(0,40),mat:(S.MATS[d.mat]?d.mat:'al-standard'),parts:[]};
  (Array.isArray(d.parts)?d.parts:[]).slice(0,40).forEach(q=>{if(!q||!KINDS[q.kind])return;const p=mk(q.kind);
   p.id=String(q.id||p.id).slice(0,12);p.name=q.name?String(q.name).slice(0,28):'';p.mat=S.MATS[q.mat]?q.mat:'';
   for(const k in KINDS[q.kind].def){if(typeof KINDS[q.kind].def[k]==='number'){const lim=LIMITS[k];p[k]=lim?clamp(num(q[k],p[k]),lim[0],lim[1]):num(q[k],p[k]);}else if(k==='fuel')p[k]=S.FUELS[q[k]]?q[k]:p[k];else if(k==='shape')p[k]=SHAPES[q[k]]?q[k]:p[k];}
   p.dy=clamp(num(q.dy,0),0,3);if(p.kind==='booster'||p.kind==='fin'||p.kind==='payload'||p.kind==='avionics'||p.kind==='nose'||true){p.stage=Math.round(p.stage);}
   if(p.kind==='booster')p.n=Math.round(p.n);if(p.kind==='fin')p.n=Math.round(p.n);
   out.parts.push(p);});
  return out;}
 function layout(d){ // stack bottom -> top, with absolute y0
  let y=0;const rows=[];
  d.parts.forEach((p,i)=>{const L=lengthOf(p);if(KINDS[p.kind].stack){y+=p.dy||0;rows.push({p:p,i:i,y0:y,y1:y+L,L:L});y+=L;}else rows.push({p:p,i:i,y0:0,y1:0,L:L,side:true});});
  return rows;}
 function bodyRadius(rows,y){let r=0;for(const w of rows){if(w.side)continue;if(y<w.y0-1e-9||y>w.y1+1e-9)continue;const pr=profileOf(w.p);let rr=w.p.r||0;
   if(pr){for(let i=0;i<pr.length-1;i++){const a=w.y0+pr[i][0],b=w.y0+pr[i+1][0];if(y>=a-1e-9&&y<=b+1e-9&&b>a){rr=pr[i][1]+(pr[i+1][1]-pr[i][1])*(y-a)/(b-a);break;}}}
   r=Math.max(r,rr);}return r;}

 /* ---- analysis ---- */
 function analyze(d){
  const rows=layout(d),parts=[],checks=[],stackRows=rows.filter(w=>!w.side);
  const top=stackRows.length?stackRows[stackRows.length-1].y1:0;
  const Rmax=stackRows.reduce((a,w)=>Math.max(a,radiusOf(w.p)),0)||.1;
  // reference diameter: the widest body tube, not the engine bell
  let Rref=stackRows.filter(w=>w.p.kind!=='engine'&&w.p.kind!=='nose').reduce((a,w)=>Math.max(a,w.p.r||0),0)||Rmax;
  let sumDry=0,sumProp=0,cost=0,structKg=0,hours=0,payload=0;const stages={};
  const st=n=>stages[n]||(stages[n]={n:n,dry:0,prop:0,Fvac:0,Ae:0,mdot:0,fuelW:{},engines:0,tanks:0});
  rows.forEach(w=>{const p=w.p,mat=matOf(d,p);let dry=0,prop=0,ycg=w.y0+w.L/2,F=0,Ae=0,mdot=0,fuel=null,Isp=0,tankKg=0,cnt=1;
   if(p.kind==='tank'||p.kind==='nose'||p.kind==='decoupler'||p.kind==='avionics'||p.kind==='payload'){
    const pts=profileOf(p);let shell=0;
    if(p.kind==='tank'){const t=p.t/1000,A=shellArea(pts);shell=(A*t*mat.rho)*1.25+2*PI*p.r*p.r*t*mat.rho*1.3;const f=S.FUELS[p.fuel];prop=f.rho*1000*PI*Math.pow(Math.max(0,p.r-t),2)*p.L*.94;fuel=p.fuel;tankKg=shell;}
    else if(p.kind==='nose'){shell=shellArea(pts)*(p.t/1000)*mat.rho*1.15;ycg=w.y0+shellCentre(pts);}
    else if(p.kind==='decoupler'){shell=22*Math.pow(p.r/.5,2);}
    else if(p.kind==='avionics'){shell=26;}
    else {shell=p.m;payload+=p.m;}
    dry=shell;if(p.kind!=='payload')structKg+=shell;
    cost+=p.kind==='payload'?p.m*5000:p.kind==='avionics'?150000:shell*900*mat.c;
    hours+=(p.kind==='payload'||p.kind==='avionics')?20:shell*.16*mat.t;
    const s=st(p.stage);if(prop>0){s.prop+=prop;s.tanks++;s.fuelW[fuel]=(s.fuelW[fuel]||0)+prop;}
    s.dry+=dry;
    parts.push({p:p,w:w,dry:dry,prop:prop,ycg:ycg,n:1,mat:mat});}
   else if(p.kind==='engine'){const g=engineGeom(p.rt,p.eps),At=PI*g.rt*g.rt,pc=p.pc*1e6,cf=1.45+.15*Math.log(p.eps);F=cf*pc*At;Ae=At*p.eps;
    dry=F/(G*60)*Math.pow(p.pc/7,.3)+25*(g.rt/.04);structKg+=dry;cost+=14000*(F/1000)*Math.sqrt(p.pc/7);hours+=30+F/1000*.6;
    const s=st(p.stage);s.dry+=dry;s.engines++;s.Fvac+=F;s.Ae+=Ae;
    parts.push({p:p,w:w,dry:dry,prop:0,ycg:w.y0+g.L*.55,n:1,F:F,Ae:Ae,mat:mat,eng:true});}
   else if(p.kind==='booster'){const t=p.t/1000,n=p.n,g=engineGeom(p.rt,p.eps),At=PI*g.rt*g.rt,pc=p.pc*1e6,cf=1.45+.15*Math.log(p.eps);
    const shellA=2*PI*p.r*p.L+PI*p.r*2.4*p.r,shell=shellA*t*mat.rho*1.25+2*PI*p.r*p.r*t*mat.rho*1.3;const f=S.FUELS[p.fuel];
    const pr=f.rho*1000*PI*Math.pow(Math.max(0,p.r-t),2)*p.L*.94,Fv=cf*pc*At,eng=Fv/(G*60)*Math.pow(p.pc/7,.3)+25*(g.rt/.04);
    dry=(shell+eng)*n;prop=pr*n;F=Fv*n;Ae=At*p.eps*n;structKg+=dry;cost+=(shell*900*mat.c+14000*(Fv/1000)*Math.sqrt(p.pc/7))*n;hours+=(shell*.16*mat.t+30+Fv/1000*.6)*n;
    const ycg=p.lift+g.L+p.L/2;const s=st(p.stage);s.dry+=dry;s.prop+=prop;s.Fvac+=F;s.Ae+=Ae;s.engines+=n;s.tanks+=n;s.fuelW[p.fuel]=(s.fuelW[p.fuel]||0)+prop;
    parts.push({p:p,w:w,dry:dry,prop:prop,ycg:ycg,n:n,F:F,Ae:Ae,mat:mat,booster:true,fuel:p.fuel,Fone:Fv});}
   else if(p.kind==='fin'){const t=p.t/1000,area=.5*(p.root+p.tip)*p.span;dry=area*t*mat.rho*1.1*p.n;structKg+=dry;cost+=dry*900*mat.c;hours+=dry*.2*mat.t;st(p.stage).dry+=dry;
    parts.push({p:p,w:w,dry:dry,prop:0,ycg:p.lift+p.root*.5,n:p.n,area:area*p.n,mat:mat,fin:true});}
   sumDry+=dry;sumProp+=prop;});
  cost+=parts.reduce((a,q)=>a+(q.prop?q.prop*(q.fuel?S.FUELS[q.fuel].cost:S.FUELS[q.p.fuel].cost)*2.0:0),0);
  // engine propellant: each engine fires the propellant mix of its stage
  Object.values(stages).forEach(s=>{const tot=Object.values(s.fuelW).reduce((a,b)=>a+b,0);let isp=0;
   parts.forEach(q=>{if(!q.eng||q.p.stage!==s.n)return;let fi=0;if(tot>0){for(const f in s.fuelW)fi+=S.FUELS[f].isp*s.fuelW[f]/tot;}
    q.isp=fi*(1+.02*Math.log(q.p.pc/7))*(1+.03*Math.log(q.p.eps/16));q.isp=Math.min(q.isp,fi*1.12);q.mdot=q.F/(q.isp*G||1);});
   parts.forEach(q=>{if(q.booster&&q.p.stage===s.n){const f=S.FUELS[q.fuel];q.isp=f.isp*(1+.02*Math.log(q.p.pc/7))*(1+.03*Math.log(q.p.eps/16));q.isp=Math.min(q.isp,f.isp*1.12);q.mdot=q.F/(q.isp*G);}});
   s.mdot=parts.filter(q=>q.p.stage===s.n&&q.mdot).reduce((a,q)=>a+q.mdot,0);s.mixed=Object.keys(s.fuelW).length>1;
   s.isp=s.mdot?s.Fvac/(s.mdot*G):0;
   s.boosters=parts.filter(q=>q.booster&&q.p.stage===s.n).map(q=>({id:q.p.id,F:q.F,Ae:q.Ae,mdot:q.mdot,prop:q.prop,dry:q.dry}));
   const bF=s.boosters.reduce((a,b)=>a+b.F,0),bA=s.boosters.reduce((a,b)=>a+b.Ae,0),bM=s.boosters.reduce((a,b)=>a+b.mdot,0),bP=s.boosters.reduce((a,b)=>a+b.prop,0);
   s.coreF=s.Fvac-bF;s.coreAe=s.Ae-bA;s.coreMdot=s.mdot-bM;s.coreProp=s.prop-bP;});
  const stageList=Object.values(stages).sort((a,b)=>a.n-b.n);
  const burning=stageList.filter(s=>s.n>=1);
  const wet=sumDry+sumProp;
  // centre of gravity (liftoff) and at each stage burnout
  function cgAt(sidx){let m=0,my=0;parts.forEach(q=>{const sn=q.p.stage;if(sidx>0&&sn>=1&&sn<sidx)return;let pm=q.dry+q.prop;if(sidx>0&&sn===sidx)pm=q.dry;else if(sidx>0&&sn>sidx)pm=q.dry+q.prop;m+=pm;my+=pm*q.ycg;});return {m:m,y:m?my/m:0};}
  // centre of pressure: Barrowman, silhouette area change plus fins
  function cp(activeFrom){let cn=0,cny=0;const sil=[];
   stackRows.forEach(w=>{if(w.p.kind==='engine')return;if(activeFrom>0&&w.p.stage>=1&&w.p.stage<activeFrom)return;const pr=profileOf(w.p)||[[0,w.p.r],[w.L,w.p.r]];pr.forEach(pt=>sil.push([w.y0+pt[0],pt[1]]));});
   sil.sort((a,b)=>b[0]-a[0]);const Aref=PI*Rref*Rref;
   for(let i=0;i<sil.length-1;i++){const a=PI*sil[i][1]*sil[i][1],b=PI*sil[i+1][1]*sil[i+1][1],dc=2*(b-a)/Aref;if(Math.abs(dc)<1e-12)continue;cn+=dc;cny+=dc*(sil[i][0]+sil[i+1][0])/2;}
   if(sil.length&&sil[0][1]>0.02*Rref){const dc=2*PI*sil[0][1]*sil[0][1]/Aref;cn+=dc;cny+=dc*sil[0][0];}   // flat top acts like a blunt tip
   parts.forEach(q=>{if(!q.fin)return;if(activeFrom>0&&q.p.stage>=1&&q.p.stage<activeFrom)return;const f=q.p,rb=bodyRadius(rows,f.lift+f.root*.5)||Rref,Lm=Math.hypot(f.sweep+(f.tip-f.root)/2,f.span);
    const k=1+rb/(f.span+rb),c=k*4*f.n*Math.pow(f.span/(2*Rref),2)/(1+Math.sqrt(1+Math.pow(2*Lm/(f.root+f.tip||.01),2)));
    const x=f.lift+f.sweep/3*((f.root+2*f.tip)/((f.root+f.tip)||1))+((f.root+f.tip)-(f.root*f.tip)/((f.root+f.tip)||1))/6;
    cn+=c;cny+=c*x;});
   return {cn:cn,y:cn>1e-9?cny/cn:0};}
  const sIdx=[0].concat(burning.map(s=>s.n));let worst=1e9,worstAt=0;const marginsBy=[];
  sIdx.forEach(i=>{const g=cgAt(i===0?0:i),c=cp(i===0?0:i);const mg=(g.y-c.y)/(2*Rref);marginsBy.push({stage:i,cg:g.y,cp:c.y,margin:mg});if(mg<worst){worst=mg;worstAt=i;}});
  const lift=marginsBy[0]||{cg:0,cp:0,margin:0};
  // delta-v by stage (Tsiolkovsky), jettisoning each stage's dry mass after burn
  let m0=wet;const dvs=[];let dvT=0;
  burning.forEach(s=>{const mEnd=m0-s.prop,dv=s.isp?s.isp*G*Math.log(m0/Math.max(1,mEnd)):0;dvs.push({n:s.n,dv:dv,m0:m0,m1:mEnd,burn:s.mdot?s.prop/s.mdot:0,F:s.Fvac,twr:s.Fvac/(m0*G),nload:s.Fvac/(Math.max(1,mEnd)*G)});dvT+=dv;m0=mEnd-s.dry;});
  const s1=burning[0],atm0=101325;
  const Fsl=s1?s1.Fvac-atm0*s1.Ae:0,twr=wet?Fsl/(wet*G):0;
  // structure: axial compression at each stack tank/nose/decoupler section under the worst stage load factor
  const struct=[];
  stackRows.forEach((w,ix)=>{const p=w.p;if(!(p.kind==='tank'))return;const mat=matOf(d,p),t=p.t/1000;let worstN=0;
   dvs.forEach(v=>{if(p.stage!==0&&p.stage<v.n)return;let above=0;stackRows.forEach((o,jx)=>{if(jx<=ix)return;const q=parts.find(z=>z.p===o.p);if(!q)return;if(o.p.stage>=1&&o.p.stage<v.n)return;above+=q.dry+q.prop;});
    const own=parts.find(z=>z.p===p);const stageProp=(p.stage===v.n)?0:own.prop;const N=(above+own.dry*.5+stageProp*.5)*v.nload*G;worstN=Math.max(worstN,N);});
   const sigma=worstN/(2*PI*p.r*t)/1e6,allow=Math.min(.6*mat.ys,.15*mat.E*t/p.r);struct.push({p:p,sigma:sigma,allow:allow,margin:sigma?allow/sigma:99,slender:p.L/(2*p.r)});});
  // drag area
  const noseRow=stackRows[stackRows.length-1],hasNose=!!noseRow&&noseRow.p.kind==='nose';
  const cdBody=(hasNose?SHAPES[noseRow.p.shape].cd:.85)+.08;
  const finArea=parts.filter(q=>q.fin).reduce((a,q)=>a+q.area,0),boostA=parts.filter(q=>q.booster).reduce((a,q)=>a+q.n*PI*q.p.r*q.p.r*.55,0);
  const CdA=cdBody*PI*Rmax*Rmax*(Rmax>Rref*1.05?.8:1)+finArea*.012*2+boostA;
  // checks
  const has=k=>stackRows.some(w=>w.p.kind===k);
  const add=(k,id,t)=>checks.push({k:k,id:id,t:t});
  const blockers=[];
  if(!has('payload')){add('bad','payload','Add a payload. Without one there is nothing to launch.');blockers.push('payload');}
  if(!has('avionics')){add('bad','avionics','Add an avionics unit. Nothing is guiding this rocket.');blockers.push('avionics');}
  if(!burning.length||!burning.some(s=>s.Fvac>0)){add('bad','engine','Add an engine on a stage numbered 1 or higher.');blockers.push('engine');}
  burning.forEach(s=>{if(s.Fvac>0&&s.prop<=0){add('bad','prop','Stage '+s.n+' has an engine but no propellant. Add a tank on stage '+s.n+'.');blockers.push('prop');}
   if(s.prop>0&&s.Fvac<=0){add('bad','noeng','Stage '+s.n+' has propellant but no engine, so it cannot burn.');blockers.push('noeng');}
   if(s.mixed)add('warn','mixed','Stage '+s.n+' mixes propellants. Isp is averaged by mass.');});
  if(!hasNose&&stackRows.length)add('warn','nose','No nose cone on top. A flat top has about four times the drag.');
  if(s1){add(twr>=S.LIM.twr?'ok':'bad','twr',twr>=S.LIM.twr?'Thrust-to-weight '+twr.toFixed(2)+' at sea level.':'Thrust-to-weight '+twr.toFixed(2)+' is below '+S.LIM.twr+'. It will not leave the pad. Add thrust or remove mass.');}
  if(parts.length&&stackRows.length){const mg=worst;add(mg>=.5?'ok':mg>=0?'warn':'bad','stab',mg>=.5?((mg>=1?'Stable: ':'Stable enough: ')+'centre of pressure sits '+mg.toFixed(1)+' calibers behind the centre of gravity.'):mg>=0?'Marginal stability ('+mg.toFixed(2)+' calibers'+(worstAt?' after stage '+(worstAt-1)+' is dropped':'')+'). Move fins lower or make them bigger.':'Unstable ('+mg.toFixed(2)+' calibers'+(worstAt?' after stage '+(worstAt-1)+' is dropped':' at liftoff')+'). The centre of pressure is ahead of the centre of gravity, so it will tumble. Add or enlarge fins low on the body.');}
  struct.forEach(q=>{const nm=q.p.name||'Tank';add(q.margin>=1.25?'ok':q.margin>=1?'warn':'bad','struct'+q.p.id,q.margin>=1.25?nm+' holds its load (safety factor '+q.margin.toFixed(1)+').':q.margin>=1?nm+' is close to buckling (safety factor '+q.margin.toFixed(2)+'). Thicken the wall.':nm+' will buckle: stress '+q.sigma.toFixed(0)+' MPa against an allowable '+q.allow.toFixed(0)+' MPa. Thicken the wall or widen it.');
   if(q.slender>10)add(q.slender>14?'bad':'warn','slend'+q.p.id,nm+' is '+q.slender.toFixed(0)+' diameters long. '+(q.slender>14?'Too slender, it will bend.':'Slender, watch bending.'));});
  if(wet>S.LIM.mass)add('bad','mass','Launch mass '+Math.round(wet)+' kg is over the '+S.LIM.mass+' kg limit.');else if(wet>0)add('ok','mass','Launch mass '+Math.round(wet)+' kg, limit '+S.LIM.mass+' kg.');
  // The competition ceiling, not the default mission budget: the workshop has no mission budget of its own.
  const bud=S.COMPETITION.budget||S.DEFAULT_BUDGET;
  /* The bench is a modelling sandbox, not a scored mission, so an overrun is a warning: the
     templates model real launchers and cost millions. The competition ceiling is still named,
     so the number is never quietly measured against a ceiling the game no longer uses. */
  if(cost>bud)add('warn','cost','Cost $'+(cost/1e6).toFixed(2)+'M is over the $'+(bud/1e6).toFixed(0)+'M competition ceiling. The bench still flies it; the mission pad is where the rules are scored.');else if(cost>0)add('ok','cost','Cost $'+(cost/1e6).toFixed(2)+'M of the $'+(bud/1e6).toFixed(0)+'M competition ceiling.');
  parts.forEach(q=>{if((q.booster||q.fin)&&q.p.n===1)add('warn','asym'+q.p.id,(q.p.name||KINDS[q.p.kind].name)+' is a single part on one side. The rocket will pull off-axis; use two or more.');});
  if(dvT>0)add(dvT>=3000?'ok':'info','dv','Ideal delta-v '+Math.round(dvT)+' m/s across '+burning.length+' stage'+(burning.length>1?'s':'')+'.');
  const bad=checks.some(c=>c.k==='bad');
  return {rows:rows,parts:parts,stages:stageList,dvs:dvs,dv:dvT,mass:{dry:sumDry,prop:sumProp,wet:wet,payload:payload},cost:cost,days:hours/8/3,structKg:structKg,
   height:top,Rref:Rref,Rmax:Rmax,cg:lift.cg,cp:lift.cp,margin:worst,twr:twr,Fsl:Fsl,CdA:CdA,struct:struct,checks:checks,blockers:blockers,ready:!blockers.length,ok:!bad,margins:marginsBy};}

 /* ---- flight: the same atmosphere and integrator the game uses, with stages from the design ---- */
 function fly(d,A){A=A||analyze(d);const W=S.WORLDS.earth,dt=S.DT,out={samples:[],events:[],outcome:null,maxY:0,maxQ:0,maxA:0,A:A};
  const ev=(t,s)=>out.events.push({t:t,s:s});
  if(A.blockers.length){out.outcome='BLOCKED';return out;}
  const sg=A.stages.filter(s=>s.n>=1&&s.Fvac>0&&s.prop>0),live={};A.parts.forEach(q=>{live[q.p.id]={dry:q.dry+(q.p.stage<1?q.prop:0)};});
  let tumble=false,stIx=0,gone={},y=0,v=0,t=0,m=0,coast=0,cdA=A.CdA,cur=sg[0],cp0=cur?cur.coreProp:0,bs=cur?cur.boosters.map(b=>Object.assign({},b)):[];
  const total=()=>{let s=0;A.parts.forEach(q=>{if(!gone[q.p.id])s+=live[q.p.id].dry;});sg.forEach((x,i)=>{if(i>stIx)s+=x.prop;else if(i===stIx&&cur)s+=cp0+bs.reduce((a,b)=>a+b.prop,0);});return s;};
  ev(0,'Ignition, stage '+cur.n);let lifted=false,separated=false;
  for(let n=0;n<90000;n++){
   const rho=W.rho*Math.exp(-y/W.H),pa=101325*Math.exp(-y/W.H),g=W.g*Math.pow(W.R/(W.R+y),2);
   let F=0;
   if(cur&&coast<=0){
    if(cur.coreMdot>0&&cp0>0){const dm=Math.min(cp0,cur.coreMdot*dt),fr=dm/(cur.coreMdot*dt);F+=Math.max(0,cur.coreF-pa*cur.coreAe)*fr;cp0-=dm;}
    bs.forEach(b=>{if(b.prop>0){const dm=Math.min(b.prop,b.mdot*dt),fr=dm/(b.mdot*dt);F+=Math.max(0,b.F-pa*b.Ae)*fr;b.prop-=dm;if(b.prop<=1e-6){b.prop=0;gone[b.id]=t||.001;ev(t,'Strap-on boosters burned out and separated at '+(y/1000).toFixed(1)+' km');}}});
    if(cp0<=1e-6&&bs.every(b=>b.prop<=0)){ev(t,'Stage '+cur.n+' burnout at '+(y/1000).toFixed(1)+' km');coast=.6;A.parts.forEach(q=>{if(q.p.stage===cur.n&&!gone[q.p.id])gone[q.p.id]=t||.001;});separated=true;stIx++;cur=sg[stIx]||null;cp0=cur?cur.coreProp:0;bs=cur?cur.boosters.map(b=>Object.assign({},b)):[];}}
   else if(coast>0){coast-=dt;if(coast<=0&&cur)ev(t,'Ignition, stage '+cur.n);}
   m=total();
   const drag=.5*rho*v*Math.abs(v)*(cdA);
   const a=(F-drag)/m-g;
   if(!lifted&&F>0&&a<=0&&y<1){out.samples.push({t:t,y:0,v:0,m:m,F:F,q:0,a:0,stage:cur?cur.n:0,gone:Object.assign({},gone)});t+=dt;if(t>3){out.outcome='PAD_CRASH';ev(t,'Not enough thrust. The rocket stays on the pad.');return out;}continue;}
   v+=a*dt;y+=v*dt;if(y<0){y=0;if(v<0)v=0;}t+=dt;
   const q=.5*rho*v*v;if(q>out.maxQ)out.maxQ=q;if(y>out.maxY)out.maxY=y;
   if(!lifted&&y>5){lifted=true;ev(t,'Liftoff');}
   const acc=Math.abs(a+g)/S.G0;if(acc>out.maxA)out.maxA=acc;
   const mgNow=stIx===0?Math.min(A.margins[0].margin,(A.margins[1]||A.margins[0]).margin):(A.margins[Math.min(A.margins.length-1,stIx+1)]||A.margins[0]).margin;
   if(lifted&&mgNow<0&&v>25&&!tumble){tumble=true;ev(t,'Rocket began to tumble: centre of pressure ahead of centre of gravity');}
   if(tumble&&y>20&&t>1){out.outcome='TUMBLE';out.samples.push({t:t,y:y,v:v,m:m,F:F,q:q,a:a,stage:cur?cur.n:0,gone:Object.assign({},gone),tumble:1});return out;}
   if(lifted&&!out.struct&&y>100){out.struct=1;const ws=A.struct.reduce((z,s)=>s.margin<z.margin?s:z,{margin:9});if(ws.margin<1){out.outcome='BREAKUP';ev(t,(ws.p.name||'A tank')+' buckled under load at '+(y/1000).toFixed(2)+' km');out.samples.push({t:t,y:y,v:v,m:m,F:F,q:q,a:a,stage:cur?cur.n:0,gone:Object.assign({},gone),break:1});return out;}}
   if(y>=70000&&!out.fair){out.fair=1;ev(t,'Passed 70 km');}
   if(n%4===0)out.samples.push({t:t,y:y,v:v,m:m,F:F,q:q,a:a,stage:cur?cur.n:0,gone:Object.assign({},gone)});
   if(!cur&&coast<=0&&F===0&&(v<=0||y>=S.TARGET_ALT)){if(v>0)out.maxY=Math.max(out.maxY,y+v*v/(2*g));ev(t,(v>0?'Reached ':'Apogee ')+(out.maxY/1000).toFixed(1)+' km');break;}
  }
  out.outcome=out.outcome||(out.maxY>=S.TARGET_ALT?'ORBIT':'SUBORBITAL');
  out.samples.push({t:t,y:y,v:v,m:m,F:0,q:0,a:0,stage:0,gone:Object.assign({},gone),end:1});
  return out;}

 /* ---- templates ---- */
 function fromList(name,mat,list){return sanitize({name:name,mat:mat,parts:list});}
 function upperFins(d){const r=layout(d).find(w=>w.p.name==='Upper engine'),f=d.parts.find(p=>p.name==='Upper fins');if(r&&f)f.lift=r.y0;return d;}
 const TEMPLATES={
  starter:{name:'Single stage',note:'One tank, one engine. The simplest rocket that reaches 100 km.',make:()=>fromList('Single stage','al-standard',[
   {kind:'engine',name:'Main engine',rt:4.4,eps:18,pc:7,stage:1},{kind:'tank',name:'Propellant tank',r:.5,L:4,t:3,fuel:'kerolox',stage:1},
   {kind:'avionics',name:'Guidance',r:.42,L:.3},{kind:'payload',name:'Payload',r:.45,L:1.2,m:200},{kind:'nose',name:'Nose',r:.5,L:1.6,shape:'ogive',t:2},
   {kind:'fin',name:'Fins',span:1.15,root:1.6,tip:.55,sweep:.8,n:4,t:6,lift:0}])},
  twostage:{name:'Two stage',note:'A booster stage and an upper stage. More delta-v for the mass.',make:()=>upperFins(fromList('Two stage','al-lithium',[
   {kind:'engine',name:'Booster engine',rt:5.2,eps:12,pc:8,stage:1},{kind:'tank',name:'Booster tank',r:.55,L:3.2,t:3,fuel:'kerolox',stage:1},{kind:'decoupler',name:'Interstage',r:.55,L:.2,stage:1},
   {kind:'engine',name:'Upper engine',rt:2.3,eps:40,pc:7,stage:2},{kind:'tank',name:'Upper tank',r:.45,L:1.8,t:2,fuel:'kerolox',stage:2},
   {kind:'avionics',name:'Guidance',r:.4,L:.3},{kind:'payload',name:'Payload',r:.42,L:1.0,m:150},{kind:'nose',name:'Nose',r:.45,L:1.5,shape:'ogive',t:2},
   {kind:'fin',name:'Booster fins',span:1.4,root:1.9,tip:.6,sweep:.9,n:4,t:6,lift:0,stage:1},
   {kind:'fin',name:'Upper fins',span:1.05,root:1.4,tip:.45,sweep:.7,n:4,t:5,lift:0,stage:2}]))},
  strap:{name:'Strap-on boosters',note:'A core stage with two solid boosters for extra lift-off thrust.',make:()=>fromList('Strap-on boosters','al-standard',[
   {kind:'engine',name:'Core engine',rt:3.6,eps:20,pc:7,stage:2},{kind:'tank',name:'Core tank',r:.5,L:3.2,t:3,fuel:'kerolox',stage:2},
   {kind:'avionics',name:'Guidance',r:.42,L:.3},{kind:'payload',name:'Payload',r:.45,L:1.2,m:200},{kind:'nose',name:'Nose',r:.5,L:1.6,shape:'ogive',t:2},
   {kind:'booster',name:'Solid booster',r:.24,L:2.2,t:2,fuel:'solid',rt:3.2,eps:8,pc:6,n:2,lift:0,stage:1},
   {kind:'fin',name:'Fins',span:1.5,root:2,tip:.7,sweep:1,n:4,t:6,lift:0,stage:2}])},
  blank:{name:'Blank sheet',note:'Start from nothing and model every part yourself.',make:()=>sanitize({name:'My rocket',mat:'al-standard',parts:[]})}
 };

 /* ---- 3D mesh for the viewer: faces of [x,y,z] points, y up ---- */
 function revFaces(pts,y0,seg,ox,oz,kind,pid,col,flip){const F=[];
  for(let i=0;i<pts.length-1;i++){const a=pts[i],b=pts[i+1];if(a[1]<1e-5&&b[1]<1e-5)continue;
   for(let k=0;k<seg;k++){const t0=2*PI*k/seg,t1=2*PI*(k+1)/seg,c0=Math.cos(t0),s0=Math.sin(t0),c1=Math.cos(t1),s1=Math.sin(t1);
    const q=[[ox+a[1]*c0,y0+a[0],oz+a[1]*s0],[ox+a[1]*c1,y0+a[0],oz+a[1]*s1],[ox+b[1]*c1,y0+b[0],oz+b[1]*s1],[ox+b[1]*c0,y0+b[0],oz+b[1]*s0]];
    F.push({v:b[1]<1e-5?[q[0],q[1],q[2]]:a[1]<1e-5?[q[0],q[2],q[3]]:q,pid:pid,col:col,kind:kind});}}
  // cap the open ends
  [[pts[0],0],[pts[pts.length-1],1]].forEach(e=>{const r=e[0][1];if(r<1e-4)return;const v=[];for(let k=0;k<seg;k++){const t=2*PI*k/seg;v.push([ox+r*Math.cos(t),y0+e[0][0],oz+r*Math.sin(t)]);}F.push({v:v,pid:pid,col:col,kind:kind,cap:1});});
  return F;}
 function finFaces(f,rb,pid,col,stackY){const F=[],th=Math.max(.004,f.t/1000)/2;
  for(let i=0;i<f.n;i++){const ang=2*PI*i/f.n+PI/4,c=Math.cos(ang),s=Math.sin(ang),px=-s,pz=c;
   const P=(rad,y,sd)=>[ (rb+rad)*c+px*th*sd,f.lift+y,(rb+rad)*s+pz*th*sd];
   const poly=[[0,0],[f.span,f.sweep],[f.span,f.sweep+f.tip],[0,f.root]];
   [1,-1].forEach(sd=>F.push({v:poly.map(q=>P(q[0],q[1],sd)),pid:pid,col:col,kind:'fin'}));
   for(let j=0;j<4;j++){const a=poly[j],b=poly[(j+1)%4];F.push({v:[P(a[0],a[1],1),P(b[0],b[1],1),P(b[0],b[1],-1),P(a[0],a[1],-1)],pid:pid,col:col,kind:'fin'});}}
  return F;}
 const MATCOL={'al-standard':'#d9dde6','al-lithium':'#bcd6ee','steel':'#8f98a3','titanium':'#b8a98c','cfrp':'#454b57','printed':'#c3b0e4','reclaimed':'#c49f78',custom:'#e0c36a'};
 const SKIN={tank:1,nose:1,decoupler:1,booster:1,fin:1};
 function colorOf(d,p){return SKIN[p.kind]?(MATCOL[p.mat||d.mat]||KINDS[p.kind].color):KINDS[p.kind].color;}
 function mesh(d,seg){seg=seg||28;const A=analyze(d),rows=A.rows,F=[];
  rows.forEach(w=>{const p=w.p,col=colorOf(d,p);
   if(!w.side){F.push.apply(F,revFaces(profileOf(p),w.y0,seg,0,0,p.kind,p.id,col));}
   else if(p.kind==='fin'){F.push.apply(F,finFaces(p,bodyRadius(rows,p.lift+p.root*.5)||A.Rref,p.id,col));}
   else if(p.kind==='booster'){const g=engineGeom(p.rt,p.eps),ymid=p.lift+g.L+p.L/2,rad=(bodyRadius(rows,ymid)||A.Rref)+p.r+.01;
    for(let i=0;i<p.n;i++){const ang=2*PI*i/p.n,ox=rad*Math.cos(ang),oz=rad*Math.sin(ang);
     F.push.apply(F,revFaces(g.pts,p.lift,16,ox,oz,'engine',p.id,KINDS.engine.color));
     F.push.apply(F,revFaces(cyl(p.r,p.L),p.lift+g.L,18,ox,oz,'booster',p.id,col));
     F.push.apply(F,revFaces(noseProfile('ogive',p.r,2.4*p.r),p.lift+g.L+p.L,18,ox,oz,'booster',p.id,col));}}});
  return {faces:F,height:A.height,Rmax:A.Rmax};}

 const api={colorOf,MATCOL,KINDS,SHAPES,LIMITS,TEMPLATES,mk,sanitize,layout,analyze,fly,mesh,profileOf,lengthOf,engineGeom,matOf,bodyRadius,clamp};
 return api;
})();
if(typeof module!=='undefined')module.exports=WS;
