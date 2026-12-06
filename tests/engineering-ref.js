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
// Mission report must never turn a failed or unflown mission into a success.
{const mkb=k=>Object.assign({world:'earth',budget:1e6},S.EXAMPLES[k]);
 const rep=k=>{const b=mkb(k);return S.missionReport(b,S.runHeadless(b),{name:k});};
 chk('report: clean flight is the only success',rep('B').verdict==='TARGET ALTITUDE REACHED, ALL GATES PASSED');
 chk('report: pad crash is FAILED',rep('A').verdict==='FAILED'&&rep('A').flight.outcome==='PAD_CRASH');
 chk('report: power failure is FAILED',rep('C').verdict==='FAILED'&&rep('C').flight.outcome==='POWER');
 chk('report: unflown design says NOT FLOWN',S.missionReport(mkb('B'),null,{}).verdict==='NOT FLOWN');
 chk('report: no research is stated, not invented',/No research sources/.test(rep('B').research.note)&&rep('B').research.references.length===0);
 chk('report: unusable research entries are dropped',S.missionReport(mkb('B'),null,{research:[{title:'x'},{url:'u'},{title:'T',url:'https://x.org'}]}).research.references.length===1);
 const h=S.reportHTML(Object.assign(rep('B'),{mission:Object.assign({},rep('B').mission,{name:'<img src=x onerror=alert(1)>'})}));
 chk('report: HTML escapes mission names',h.indexOf('<img src=x')<0);}
console.log(bad?bad+' failed':'engineering reference checks passed');process.exit(bad?1:0);
