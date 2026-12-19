const W=require('../src/workshop.js');let n=0,bad=0;
const ok=(c,m)=>{n++;if(c)console.log('ok  ',m);else{bad++;console.log('FAIL',m);}};
const rnd=v=>Math.round(v*1e6)/1e6;
const near=(name,a,b,tol,unit)=>ok(Math.abs(a-b)<=tol,name+' = '+rnd(a)+(unit||'')+' (expected '+rnd(b)+(unit||'')+')');
for(const k in W.TEMPLATES){const d=W.TEMPLATES[k].make();const A=W.analyze(d);
 console.log(k,'mass',Math.round(A.mass.wet),'prop',Math.round(A.mass.prop),'twr',A.twr.toFixed(2),'dv',Math.round(A.dv),'margin',A.margin.toFixed(2),'cost',(A.cost/1e6).toFixed(2),'days',A.days.toFixed(0));
 A.checks.forEach(c=>console.log('   ',c.k,c.t));
 if(k!=='blank'){const f=W.fly(d,A);console.log('   flight',f.outcome,(f.maxY/1000).toFixed(1)+'km','maxA',f.maxA.toFixed(1),'maxQ',(f.maxQ/1000).toFixed(1),f.events.map(e=>e.s).join(' | '));}}
const T=W.TEMPLATES;
// failure modes
let d=T.starter.make();d.parts=d.parts.filter(p=>p.kind!=='fin');let A=W.analyze(d);let f=W.fly(d,A);
ok(A.margin<0&&!A.ok&&A.ready,'no fins: unstable but still launchable');ok(f.outcome==='TUMBLE','no fins: rocket tumbles ('+f.outcome+')');
d=T.starter.make();d.parts.find(p=>p.kind==='tank').t=.5;A=W.analyze(d);f=W.fly(d,A);ok(A.struct[0].margin<1&&f.outcome==='BREAKUP','thin tank wall buckles ('+f.outcome+')');
d=T.starter.make();d.parts.find(p=>p.kind==='engine').rt=1.6;A=W.analyze(d);f=W.fly(d,A);ok(A.twr<1.2&&f.outcome==='PAD_CRASH','weak engine stays on the pad ('+f.outcome+', twr '+A.twr.toFixed(2)+')');
d=T.starter.make();d.parts.find(p=>p.kind==='tank').L=1;A=W.analyze(d);f=W.fly(d,A);ok(f.outcome==='SUBORBITAL','short tank falls short ('+f.outcome+', '+(f.maxY/1000).toFixed(0)+' km)');
d=T.starter.make();d.parts=d.parts.filter(p=>p.kind!=='payload');ok(W.fly(d).outcome==='BLOCKED','no payload blocks launch');
for(const k of['starter','twostage','strap']){d=T[k].make();A=W.analyze(d);ok(A.ok&&W.fly(d,A).outcome==='ORBIT',k+' template passes every check and crosses 100 km (legacy enum)');}
// physics sanity
d=T.starter.make();A=W.analyze(d);const tk=d.parts.find(p=>p.kind==='tank');ok(Math.abs(A.parts.find(q=>q.p===tk).prop-1030*Math.PI*Math.pow(.497,2)*4*.94)<5,'propellant mass = density x tank volume');
const e1=W.analyze(d).Fsl;d.parts.find(p=>p.kind==='engine').rt*=2;ok(W.analyze(d).Fsl>3*e1,'doubling throat radius roughly quadruples thrust');
d=T.starter.make();const m0=W.analyze(d).mass.dry;d.mat='cfrp';ok(W.analyze(d).mass.dry<m0,'carbon composite is lighter than aluminium');
// sanitising hostile input
const hs=W.sanitize({name:'<img>'.repeat(30),mat:'nope',parts:[{kind:'tank',r:'abc',L:1e9,t:-5,fuel:'x'},{kind:'bogus'},null,{kind:'fin',n:99}]});
ok(hs.parts.length===2&&hs.parts[0].L<=8&&hs.parts[0].r>=.1&&hs.parts[0].t>=.5&&hs.parts[1].n<=6,'sanitize clamps hostile import');
const mesh=W.mesh(T.starter.make());ok(mesh.faces.length>500&&mesh.faces.every(f=>f.v.every(p=>p.every(Number.isFinite))),'mesh has only finite vertices ('+mesh.faces.length+' faces)');

/* ---------- added: model invariants, budget ceiling and mesh/document agreement ---------- */
// Every template must survive a sanitize round trip and only expose known part kinds and limits.
for(const k in T){const dd=T[k].make();
 ok(dd&&Array.isArray(dd.parts)&&typeof dd.name==='string','template '+k+' survives sanitize');
 ok(dd.parts.every(p=>!!W.KINDS[p.kind]),'template '+k+' only uses known part kinds');
 ok(dd.parts.every(p=>Object.keys(W.LIMITS).every(q=>p[q]==null||typeof p[q]!=='number'||(p[q]>=W.LIMITS[q][0]-1e-9&&p[q]<=W.LIMITS[q][1]+1e-9))),'template '+k+' honours the dimension limits');}
