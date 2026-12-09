// Monte Carlo dispersion analysis tests
const S=require('../src/sim.js');let ok=true;const t=(n,c,x)=>{console.log((c?'ok   ':'FAIL ')+n+(x?'  ('+x+')':''));if(!c)ok=false;};
const B=S.EXAMPLES.B.build||S.EXAMPLES.B;
const nom=S.runHeadless(B);
const a=S.monteCarlo(B,{n:150,seed:7}),b=S.monteCarlo(B,{n:150,seed:7}),c=S.monteCarlo(B,{n:150,seed:8});
t('nominal run unchanged by the hooks (Example B reaches ORBIT)',nom.outcome==='ORBIT'&&nom.maxY/1000>100&&nom.maxY/1000<150,nom.outcome+' '+(nom.maxY/1000).toFixed(1));
t('same seed gives identical results',JSON.stringify(a.apogeeKm)===JSON.stringify(b.apogeeKm)&&a.pOrbit===b.pOrbit);
t('different seed gives different samples',JSON.stringify(a.apogeeKm)!==JSON.stringify(c.apogeeKm));
t('outcome counts add up to n',Object.values(a.outcomes).reduce((x,y)=>x+y,0)===150);
t('percentiles are ordered',a.apogeeKm.min<=a.apogeeKm.p5&&a.apogeeKm.p5<=a.apogeeKm.p50&&a.apogeeKm.p50<=a.apogeeKm.p95&&a.apogeeKm.p95<=a.apogeeKm.max);
t('histogram holds every sample',a.hist.bins.reduce((x,y)=>x+y,0)===150);
t('probabilities are within 0..1',a.pOrbit>=0&&a.pOrbit<=1&&a.pReach>=0&&a.pReach<=1,'P(orbit) '+a.pOrbit.toFixed(2));
t('zero spread reproduces the nominal flight',(()=>{const z=S.monteCarlo(B,{n:5,sigma:{thrust:0,isp:0,drag:0,mass:0,rho:0,wind:0}});return Math.abs(z.apogeeKm.mean-z.nominal.apogeeKm)<1e-6&&z.apogeeKm.sd<1e-6;})());
t('more thrust raises apogee (positive sensitivity)',a.sens.find(s=>s.input==='thrust').corr>0);
t('more drag lowers apogee (negative sensitivity)',a.sens.find(s=>s.input==='drag').corr<0);
const A=S.monteCarlo(S.EXAMPLES.A.build||S.EXAMPLES.A,{n:20,seed:1});
t('an under-powered design never reaches orbit under dispersion',A.pOrbit===0&&A.outcomes.PAD_CRASH===20);
const t0=Date.now();S.monteCarlo(B,{n:200});t('200 flights run in under 5 s',Date.now()-t0<5000,(Date.now()-t0)+' ms');
process.exit(ok?0:1);
