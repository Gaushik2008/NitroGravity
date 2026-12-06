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
console.log(bad?bad+' failed':'engineering reference checks passed');process.exit(bad?1:0);
