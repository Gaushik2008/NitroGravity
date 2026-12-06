const W=require('../src/workshop.js');let n=0,bad=0;
const ok=(c,m)=>{n++;if(c)console.log('ok  ',m);else{bad++;console.log('FAIL',m);}};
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
for(const k of['starter','twostage','strap']){d=T[k].make();A=W.analyze(d);ok(A.ok&&W.fly(d,A).outcome==='ORBIT',k+' template passes every check and reaches orbit');}
// physics sanity
d=T.starter.make();A=W.analyze(d);const tk=d.parts.find(p=>p.kind==='tank');ok(Math.abs(A.parts.find(q=>q.p===tk).prop-1030*Math.PI*Math.pow(.497,2)*4*.94)<5,'propellant mass = density x tank volume');
const e1=W.analyze(d).Fsl;d.parts.find(p=>p.kind==='engine').rt*=2;ok(W.analyze(d).Fsl>3*e1,'doubling throat radius roughly quadruples thrust');
d=T.starter.make();const m0=W.analyze(d).mass.dry;d.mat='cfrp';ok(W.analyze(d).mass.dry<m0,'carbon composite is lighter than aluminium');
// sanitising hostile input
const hs=W.sanitize({name:'<img>'.repeat(30),mat:'nope',parts:[{kind:'tank',r:'abc',L:1e9,t:-5,fuel:'x'},{kind:'bogus'},null,{kind:'fin',n:99}]});
ok(hs.parts.length===2&&hs.parts[0].L<=8&&hs.parts[0].r>=.1&&hs.parts[0].t>=.5&&hs.parts[1].n<=6,'sanitize clamps hostile import');
const mesh=W.mesh(T.starter.make());ok(mesh.faces.length>500&&mesh.faces.every(f=>f.v.every(p=>p.every(Number.isFinite))),'mesh has only finite vertices ('+mesh.faces.length+' faces)');
console.log(n-bad+'/'+n+' passed');process.exit(bad?1:0);
