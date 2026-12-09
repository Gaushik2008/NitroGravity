// Design optimizer tests
const S=require('../src/sim.js');let ok=true;const t=(n,c,x)=>{console.log((c?'ok   ':'FAIL ')+n+(x?'  ('+x+')':''));if(!c)ok=false;};
const B=S.EXAMPLES.B.build||S.EXAMPLES.B;
const r=S.optimizeDesign(B,{objective:'cost',n:100,top:5});
t('searches the whole space (<=6 mixes x 7 materials)',r.evaluated>0&&r.evaluated<=42,String(r.evaluated));
t('finds at least one robust design',r.candidates.length>0,r.candidates.length+' found');
t('every candidate passes the gates and the dispersion floor',r.candidates.every(c=>S.runHeadless(c.b).d.allPass&&c.pOrbit>=.9));
t('cost ranking is ascending',r.candidates.every((c,i,a)=>i===0||a[i-1].cost<=c.cost));
t('best design is no more expensive than the current one',r.candidates[0].cost<=r.baseline.cost+1e-6,'$'+r.candidates[0].cost+' vs $'+r.baseline.cost);
t('payload and crew are never changed',r.candidates.every(c=>c.b.crew===B.crew&&['camera','solar-wing'].every(k=>(c.b.counts[k]||0)===(B.counts[k]||0))));
t('deterministic for a fixed seed',JSON.stringify(S.optimizeDesign(B,{n:100,top:3}).candidates.map(c=>c.label))===JSON.stringify(S.optimizeDesign(B,{n:100,top:3}).candidates.map(c=>c.label)));
const e=S.optimizeDesign(B,{objective:'efficiency',n:100});t('efficiency objective ranks by efficiency',e.candidates.every((c,i,a)=>i===0||a[i-1].eff>=c.eff-1e-9));
const strict=S.optimizeDesign(B,{minP:1.01,n:50});t('impossible robustness floor returns no candidates',strict.candidates.length===0);
let threw=false;try{S.optimizeDesign(B,{objective:'nope'});}catch(x){threw=true;}t('rejects unknown objective',threw);
const A=S.optimizeDesign(S.EXAMPLES.A.build||S.EXAMPLES.A,{n:50});t('works on a failing design',A.baseline.outcome==='PAD_CRASH'&&Array.isArray(A.candidates));
const t0=Date.now();S.optimizeDesign(B,{n:150});t('full search under 10 s',Date.now()-t0<10000,(Date.now()-t0)+' ms');
console.log(JSON.stringify(r.baseline),'\n',r.candidates.map(c=>c.label+' $'+c.cost+' P='+c.pOrbit.toFixed(2)).join('\n '));
process.exit(ok?0:1);
