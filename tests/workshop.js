const W=require('../src/workshop.js');let n=0,bad=0;
const ok=(c,m)=>{n++;if(c)console.log('ok  ',m);else{bad++;console.log('FAIL',m);}};
for(const k in W.TEMPLATES){const d=W.TEMPLATES[k].make();const A=W.analyze(d);
 console.log(k,'mass',Math.round(A.mass.wet),'prop',Math.round(A.mass.prop),'twr',A.twr.toFixed(2),'dv',Math.round(A.dv),'margin',A.margin.toFixed(2),'cost',(A.cost/1e6).toFixed(2),'days',A.days.toFixed(0));
 A.checks.forEach(c=>console.log('   ',c.k,c.t));
 if(k!=='blank'){const f=W.fly(d,A);console.log('   flight',f.outcome,(f.maxY/1000).toFixed(1)+'km','maxA',f.maxA.toFixed(1),'maxQ',(f.maxQ/1000).toFixed(1),f.events.map(e=>e.s).join(' | '));}}
