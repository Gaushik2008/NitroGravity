// Reliability and failure-mode tests
const S=require('../src/sim.js');let ok=true;const t=(n,c,x)=>{console.log((c?'ok   ':'FAIL ')+n+(x?'  ('+x+')':''));if(!c)ok=false;};
const B=S.EXAMPLES.B.build||S.EXAMPLES.B;
const N=()=>({thrust:1,isp:1,drag:1,mass:1,rho:1,wind:0});
const fly=(mc)=>{const f=S.newFlight(B,mc);let c=0;while(f.phase==='burn'&&c++<80000)S.stepFlight(f);return f;};
const nom=fly(N());
// forced failures
const fc=fly(Object.assign(N(),{fail:{core:{t:30}}}));
t('a core engine failure at 30 s ends the mission short of orbit',fc.outcome!=='ORBIT'&&fc.maxY<nom.maxY,(fc.maxY/1000).toFixed(1)+' vs '+(nom.maxY/1000).toFixed(1)+' km');
t('the failure is logged and recorded',fc.events.some(e=>/ENGINE FAILURE/.test(e.s))&&fc.failures&&fc.failures[0].kind==='core');
const g=S.newFlight(B,Object.assign(N(),{fail:{core:{t:0.1}}}));S.stepFlight(g);
for(let i=0;i<5;i++)S.stepFlight(g);
t('unburnt propellant becomes dead weight (core mass does not vanish)',g.core.prop===0&&g.core.dry>S.PARTS.find(p=>p.id==='core-stage').dry+1000,'core dry '+g.core.dry.toFixed(0)+' kg');
const fb=fly(Object.assign(N(),{fail:{boosters:[{i:0,t:10}]}}));
t('a booster failure at 10 s lowers apogee and the booster stays attached',fb.maxY<nom.maxY&&fb.boosters[0].attached&&fb.events.some(e=>/BOOSTER FAILURE/.test(e.s)));
t('a late core failure costs less than an early one',fly(Object.assign(N(),{fail:{core:{t:140}}})).maxY>fc.maxY);
const fs=fly(Object.assign(N(),{struct:.1}));
t('structure at 10% of rated strength breaks up',fs.outcome==='BREAKUP');
t('structure at its rated strength does not',fly(Object.assign(N(),{struct:1})).outcome==='ORBIT');
t('a missing struct key behaves as rated (back-compatible)',fly(N()).outcome==='ORBIT'&&nom.maxY===fly(N()).maxY);
// Monte Carlo
const off=S.monteCarlo(B,{n:200,seed:5}),on=S.monteCarlo(B,{n:200,seed:5,reliability:true});
t('reliability off is the default and reports no failure modes',off.failureModes===null);
t('reliability on reports modes and lowers the chance of orbit',on.failureModes&&on.pOrbit<=off.pOrbit,off.pOrbit.toFixed(3)+' -> '+on.pOrbit.toFixed(3));
t('same seed gives the same reliability result',JSON.stringify(on)===JSON.stringify(S.monteCarlo(B,{n:200,seed:5,reliability:true})));
t('runs with no injected failure orbit at least as often as the whole set',on.failureModes.noInjectedFailure.pOrbitGiven>=on.pOrbit-1e-9);
const all=S.monteCarlo(B,{n:60,seed:2,reliability:true,rates:{coreOut:1,boosterOut:0,structSigma:0}});
t('a core failure rate of 1 hits every flight and most of them are lost',all.failureModes.coreOut.count===60&&all.pOrbit<.4&&all.failureModes.coreOut.pOrbitGiven<.4,'P(orbit) '+all.pOrbit.toFixed(2));
const none=S.monteCarlo(B,{n:60,seed:2,sigma:{thrust:0,isp:0,drag:0,mass:0,rho:0,wind:0},reliability:true,rates:{coreOut:0,boosterOut:0,structSigma:0}});
t('zero rates and zero scatter reproduce the nominal flight',Math.abs(none.apogeeKm.mean-none.nominal.apogeeKm)<1e-6&&none.pOrbit===1);
let bad=0;[{coreOut:2},{boosterOut:-.1}].forEach(r=>{try{S.monteCarlo(B,{n:5,reliability:true,rates:r});}catch(e){bad++;}});
t('rejects rates outside 0 to 1',bad===2);
t('a design with more boosters has more booster-failure exposure',S.monteCarlo(Object.assign({},B,{counts:Object.assign({},B.counts,{'booster-side':2})}),{n:300,seed:9,reliability:true,rates:{coreOut:0,boosterOut:.2,structSigma:0}}).failureModes.boosterOut.count>S.monteCarlo(B,{n:300,seed:9,reliability:true,rates:{coreOut:0,boosterOut:.2,structSigma:0}}).failureModes.boosterOut.count);
const A=S.monteCarlo(S.EXAMPLES.A.build||S.EXAMPLES.A,{n:20,seed:1,reliability:true});
t('a design that cannot lift off is still 100% pad crash',A.outcomes.PAD_CRASH===20);
const o=S.optimizeDesign(B,{n:60,reliability:true});
t('the optimizer accepts reliability and still finds a robust design',o.candidates.length>0&&o.baseline.pOrbit<=1);
process.exit(ok?0:1);