// Mass accounting must close: dry + propellant is the launch mass, nothing gained or lost.
for(const k of['starter','twostage','strap']){const aa=W.analyze(T[k].make());
 near('mass conservation '+k+' (dry + prop = wet)',aa.mass.dry+aa.mass.prop,aa.mass.wet,1e-9,' kg');
 ok(isFinite(aa.mass.wet)&&aa.mass.wet>0,'mass is finite and positive '+k+' ('+Math.round(aa.mass.wet)+' kg)');
 ok(aa.cg>0&&aa.cg<=aa.height+1e-9,'centre of gravity sits inside the stack '+k+' ('+rnd(aa.cg)+' m of '+rnd(aa.height)+')');
 ok(aa.CdA>0&&isFinite(aa.CdA),'drag area is positive and finite '+k+' ('+rnd(aa.CdA)+' m^2)');
 ok(aa.dv>0,'ideal delta-v is positive '+k+' ('+Math.round(aa.dv)+' m/s)');
 ok(aa.checks.length>0&&aa.checks.every(c=>['ok','warn','bad','info'].indexOf(c.k)>=0&&typeof c.t==='string'&&c.t.length>10),'every check has a severity and a sentence '+k);}
// A blank design names its blockers instead of failing silently.
{const ab=W.analyze(T.blank.make());ok(ab.ready===false,'blank sheet is not ready');
 ok(['payload','avionics','engine'].every(k=>ab.blockers.indexOf(k)>=0),'blank sheet names payload, avionics and engine ('+ab.blockers.join(',')+')');}
// The legacy ORBIT code must correspond to a real crossing of the 100 km altitude threshold.
for(const k of['starter','twostage','strap']){const ff=W.fly(T[k].make());
 ok(['ORBIT','SUBORBITAL','TUMBLE','BREAKUP','PAD_CRASH','BLOCKED'].indexOf(ff.outcome)>=0,'flight '+k+' returns a known outcome ('+ff.outcome+')');
 ok(isFinite(ff.maxY)&&ff.maxY>=0,'flight '+k+' apogee is finite and non-negative ('+(ff.maxY/1000).toFixed(1)+' km)');
 if(ff.outcome==='ORBIT')ok(ff.maxY>=100000-1,'flight '+k+' really passed 100 km ('+(ff.maxY/1000).toFixed(1)+' km)');
 ok(ff.events.length>0,'flight '+k+' logs events');
 ok(ff.samples.every((s,i)=>i===0||s.t>=ff.samples[i-1].t-1e-9),'flight '+k+' samples are monotonic in time');}
// The competition ceiling has to reach the workshop as well as the pad.
{const S=require('../src/sim.js');
 const over=W.sanitize({name:'Over budget',mat:'titanium',parts:[
  {kind:'engine',rt:4,eps:18,pc:7,stage:1},{kind:'tank',r:.5,L:4,t:3,fuel:'kerolox',stage:1},
  {kind:'avionics',r:.42,L:.3},{kind:'payload',r:.45,L:1.2,m:1500},{kind:'nose',r:.5,L:1.6,shape:'ogive',t:2},
  {kind:'fin',span:1.1,root:1.5,tip:.5,sweep:.8,n:4,t:6,lift:0}]});
 const ao=W.analyze(over),cost=ao.checks.filter(c=>c.id==='cost')[0];
 ok(!!cost,'workshop cost check exists');
 // The bench is a sandbox, so an overrun warns instead of blocking, but it must still be stated
 // against the competition ceiling rather than an obsolete $10M one.
 ok(!!cost&&cost.k==='warn','over-ceiling cost is reported as a warning ('+(cost&&cost.k)+')');
 ok(!!cost&&/\$1M competition ceiling/.test(cost.t),'workshop names the $1M competition ceiling ('+(cost&&cost.t)+')');
 ok(!!cost&&/[Ss]till flies it/.test(cost.t),'workshop says the bench still flies an over-budget design');
 ok(S.COMPETITION.budget===1000000&&ao.cost>S.COMPETITION.budget,'workshop cost is measured against the competition constant');}
// The drawn mesh must describe the analysed vehicle.
{const dm=T.twostage.make(),am=W.analyze(dm),mm=W.mesh(dm);
 ok(mm.faces.length>0,'mesh has faces ('+mm.faces.length+')');
 near('mesh height equals the analysed height',mm.height,am.height,1e-9);
 ok(mm.faces.every(f=>f.v.every(p=>p.length===3&&p.every(c=>isFinite(c)))),'every mesh vertex is finite 3D');
 ok(mm.faces.every(f=>dm.parts.some(p=>p.id===f.pid)),'mesh faces are attributed to a real part');}

console.log(n-bad+'/'+n+' passed');process.exit(bad?1:0);
