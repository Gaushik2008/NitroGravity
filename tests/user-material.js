// Checks the user-defined material: validation, derived multipliers, and that the sim accepts it.
const S=require('../src/sim.js');let fail=0;
const ok=(c,m)=>{if(!c){fail++;console.log('FAIL',m);}else console.log('ok  ',m);};
const good={name:'Ti-6Al-4V',rho:'4.43',ys:'880',melt:'1604-1660 C',k:'6.7',comp:'Titanium 90, Aluminium 6, Vanadium 4',use:'Crew capsule shell',part:'Avionics Capsule',cost:''};
// reference: Al 2219 should map to ~1 on every multiplier
const al=S.userMaterial({name:'Al ref',rho:'2.84',ys:'250',melt:'643 C',k:'120',comp:'Al 93, Cu 6.3, Mn 0.7',use:'Tanks',part:'Core Stage'}).mat;
ok(al.m===1&&al.s===1&&al.h===1&&al.c===1&&al.t===1,'aluminium reference maps to x1.00 everywhere');
const r=S.userMaterial(good);ok(r.key==='user','valid titanium alloy is accepted');
ok(r.mat.s>1.4&&r.mat.s<1.8,'strength multiplier near built-in titanium (1.6): '+r.mat.s);
ok(r.mat.h>1.5&&r.mat.h<2.2,'heat multiplier is high for 1660 C: '+r.mat.h);
ok(r.mat.comp.length===3&&Math.abs(r.mat.comp.reduce((a,x)=>a+x[1],0)-100)<.5,'composition parsed into 3 parts summing to 100');
ok(S.PROPS.user.k===6.7&&S.PROPS.user.rho===4.43,'properties recorded for display');
const base=JSON.parse(JSON.stringify(S.EXAMPLES.B));
const fu=S.runHeadless(Object.assign({},base,{mat:'user'})),ft=S.runHeadless(Object.assign({},base,{mat:'titanium'}));
ok(fu&&typeof fu.outcome==='string','runHeadless accepts the user material: '+fu.outcome);
ok(Math.abs(fu.d.mass-ft.d.mass)/ft.d.mass<.08,'user Ti-6Al-4V mass is within 8% of built-in titanium ('+fu.d.mass.toFixed(0)+' vs '+ft.d.mass.toFixed(0)+' kg)');
const bad=(o,field)=>{const e=S.validateUserMaterial(Object.assign({},good,o));ok(e&&e.field===field,'rejects bad '+field+(e?' ('+e.msg.slice(0,40)+'...)':''));};
bad({name:' '},'name');bad({rho:'abc'},'rho');bad({rho:'99'},'rho');bad({ys:'5'},'ys');bad({melt:'hot'},'melt');bad({melt:'50 C'},'melt');
bad({k:'0'},'k');bad({comp:''},'comp');bad({use:''},'use');bad({part:'Warp Drive'},'part');bad({cost:'9'},'cost');
const x=S.userMaterial(Object.assign({},good,{name:'<img src=x onerror=alert(1)>"Zed"',use:'a"b<c>'}));
ok(!/[<>"']/.test(x.mat.n+x.mat.use),'markup characters are stripped from text: '+x.mat.n);
const odd=S.userMaterial(Object.assign({},good,{comp:'AlSi10Mg'}));ok(odd.mat.comp[0][0]==='AlSi10Mg'&&odd.mat.comp[0][1]===100,'unparseable composition falls back to one labelled bar');
const inc=S.userMaterial(Object.assign({},good,{comp:'Inconel 718'}));ok(inc.mat.comp[0][0]==='Inconel 718','"Inconel 718" is not misread as 718 percent');
process.exit(fail?1:0);
