// Reference calculations for the physics engine. Expected values are derived by hand in the comments, not read from the code.
const S=require('../src/sim.js');let bad=0;
for(const r of S.validationReport()){if(!r.pass)bad++;console.log((r.pass?'ok   ':'FAIL ')+r.name+'  expected '+r.expected+'  actual '+r.actual);}
// Extra boundary cases
const chk=(n,c)=>{if(!c)bad++;console.log((c?'ok   ':'FAIL ')+n);};
chk('standard gravity constant is 9.80665',S.G0===9.80665);
chk('rocket equation: equal masses give zero delta-v',S.deltaVIdeal(300,1000,1000)===0);
chk('gravity at surface equals surface g',S.gravityAt(S.WORLDS.moon,0)===1.62);
chk('Moon has no atmosphere in the model',S.WORLDS.moon.rho===0);
chk('net power refuses negative generation',S.netPower(-1,1)===null);
// Part counts are never trusted: hostile values collapse to a legal whole number instead of hanging, going negative or poisoning results with NaN.
{const base=()=>({counts:Object.assign({},S.EXAMPLES.B.counts),mat:'al-standard',crew:4,world:'earth',budget:1e6});
 const withN=(id,v)=>{const b=base();b.counts[id]=v;return b;};
 const lim=S.PARTS.find(p=>p.id==='booster-side').max;
 const none=S.evalBuild(withN('booster-side',0));
 for(const [label,v,exp] of [['Infinity',Infinity,lim],['1e9',1e9,lim],['NaN',NaN,0],['"abc"','abc',0],['-1',-1,0],['0.5',.5,0],['null',null,0],['"3" (text number)','3',lim]]){
  const b=withN('booster-side',v);const t0=Date.now();const d=S.evalBuild(b);const r=S.runHeadless(b);
  chk('count '+label+' becomes '+exp+' and the flight terminates',S.count(b,'booster-side')===exp&&Number.isFinite(d.mass)&&Number.isFinite(d.twr)&&Number.isFinite(r.maxY)&&Date.now()-t0<2000);}
 chk('negative count adds no negative mass',S.evalBuild(withN('booster-side',-5)).mass===none.mass);
 chk('half a booster is not a booster',S.evalBuild(withN('booster-side',.5)).mass===none.mass);
 const both=base();both.counts['booster-side']=2;both.counts['booster-heavy']=2;
 chk('side + heavy boosters never exceed 2 in total',S.count(both,'booster-side')+S.count(both,'booster-heavy')===2);
 chk('missing counts object does not crash',S.count({},'camera')===0&&S.count(null,'camera')===0);
 chk('normal builds are unchanged by sanitising',S.evalBuild(Object.assign(base(),{counts:S.EXAMPLES.B.counts})).mass===2900);}
// Pitch programs and 2-D flight
{const mkb=(k,p)=>Object.assign({world:'earth',budget:1e6,pitch:p},S.EXAMPLES[k]);
 const fly=(k,p)=>S.runHeadless(mkb(k,p));
 chk('pitchAt: table ends and interpolation',S.pitchAt([[0,0],[1000,0],[11000,10]],500)===0&&Math.abs(S.pitchAt([[0,0],[1000,0],[11000,10]],6000)-5)<1e-9&&S.pitchAt([[0,0],[1000,0],[11000,10]],1e9)===10);
 chk('pitchAt: bad altitude falls back to the first angle',S.pitchAt(S.PITCH_PROGRAMS.gentle.table,NaN)===0&&S.pitchAt(S.PITCH_PROGRAMS.gentle.table,-50)===0&&S.pitchAt(null,5000)===0);
 chk('unknown pitch program name falls back to vertical',S.pitchKey({pitch:'<script>'})==='vertical'&&S.pitchKey({})==='vertical'&&S.pitchKey(null)==='vertical');
 chk('vertical flight has zero downrange and a 90 degree path',fly('B','vertical').x===0&&fly('B','vertical').gamma===90);
 for(const p of ['gentle','standard']){const r=fly('B',p);
  chk(p+': builds downrange and horizontal speed',r.x>1000&&r.vx>100);
  chk(p+': all state stays finite and propellant non-negative',[r.x,r.vx,r.v,r.y,r.maxY,r.gamma].every(Number.isFinite)&&r.core.prop>=0);
  chk(p+': flight-path angle is within -180..180 degrees',r.gamma>=-180&&r.gamma<=180);
  const r2=fly('B',p);chk(p+': repeats exactly',r.x===r2.x&&r.maxY===r2.maxY&&r.t===r2.t);}
 {const f=S.newFlight(mkb('B','standard'));let prev=0,mono=true,n=0;while(f.phase==='burn'&&n++<80000){S.stepFlight(f);if(f.x<prev-1e-9)mono=false;prev=f.x;}chk('downrange never decreases on an ascent',mono);}
 chk('pad crash stays a pad crash under any pitch program',fly('A','standard').outcome==='PAD_CRASH'&&fly('A','gentle').outcome==='PAD_CRASH');
 }
// Mission report must never turn a failed or unflown mission into a success.
{const mkb=k=>Object.assign({world:'earth',budget:1e6},S.EXAMPLES[k]);
 const rep=k=>{const b=mkb(k);return S.missionReport(b,S.runHeadless(b),{name:k});};
 chk('report: clean flight distinguishes altitude milestone from orbit',rep('B').verdict==='ASCENT MILESTONE REACHED, ALL GATES PASSED'&&/not orbital insertion/i.test(rep('B').flight.outcomeText));
 chk('report: pad crash is FAILED',rep('A').verdict==='FAILED'&&rep('A').flight.outcome==='PAD_CRASH');
 chk('report: power failure is FAILED',rep('C').verdict==='FAILED'&&rep('C').flight.outcome==='POWER');
 chk('report: unflown design says NOT FLOWN',S.missionReport(mkb('B'),null,{}).verdict==='NOT FLOWN');
 chk('report: no research is stated, not invented',/No research sources/.test(rep('B').research.note)&&rep('B').research.references.length===0);
 chk('report: unusable research entries are dropped',S.missionReport(mkb('B'),null,{research:[{title:'x'},{url:'u'},{title:'T',url:'https://x.org'}]}).research.references.length===1);
 const h=S.reportHTML(Object.assign(rep('B'),{mission:Object.assign({},rep('B').mission,{name:'<img src=x onerror=alert(1)>'})}));
 chk('report: HTML escapes mission names',h.indexOf('<img src=x')<0);}
console.log(bad?bad+' failed':'engineering reference checks passed');process.exit(bad?1:0);
