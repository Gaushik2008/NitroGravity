'use strict';
/* G0 is standard gravity, 9.80665 m/s^2 (the value that defines specific impulse in seconds). It is also Earth's surface gravity. */
const G0=9.80665, RE=6371000, TARGET_ALT=100000, DT=0.05;
const WORLDS={earth:{n:'Earth',g:9.80665,R:6371000,rho:1.225,H:8500,layered:true},moon:{n:'Moon',g:1.62,R:1737400,rho:0,H:1000},mars:{n:'Mars',g:3.71,R:3389500,rho:.02,H:11100}};

/* Earth atmosphere: US Standard Atmosphere 1976 layers to 86 km (input is geometric altitude, converted to geopotential internally), then an exponential tail with an assumed 5.6 km scale
   height. Returns density (kg/m3), temperature (K), pressure (Pa) and speed of sound (m/s). */
const ATM_LAYERS=[[0,288.15,-.0065,101325],[11000,216.65,0,22632.06],[20000,216.65,.001,5474.889],[32000,228.65,.0028,868.0187],[47000,270.65,0,110.9063],[51000,270.65,-.0028,66.93887],[71000,214.65,-.002,3.956420]];/* base geopotential height m, base T K, lapse K/m, base p Pa */
const ATM_R0=6356766;
const ATM_R=287.053,ATM_G=9.80665;
let ATM_TOP=null;
function atmosphere(y){
 y=Math.max(0,y);
 if(y>86000){ if(!ATM_TOP) ATM_TOP=atmosphere(86000); const k=Math.exp(-(y-86000)/5600); return {rho:ATM_TOP.rho*k,T:ATM_TOP.T,p:ATM_TOP.p*k,a:ATM_TOP.a}; }
 const h=ATM_R0*y/(ATM_R0+y);
 let L=ATM_LAYERS[0]; for(const l of ATM_LAYERS){ if(h>=l[0]) L=l; else break; }
 const dh=h-L[0],T=L[1]+L[2]*dh; let p;
 p=L[2]===0?L[3]*Math.exp(-ATM_G*dh/(ATM_R*L[1])):L[3]*Math.pow(T/L[1],-ATM_G/(ATM_R*L[2]));
 return {rho:p/(ATM_R*T),T,p,a:Math.sqrt(1.4*ATM_R*T)};
}
/* Wind shape: fraction of the day's reference wind speed at each altitude, strongest near the jet stream
   (about 11 km) and weak above 60 km. The reference speed itself is the Monte Carlo wind input; a calm
   nominal flight has none. Wind enters drag through the relative airspeed, which also grows the dynamic
   pressure the structure sees. */
const WIND_SHAPE=[[0,.3],[11000,1],[16000,.9],[30000,.35],[60000,.25],[100000,.1]];
function windShape(y){
 if(y<=0) return WIND_SHAPE[0][1];
 for(let i=1;i<WIND_SHAPE.length;i++){ const a=WIND_SHAPE[i-1],b=WIND_SHAPE[i]; if(y<=b[0]) return a[1]+(b[1]-a[1])*(y-a[0])/(b[0]-a[0]); }
 return WIND_SHAPE[WIND_SHAPE.length-1][1];
}

/* Mach-dependent drag. DRAG_CDA is the drag area at Mach 2; this multiplier (assumed, shaped like a typical
   launch-vehicle curve, not measured for this vehicle) adds the transonic rise to a peak near Mach 1.2 and
   the fall-off at supersonic speed. Used on Earth only. */
const MACH_DRAG=[[0,.85],[.6,.85],[.8,.92],[1,1.25],[1.2,1.35],[1.5,1.2],[2,1],[3,.85],[5,.75],[10,.7]];
function dragFactor(M){
 if(!(M>=0)) return 1;
 for(let i=1;i<MACH_DRAG.length;i++){ const a=MACH_DRAG[i-1],b=MACH_DRAG[i]; if(M<=b[0]) return a[1]+(b[1]-a[1])*(M-a[0])/(b[0]-a[0]); }
 return MACH_DRAG[MACH_DRAG.length-1][1];
}
/* Structural dynamic-pressure limit: 35 kPa for a structure rated at the 3 g competition baseline, scaling
   with the material's strength factor. Real launch vehicles see max-Q of roughly 20 to 40 kPa. */
const Q_LIMIT_PA=35000;

/* Engine back-pressure. Listed thrust and Isp are the vacuum values. In air the exhaust is throttled by
   ambient pressure, so thrust at pressure fraction pf (ambient pressure over 101325 Pa) is
   vacuum * (1 - (1 - SL) * pf) at the same mass flow, which is the same loss in effective Isp. The sea-level
   fractions below are assumed typical values (liquid core 0.90, solid boosters 0.93), not engine data.
   The T/W gate still uses the rated vacuum thrust, as it always has. */
const SL_FRAC={core:.9,booster:.93};
function pressureFraction(W,y,rhoScale,A){
 if(W.layered) return (A||atmosphere(y)).p/101325;
 if(!(W.rho>0)) return 0;
 return Math.min(1,W.rho*Math.exp(-y/W.H)*(rhoScale||1)/1.225);
}
function engineScale(kind,pf){ return 1-(1-SL_FRAC[kind])*Math.max(0,Math.min(1,pf)); }
/* Competition rules, taken verbatim from README.md and docs/BUILD_PROMPT.md section 2:
   TWR >= 1.2, cost <= $1,000,000, launch mass <= 5,000 kg, net power > 0, and a 3 g liftoff
   load that plain aluminium survives. This object is the one authoritative source; the mission
   budget a player sets can be higher, but the competition ceiling is always COMPETITION.budget. */
const COMPETITION={twr:1.2,mass:5000,budget:1000000,power:0,structG:3};
const LIM={twr:COMPETITION.twr,budget:COMPETITION.budget,mass:COMPETITION.mass};
const DEFAULT_BUDGET=COMPETITION.budget;
/* Explicit aerodynamic assumption: a constant drag area, in square metres. The vehicle's own
   shape is not modelled, so every launch uses Cd*A = 1.0 m^2 whatever is on the pad. */
const DRAG_CDA=1.0;
const MATS={
 'al-standard':{n:'Aluminium',m:1,c:1,t:1,s:1,h:1,note:'Baseline. No surprises.'},
 'al-lithium':{n:'Aluminium-lithium',m:.88,c:1.25,t:1.10,s:1.1,h:1,note:'Lighter, costs more.'},
 'steel':{n:'Stainless steel',m:1.35,c:.70,t:.85,s:1.3,h:1.8,note:'Cheap and tough, but heavy.'},
 'titanium':{n:'Titanium',m:1.05,c:2.10,t:1.50,s:1.6,h:1.7,note:'Strongest, slow and expensive.'},
 'cfrp':{n:'Carbon composite',m:.70,c:1.80,t:1.70,s:1.4,h:.8,note:'Lightest, slowest to build.'},
 'printed':{n:'3D-printed alloy',m:.95,c:1.10,t:.55,s:1.1,h:1.1,note:'Fastest build. Core stage stays aluminium.'},
 'reclaimed':{n:'Reclaimed parts',m:1,c:.45,t:.60,s:.9,h:.9,note:'Cheap and quick, weaker structure.'}
};
const PARTS=[
 {id:'capsule',name:'Avionics Capsule',cat:'core',dry:400,prop:0,cost:120000,thrust:0,power:-0.5,hours:120,struct:true,fixed:true,max:1,isp:0},
 {id:'core-stage',name:'Core Stage',cat:'core',dry:450,prop:1350,cost:250000,thrust:30000,power:0,hours:400,struct:true,fixed:true,max:1,isp:360},
 {id:'booster-side',name:'Side Booster (SRB)',cat:'propulsion',dry:120,prop:380,cost:90000,thrust:15000,power:0,hours:100,struct:true,max:2,isp:270,booster:true},
 {id:'booster-heavy',name:'Heavy Booster',cat:'propulsion',dry:200,prop:600,cost:150000,thrust:28000,power:0,hours:180,struct:true,max:2,isp:290,booster:true},
 {id:'solar-wing',name:'Solar Wing',cat:'power',dry:120,prop:0,cost:60000,thrust:0,power:3,hours:40,max:2},
 {id:'rtg',name:'RTG',cat:'power',dry:200,prop:0,cost:140000,thrust:0,power:1,hours:90,max:1},
 {id:'camera',name:'Camera',cat:'payload',dry:80,prop:0,cost:70000,thrust:0,power:-1,hours:30,max:1,payload:true},
 {id:'spectrometer',name:'Spectrometer',cat:'payload',dry:150,prop:0,cost:110000,thrust:0,power:-1.5,hours:60,max:1,payload:true},
 {id:'radar',name:'Radar',cat:'payload',dry:300,prop:0,cost:180000,thrust:0,power:-2.5,hours:90,max:1,payload:true}
];

const DEF_COMP={al:60,steel:0,ti:20,cf:20,cer:0};
const CONST={al:{n:'Aluminium',m:1,c:1,t:1,s:1,h:1,col:'#9fb3c8'},steel:{n:'Stainless steel',m:1.35,c:.70,t:.85,s:1.3,h:1.8,col:'#d5dce5'},ti:{n:'Titanium',m:1.05,c:2.10,t:1.50,s:1.6,h:1.7,col:'#7a8496'},cf:{n:'Carbon fibre',m:.70,c:1.80,t:1.70,s:1.4,h:.8,col:'#4a5262'},cer:{n:'Ceramic',m:1.10,c:2.40,t:1.80,s:.8,h:3.0,col:'#e0a06a'}};
function blend(comp){let tot=0;for(const k in CONST)tot+=Math.max(0,comp[k]||0);if(!tot){comp={al:100};tot=100;}
 const r={m:0,c:0,t:0,s:0,h:0};let n=0;for(const k in CONST){const w=Math.max(0,comp[k]||0)/tot;for(const p in r)r[p]+=w*CONST[k][p];if(w>=.05)n++;}
 r.c*=1+.06*Math.max(0,n-1);r.t*=1+.12*Math.max(0,n-1);
 const parts=Object.keys(CONST).filter(k=>(comp[k]||0)>0).map(k=>[CONST[k].n,Math.round(1000*Math.max(0,comp[k])/tot)/10]);
 return Object.assign(r,{n:'Custom blend',note:'Your own mix. Joining different metals adds cost and build time.',comp:parts,custom:true});}
function setCustom(comp){MATS.custom=blend(comp||DEF_COMP);}
const COMPS={'al-standard':[['Aluminium',97.9],['Magnesium',1.0],['Silicon',.6],['Copper, chromium',.5]],
 'al-lithium':[['Aluminium',94.1],['Copper',4.0],['Lithium',1.0],['Magnesium, silver, zirconium',.9]],
 'steel':[['Iron',71],['Chromium',18],['Nickel',9],['Manganese, silicon',2]],
 'titanium':[['Titanium',90],['Aluminium',6],['Vanadium',4]],
 'cfrp':[['Carbon fibre',60],['Epoxy resin',38],['Fillers',2]],
 'printed':[['Aluminium',89.6],['Silicon',10],['Magnesium',.4]],
 'reclaimed':[['Aluminium',92],['Silicon',3],['Magnesium',2],['Iron',2],['Other',1]]};
for(const k in COMPS)MATS[k].comp=COMPS[k];
setCustom(DEF_COMP);
const USES=[
 {use:'Primary structure and tanks',pick:['al-lithium','al-standard','steel'],why:'Large surfaces need low mass per dollar. Aluminium-lithium saves mass, steel saves money, plain aluminium is the safe baseline.'},
 {use:'Side boosters',pick:['steel','al-standard','reclaimed'],why:'Boosters are dropped after burnout, so cheap and tough beats light.'},
 {use:'Crew and avionics capsule',pick:['titanium','al-lithium'],why:'Small and critical. Strength and heat tolerance matter more than price.'},
 {use:'Engine section and nozzles',pick:['titanium','steel'],why:'Hot parts need high heat tolerance. Ceramic-rich custom blends also work.'},
 {use:'Solar wing frames and payload bay',pick:['cfrp','al-lithium'],why:'Stiff and very light, and they see little heat.'},
 {use:'Prototypes and test articles',pick:['printed','reclaimed'],why:'Fastest and cheapest to build, but not for maximum load.'}
];
const WORLD_TIP={earth:'Thick air heats the vehicle at max-Q, so heat tolerance matters. Avoid composites on hot sections.',moon:'No air means no aerodynamic heating. Favour the lightest materials and spend the savings on payload.',mars:'Thin air gives mild heating and low drag. Light, cheap structure works well.'};
/* Material verdicts judge the MATERIAL. A check that fails the same way for every material (pad rules, ascent)
   is a design problem, so it is shown as a note and not counted against any one material. The rest is a graded score. */
let _suit={k:null,v:null};
function suitAll(b){
 const sk=JSON.stringify([b.counts,b.crew,b.budget,b.world,b.comp,MATS.user?[MATS.user.m,MATS.user.c,MATS.user.t,MATS.user.s,MATS.user.h]:0]);
 if(_suit.k===sk) return _suit.v;
 const keys=Object.keys(MATS),raw={},budget=b.budget||DEFAULT_BUDGET;
 for(const k of keys){const bb=clone(b);bb.mat=k;raw[k]=runHeadless(bb);}
 const anyReach=keys.some(k=>raw[k].maxY>=TARGET_ALT),anyPad=keys.some(k=>raw[k].d.gates.twr.pass&&raw[k].d.gates.mass.pass),anyBudget=keys.some(k=>raw[k].d.cost<=raw[k].d.gates.budget.limit);
 const out={};
 for(const k of keys){
  const f=raw[k],d=f.d,m=MATS[k],R=[],sc={};
  const heatReq=.6+f.maxQ/40000,hr=m.h/heatReq,share=d.cost/budget,margin=d.limit/d.loadG;
  R.push(d.gates.struct.pass?{k:'ok',t:'Strength: holds '+d.limit.toFixed(1)+' g, the design needs '+d.loadG.toFixed(1)+' g.'}:{k:'bad',t:'Strength: only holds '+d.limit.toFixed(1)+' g but the design loads '+d.loadG.toFixed(1)+' g.'});
  R.push(hr>=1?{k:'ok',t:'Heat: tolerance x'+m.h.toFixed(2)+' covers the x'+heatReq.toFixed(2)+' needed here.'}:(hr>=.85?{k:'warn',t:'Heat: tolerance x'+m.h.toFixed(2)+' is close to the x'+heatReq.toFixed(2)+' needed. Watch hot sections.'}:{k:'bad',t:'Heat: tolerance x'+m.h.toFixed(2)+' is below the x'+heatReq.toFixed(2)+' needed.'}));
  R.push(share<=.6?{k:'ok',t:'Cost: uses '+Math.round(share*100)+'% of the budget.'}:share<=1?{k:'warn',t:'Cost: uses '+Math.round(share*100)+'% of the budget, little headroom.'}:(anyBudget?{k:'bad',t:'Cost: '+Math.round(share*100)+'% of the budget. Over budget, other materials fit.'}:{k:'info',t:'Cost: '+Math.round(share*100)+'% of the budget with every material. Raise the budget or trim the design.'}));
  const padOk=d.gates.twr.pass&&d.gates.mass.pass;
  R.push(padOk?{k:'ok',t:'Mass: '+Math.round(d.mass)+' kg, thrust-to-weight '+d.twr.toFixed(2)+'.'}:(anyPad?{k:'bad',t:'Mass: '+Math.round(d.mass)+' kg gives thrust-to-weight '+d.twr.toFixed(2)+'. Fails the pad rules, other materials pass.'}:{k:'info',t:'Mass: thrust-to-weight is '+d.twr.toFixed(2)+' with every material. Add thrust or cut mass in the design.'}));
  const reach=f.maxY>=TARGET_ALT;
  R.push(reach?{k:'ok',t:'Ascent: reaches '+(f.maxY/1000).toFixed(0)+' km.'}:(anyReach?{k:'bad',t:'Ascent: only '+(f.maxY/1000).toFixed(0)+' km; other materials reach the 100 km milestone.'}:{k:'info',t:'Ascent: '+(f.maxY/1000).toFixed(0)+' km. No material reaches the 100 km milestone with this design, so add propellant or thrust.'}));
  R.push(d.days<=30?{k:'ok',t:'Build time: '+d.days.toFixed(0)+' days.'}:d.days<=45?{k:'warn',t:'Build time: '+d.days.toFixed(0)+' days, slow.'}:{k:'bad',t:'Build time: '+d.days.toFixed(0)+' days, too slow.'});
  const cl=(v,a,c)=>Math.max(a,Math.min(c,v));
  sc.strength=cl(margin-1,0,1); sc.heat=cl((hr-.7)/.5,0,1); sc.cost=share>1?0:cl(1-(share-.35)/.65*.8,0,1);
  sc.mass=cl((1.5-m.m)/.8,0,1); sc.time=cl(1-(d.days-25)/28,0,1); sc.ascent=anyReach?cl(f.maxY/TARGET_ALT,0,1):1;
  const score=Math.round(100*(.25*sc.strength+.20*sc.heat+.20*sc.cost+.15*sc.mass+.10*sc.time+.10*sc.ascent));
  const bad=R.filter(x=>x.k==='bad').length,warn=R.filter(x=>x.k==='warn').length;
  out[k]={verdict:(bad||score<45)?'no':(warn||score<72)?'maybe':'yes',score:score,reasons:R,d:d,f:f};
 }
 /* keep the verdicts comparative: when every material fails, the closest one is a Maybe; when every one passes, the weakest is a Maybe */
 const vals=keys.map(k=>out[k]);
 if(vals.every(o=>o.verdict==='no')){
  const fit=o=>o.score+(o.d.gates.twr.pass&&o.d.gates.mass.pass?20:0)+(o.f.maxY>=TARGET_ALT?20:0);
  const cand=vals.filter(o=>o.reasons.filter(x=>x.k==='bad').length<=1).sort((a,b)=>fit(b)-fit(a))[0];
  if(cand){cand.verdict='maybe';cand.reasons.unshift({k:'info',t:'Closest of the materials here, but still short on one requirement.'});}
 }else if(vals.length>2&&vals.every(o=>o.verdict==='yes')){
  const w=vals.slice().sort((a,b)=>a.score-b.score)[0];w.verdict='maybe';w.reasons.unshift({k:'info',t:'Works, but is the weakest of the options here.'});
 }
 _suit={k:sk,v:out};return out;
}
function suitability(key,b){return suitAll(b)[key];}

/* ---------- mission planner (all launches start from Earth) ---------- */
const DESTS={leo:{n:'Low Earth orbit',dv:9.4,alt:'400 km',note:'Fastest and cheapest. Weather, imaging and crew vehicles.'},sso:{n:'Sun-synchronous orbit',dv:9.8,alt:'700 km',note:'Polar orbit that passes over each place at the same local time.'},gto:{n:'Geostationary transfer',dv:11.8,alt:'35,786 km',note:'Fixed over one spot. Weather and communications.'},moon:{n:'Moon transfer',dv:12.6,alt:'384,400 km',note:'Trans-lunar injection. Needs a high-energy upper stage.'},mars:{n:'Mars transfer',dv:13.2,alt:'55-400 million km',note:'Earth escape plus cruise. Highest energy.'}};
const PURPS={weather:{n:'Weather prediction',pl:1400,kw:3.2,inst:'Multispectral imager, infrared sounder, radiometer',dest:'gto',mat:'al-lithium',tip:'Needs steady power and a stable platform. Geostationary gives a constant view.'},comms:{n:'Communications',pl:3500,kw:8,inst:'Transponders, large solar arrays, antennas',dest:'gto',mat:'al-lithium',tip:'Large solar arrays and long life. Mass is high.'},earth:{n:'Earth observation',pl:900,kw:2,inst:'High-resolution camera, radar, spectrometer',dest:'sso',mat:'cfrp',tip:'Stiff, light structure keeps the camera steady.'},science:{n:'Space science',pl:600,kw:1.5,inst:'Telescope, spectrometer, particle detector',dest:'leo',mat:'cfrp',tip:'Cleanest and lightest build. Pointing accuracy matters most.'},crew:{n:'Crew transport',pl:4000,kw:6,inst:'Capsule, life support, abort system',dest:'leo',mat:'titanium',tip:'Strength, heat tolerance and safety come before cost.'},nav:{n:'Navigation',pl:1000,kw:2.5,inst:'Atomic clocks, signal transmitters',dest:'leo',mat:'al-lithium',tip:'Precise clocks need thermal stability.'},tech:{n:'Technology demo',pl:300,kw:.8,inst:'Test payload, basic telemetry',dest:'leo',mat:'printed',tip:'Cheap and quick. Accept lower margins.'}};
const FUELS={kerolox:{n:'Kerosene + liquid oxygen',isp:311,rho:1.03,cost:.8,form:'RP-1 (C12H26 average) with O2, ratio about 2.6 to 1',burn:'C12H26 + 18.5 O2 gives 12 CO2 + 13 H2O',temp:'LOX boils at -183 C. RP-1 stays liquid at room temperature.',note:'Dense, storable, balanced. Best all-round first stage.'},lh2:{n:'Liquid hydrogen + liquid oxygen',isp:450,rho:.36,cost:3.2,form:'H2 with O2, ratio about 5.5 to 1',burn:'2 H2 + O2 gives 2 H2O',temp:'LH2 boils at -253 C. Needs heavy insulated tanks.',note:'Best efficiency. Low density means big tanks. Good for upper stages.'},solid:{n:'Solid composite (APCP)',isp:265,rho:1.75,cost:.5,form:'Ammonium perchlorate 69%, aluminium powder 18%, HTPB binder 12%, additives 1%',burn:'Aluminium and ammonium perchlorate burn to Al2O3, N2, HCl and H2O',temp:'Stable at room temperature. Cannot be shut down.',note:'Simple, cheap and strong kick. Best for strap-on boosters.'},hybrid:{n:'Hybrid (HTPB + N2O)',isp:280,rho:1.1,cost:.7,form:'HTPB solid fuel with nitrous oxide oxidiser',burn:'HTPB burns in N2O to give CO2, H2O and N2',temp:'N2O stored as liquid under pressure at 20 C.',note:'Safer and throttleable. Moderate performance.'}};
const PROPS={'al-standard':{rho:2.84,ys:250,melt:'543-643 C',k:120,alloy:'Al 2219: Al 93.0, Cu 6.3, Mn 0.3, Zr 0.2, V 0.1',why:'Weldable and well understood. Keeps strength at cryogenic temperatures.'},'al-lithium':{rho:2.71,ys:560,melt:'540-650 C',k:100,alloy:'Al-Li 2195: Al 94.1, Cu 4.0, Li 1.0, Mg 0.4, Ag 0.4',why:'Lithium lowers density and raises stiffness, saving tank mass.'},steel:{rho:7.9,ys:500,melt:'1400-1450 C',k:16,alloy:'Stainless 304L: Fe 71, Cr 18, Ni 9, Mn 2',why:'Strong at both cryogenic and very hot temperatures. Cheap but dense.'},titanium:{rho:4.43,ys:880,melt:'1604-1660 C',k:6.7,alloy:'Ti-6Al-4V: Ti 90, Al 6, V 4',why:'Highest strength to weight among metals. Low conductivity protects hot sections.'},cfrp:{rho:1.6,ys:1500,melt:'Resin softens at about 180 C',k:6,alloy:'Carbon fibre 60, epoxy resin 38, fillers 2',why:'Very stiff and light. Cannot take direct engine heat.'},printed:{rho:2.67,ys:230,melt:'570-590 C',k:130,alloy:'AlSi10Mg: Al 89.6, Si 10, Mg 0.4',why:'Complex parts printed in one piece, cutting assembly time.'},reclaimed:{rho:2.7,ys:200,melt:'580-650 C',k:150,alloy:'Mixed 6xxx aluminium scrap: Al 92, Si 3, Mg 2, Fe 2, other 1',why:'Cheapest, lowest quality control. Fine for test articles.'}};
/* ---------- user-defined material (entered in Mission setup) ----------
   Density, yield strength and melting point are mapped onto the same multipliers the built-in materials use
   (mass, load limit, heat tolerance), relative to Al 2219 (2.84 g/cm3, 250 MPa, 643 C). Cost is entered, build time follows it.
   Conductivity, composition, use and attachment are recorded and shown, not scored. */
function cleanText(s,max){return String(s==null?'':s).replace(/[<>"'`&\\]/g,'').replace(/\s+/g,' ').trim().slice(0,max);}
function readNum(v){const x=parseFloat(String(v==null?'':v).replace(/,/g,'').trim());return isFinite(x)?x:NaN;}
function parseMeltC(t){const s=String(t||'');const n=(s.match(/\d+(?:\.\d+)?/g)||[]).map(Number);if(!n.length)return null;
 const K=/\bK\b/.test(s)&&!/\bC\b/i.test(s),F=/\bF\b/.test(s)&&!K;return n.map(x=>K?x-273.15:F?(x-32)*5/9:x);}
function parseComp(t){const toks=String(t||'').split(/[,;\n]+/).map(x=>x.trim()).filter(Boolean),out=[];
 for(const k of toks){let m=k.match(/^(.*?)[\s:=]*(\d+(?:\.\d+)?)\s*%?$/),nm,v;
  if(m&&m[1]){nm=m[1];v=+m[2];}else{m=k.match(/^(\d+(?:\.\d+)?)\s*%?\s*(.+)$/);if(!m)return null;v=+m[1];nm=m[2];}
  nm=cleanText(nm,24);if(!nm||!(v>0)||v>100)return null;out.push([nm,v]);}
 if(!out.length)return null;const tot=out.reduce((a,x)=>a+x[1],0);if(tot<90||tot>110)return null;
 return out.map(x=>[x[0],Math.round(1000*x[1]/tot)/10]);}
const UM_PARTS=PARTS.map(p=>p.name).concat(['Whole structure']);
function validateUserMaterial(s){s=s||{};
 if(cleanText(s.name,40).length<2)return {field:'name',msg:'Enter a material name, at least 2 characters.'};
 const rho=readNum(s.rho);if(!(rho>=.1&&rho<=25))return {field:'rho',msg:'Density must be a number from 0.1 to 25 g/cm³. Aluminium is about 2.7.'};
 const ys=readNum(s.ys);if(!(ys>=10&&ys<=5000))return {field:'ys',msg:'Yield strength must be a number from 10 to 5000 MPa. Aluminium is about 250.'};
 const mt=parseMeltC(s.melt),T=mt?Math.max.apply(null,mt):NaN;if(!(T>=100&&T<=4500))return {field:'melt',msg:'Enter a melting range between 100 and 4500 °C, for example 540-650 C or 1660 C.'};
 const k=readNum(s.k);if(!(k>=.05&&k<=500))return {field:'k',msg:'Thermal conductivity must be a number from 0.05 to 500 W/m·K. Aluminium is about 120.'};
 if(cleanText(s.comp,160).length<2)return {field:'comp',msg:'Describe the composition, for example Al 93, Cu 6.3, Mn 0.3.'};
 if(cleanText(s.use,80).length<2)return {field:'use',msg:'Say where it is used, for example Primary structure and tanks.'};
 if(UM_PARTS.indexOf(s.part)<0)return {field:'part',msg:'Pick the rocket attachment it is used on.'};
 if(String(s.cost==null?'':s.cost).trim()!==''){const c=readNum(s.cost);if(!(c>=.3&&c<=4))return {field:'cost',msg:'Relative cost must be from 0.3 to 4 times aluminium, or leave it blank for 1.'};}
 return null;}
function userMaterial(s){const err=validateUserMaterial(s);if(err)return {error:err};
 const cl=(v,a,b)=>Math.max(a,Math.min(b,v)),r2=v=>Math.round(v*100)/100;
 const rho=readNum(s.rho),ys=readNum(s.ys),k=readNum(s.k),T=Math.max.apply(null,parseMeltC(s.melt));
 const cost=String(s.cost==null?'':s.cost).trim()===''?1:readNum(s.cost);
 const name=cleanText(s.name,40),use=cleanText(s.use,80),part=s.part,compText=cleanText(s.comp,160),meltText=cleanText(s.melt,40);
 const c=r2(cl(cost,.3,4));
 const m={n:name,m:r2(cl(Math.pow(rho/2.84,.3)*Math.pow(250/ys,.12),.5,1.8)),c:c,t:r2(cl(.55+.45*c,.5,2)),s:r2(cl(Math.pow(ys/250,.35),.5,2)),h:r2(cl(Math.pow(T/640,.65),.4,3.2)),
  note:'Your material. Used for '+use+' on '+part+'.',comp:parseComp(compText)||[[compText.slice(0,40),100]],user:true,use:use,part:part};
 MATS.user=m;PROPS.user={rho:rho,ys:ys,melt:meltText,k:k,alloy:compText,why:'Entered by you for '+use+' on '+part+'. Mass, load limit and heat tolerance are derived from density, yield strength and melting point.'};
 return {key:'user',mat:m};}
function numOr(v,d){v=parseFloat(String(v).replace(/[^0-9.]/g,''));return isFinite(v)&&v>0?v:d;}
function recommend(m){
 const D=DESTS[m.dest]||DESTS.leo,P=PURPS[m.purp]||null;
 const payload=numOr(m.payload,P?P.pl:500),budget=numOr(m.budget,DEFAULT_BUDGET);
 const g0=G0,loss=1500;
 // choose fuel by energy needed
 const hi=D.dv>=11.5;const up=hi?'lh2':'kerolox',lo=D.dv>=9.6||m.purp==='crew'?'kerolox':'kerolox';
 const boost='solid';
 const stages=[{name:'Strap-on boosters',fuel:boost},{name:'Core stage',fuel:lo},{name:'Upper stage',fuel:up}];
 const dvT=(D.dv*1000+loss);
 const split=[.30,.38,.32].map(x=>x*dvT);
 const eps=[.09,.08,.10];
 let mAbove=payload*1.12,tot=0,prop=0,stuct=0;const rows=[];
 for(let i=2;i>=0;i--){const isp=FUELS[stages[i].fuel].isp;const r=Math.exp(split[i]/(isp*g0));const den=1-(1-1/r)/(1-eps[i]);
  if(den<=.02){return {error:'Not reachable with chemical stages at this payload. Reduce payload or pick a nearer destination.'};}
  const mi=mAbove/den;const p=mi*(1-1/r);const st=p*eps[i]/(1-eps[i]);rows[i]={stage:stages[i].name,fuel:FUELS[stages[i].fuel].n,prop:Math.round(p),dry:Math.round(st),dv:Math.round(split[i])};prop+=p;stuct+=st;mAbove=mi;}
 const liftoff=mAbove;
 const thrust=liftoff*g0*1.35/1000;
 const mat=P?P.mat:'al-standard';
 const M=MATS[mat];
 const hw=stuct*(1800*M.c)+payload*45000*.15;
 const fuelCost=rows.reduce((a,r,i)=>a+r.prop*FUELS[stages[i].fuel].cost,0);
 const engines=thrust*1000*6;
 const cost=hw+fuelCost+engines;
 const days=Math.round(35+liftoff/1000*.9*M.t+(stuct/1000)*1.5);
 const power=P?P.kw:1;
 const tank=Math.round(rows[1].prop/FUELS.kerolox.rho/1000*10)/10;
 return {dest:D,purp:P,payload:payload,budget:budget,rows:rows,liftoff:Math.round(liftoff),prop:Math.round(prop),dry:Math.round(stuct),thrustKN:Math.round(thrust),cost:cost,days:days,power:power,mat:mat,fuels:[...new Set(stages.map(s=>s.fuel))],dv:dvT,fits:cost<=budget,fillPct:Math.round(cost/budget*100),mpl:Math.round(payload/liftoff*1000)/10,tankM3:tank};
}
const PBY={}; PARTS.forEach(p=>PBY[p.id]=p);
function matFor(b,p){ if(!p.struct) return MATS['al-standard']; if(p.id==='core-stage'&&b.mat==='printed') return MATS['al-standard']; return MATS[b.mat]; }
/* Part counts can come from the UI, an imported file, the AI agent or a saved game, so they are never trusted.
   A count is a whole number from 0 up to the part's own maximum. NaN, Infinity, negatives, text and fractions all collapse to a legal value,
   and the two booster types together never exceed 2 (the same rule canAdd enforces). */
function cleanCount(v,max){ const n=Math.floor(Number(v)); if(n!==n) return 0; return n>0?Math.min(n,max):0; }   // NaN -> 0, negatives -> 0, +Infinity and huge values -> the part's maximum
function count(b,id){ const p=PBY[id]; if(p.fixed) return 1; const c=(b&&b.counts)||{};
  if(p.booster){ const side=cleanCount(c['booster-side'],2); return id==='booster-side'?side:cleanCount(c['booster-heavy'],Math.max(0,2-side)); }
  return cleanCount(c[id],p.max===undefined?1:p.max); }
function evalBuild(b){
 let mass=0,cost=0,thrust=0,power=0,hours=0,payload=0,types=0;
 for(const p of PARTS){
  const n=count(b,p.id); if(!n) continue; types++;
  const mm=matFor(b,p);
  mass+=n*(p.dry*mm.m+p.prop); cost+=n*p.cost*mm.c; thrust+=n*p.thrust; power+=n*p.power;
  let h=0; for(let i=0;i<n;i++) h+=p.hours*mm.t*Math.max(.6,1-.08*i); hours+=h;
  if(p.payload) payload+=n*p.dry;
 }
 cost+=(b.crew-4)*30000;
 const W=WORLDS[b.world||'earth'];const twr=thrust/(mass*W.g);const loadG=thrust/(mass*G0);
 const days=hours*(1+.04*(types-1))/(b.crew*8);
 /* Liftoff load factor, quoted in standard g (9.80665 m/s^2) the way structural limits are, so it is
    comparable across worlds even though TWR uses the local gravity of the launch body. */
 const limit=COMPETITION.structG*MATS[b.mat].s;
 const E=1e-9; const budget=b.budget||DEFAULT_BUDGET;
 const gates={
  twr:{id:'TWR',pass:twr>=LIM.twr-E,value:twr,limit:LIM.twr},
  budget:{id:'BUDGET',pass:cost<=budget+E,value:cost,limit:budget},
  mass:{id:'MASS',pass:mass<=LIM.mass+E,value:mass,limit:LIM.mass},
  power:{id:'POWER',pass:power>E,value:power,limit:0},
  struct:{id:'STRUCT',pass:loadG<=limit+E,value:loadG,limit}
 };
 const allPass=Object.values(gates).every(g=>g.pass);
 return {mass,cost,thrust,power,twr,loadG,world:b.world||'earth',hours,days,payload,limit,gates,allPass};
}

/* ---------- engineering primitives (SI units) ----------
   Each returns null for inputs that are not physically meaningful, so callers can show an error instead of a number. */
const fin=x=>typeof x==='number'&&isFinite(x);
function twrOf(thrustN,massKg,g){ if(!(fin(thrustN)&&thrustN>=0&&fin(massKg)&&massKg>0&&fin(g)&&g>0)) return null; return thrustN/(massKg*g); }
function deltaVIdeal(isp,m0,m1){ if(!(fin(isp)&&isp>0&&fin(m0)&&fin(m1)&&m1>0&&m0>=m1)) return null; return isp*G0*Math.log(m0/m1); }
function massFlow(thrustN,isp){ if(!(fin(thrustN)&&thrustN>=0&&fin(isp)&&isp>0)) return null; return thrustN/(isp*G0); }
function gravityAt(W,altM){ if(!(W&&fin(W.g)&&fin(W.R)&&W.R>0&&fin(altM)&&altM>=0)) return null; return W.g*Math.pow(W.R/(W.R+altM),2); }
function netPower(genKW,drawKW){ if(!(fin(genKW)&&fin(drawKW)&&genKW>=0&&drawKW>=0)) return null; return genKW-drawKW; }
/* Documented limits of the flight model, shown next to the validation report. */
const MODEL_ASSUMPTIONS=[
 'Ascent is vertical by default (1-D). Choosing a pitch program makes it 2-D (altitude and downrange in one vertical plane, flat-plane thrust tilt from a table indexed by altitude, centrifugal relief of gravity). Neither mode models orbital insertion yet, so reaching 100 km is not an orbit.',
 'Pitch programs are simple altitude tables, not guided or optimised trajectories. A pitched flight spends delta-v on horizontal speed, so it can end with a lower apogee than the same vehicle flown straight up.',
 'Thrust is constant per engine (no sea-level to vacuum Isp change). Isp is a fixed number per part.',
 'Drag uses a Cd*A of 1.0 m^2 at Mach 2 times an assumed Mach-dependent multiplier on Earth (transonic peak near Mach 1.2), the US Standard Atmosphere 1976 on Earth (an exponential tail above 86 km) and a simple exponential atmosphere on Mars. Orbit elements come from the state at engine cutoff on a spherical, non-rotating world with no drag after cutoff; the ORBIT outcome itself still means reaching 100 km. Listed thrust and Isp are vacuum values; ambient pressure throttles them (sea-level fraction 0.90 core, 0.93 boosters). Wind is zero in a nominal flight and enters only the dispersion analysis, through relative airspeed. Vehicle shape is not modelled.',
 'Gravity falls off as 1/r^2 with altitude. Earth rotation and oblateness are ignored.',
 'Fixed time step of 0.05 s with semi-implicit (symplectic) Euler integration: first-order accurate, so results carry a small discretisation error.',
 'On stage separation the core engine section keeps 45% of its dry mass. That fraction is a modelling choice, not a measurement.',
 'Costs and masses are the challenge game\'s own catalogue values, not market prices.'];
/* Live validation: each case is compared with an independently derived reference number. */
function validationReport(){
 const rows=[];const add=(name,exp,act,tol,unit,note)=>{const ok=fin(act)&&Math.abs(act-exp)<=tol;rows.push({name,expected:exp,actual:act,tol,unit,pass:!!ok,note:note||''});};
 const addBool=(name,expText,actText,ok,note)=>rows.push({name,expected:expText,actual:actText,tol:'exact',unit:'',pass:!!ok,note:note||''});
 add('Thrust-to-weight, 30 kN on 2000 kg at 9.80665 m/s^2',1.5296,twrOf(30000,2000,G0),.0001,'','30000 / (2000 x 9.80665)');
 add('Ideal delta-v, Isp 300 s, mass ratio 2',2039.2,deltaVIdeal(300,2000,1000),.1,'m/s','300 x 9.80665 x ln 2');
 add('Propellant mass flow, 30 kN at Isp 360 s',8.4975,massFlow(30000,360),.0005,'kg/s','30000 / (360 x 9.80665)');
 add('Gravity at 100 km altitude (Earth)',9.5059,gravityAt(WORLDS.earth,100000),.0005,'m/s^2','9.80665 x (6371/6471)^2');
 add('Net power, 3.0 kW generated, 1.5 kW drawn',1.5,netPower(3,1.5),1e-9,'kW','');
 const bad=[twrOf(1000,0,9.8),twrOf(-1,10,9.8),deltaVIdeal(300,500,1000),deltaVIdeal(300,1000,0),massFlow(1000,0),gravityAt(WORLDS.earth,-5),twrOf(NaN,10,9.8)];
 addBool('Invalid inputs are rejected, not turned into numbers','7 of 7 rejected',bad.filter(x=>x===null).length+' of 7 rejected',bad.every(x=>x===null),'zero mass, negative thrust, m0 < m1, m1 = 0, zero Isp, negative altitude, NaN');
 // Catalogue sums versus evalBuild, for the built-in example B.
 const B=Object.assign({world:'earth',budget:DEFAULT_BUDGET},EXAMPLES.B);const d=evalBuild(B);
 let m=0,c=0,pw=0,th=0;for(const p of PARTS){const n=count(B,p.id);if(!n)continue;const mm=matFor(B,p);m+=n*(p.dry*mm.m+p.prop);c+=n*p.cost*mm.c;pw+=n*p.power;th+=n*p.thrust;}
 add('Build mass equals the sum of part masses (example B)',m,d.mass,1e-6,'kg','independent re-sum of the catalogue');
 add('Build cost equals the sum of part costs (example B)',c,d.cost,1e-6,'$','independent re-sum of the catalogue');
 add('Net power equals generation minus draw (example B)',pw,d.power,1e-9,'kW','independent re-sum of the catalogue');
 add('Build thrust-to-weight uses total thrust over weight (example B)',th/(m*G0),d.twr,1e-9,'','');
 // Flight in zero gravity and no air: the simulation must reproduce the ideal rocket equation.
 const f=newFlight({counts:{},mat:'al-standard',crew:4,world:'earth',budget:DEFAULT_BUDGET});
 f.W={n:'Test vacuum',g:0,R:1e12,rho:0,H:1000};f.phase='burn';
 const m0=fmass(f),prop0=f.core.prop,isp=f.core.isp;let minProp=Infinity,n=0,thrustAfter=0;
 while(!f.meco&&n++<200000){stepFlight(f);minProp=Math.min(minProp,f.core.prop);}
 const m1=fmass(f);
 add('Zero-g flight: simulated delta-v matches the rocket equation',deltaVIdeal(isp,m0,m1),f.v,deltaVIdeal(isp,m0,m1)*.005,'m/s','0.5% tolerance for the 0.05 s step');
 add('Mass conservation: launch mass minus burned propellant equals final mass',m0-prop0,m1,1e-6,'kg','');
 for(let i=0;i<40;i++){stepFlight(f);thrustAfter+=f.thrusting?1:0;}
 addBool('Fuel depletion: propellant never negative and thrust stops at zero','prop >= 0, no thrust after cutoff','min prop '+minProp.toFixed(3)+' kg, thrusting steps after cutoff '+thrustAfter,minProp>=0&&thrustAfter===0,'');
 // 2-D flight: same vacuum, zero-gravity set-up with the thrust held 60 degrees from vertical.
 {const f2=newFlight({counts:{},mat:'al-standard',crew:4,world:'earth',budget:DEFAULT_BUDGET,pitch:'gentle'});
  f2.W={n:'Test vacuum',g:0,R:1e12,rho:0,H:1000};f2.pitchTable=[[0,60],[1e12,60]];f2.phase='burn';
  const mm0=fmass(f2),ii=f2.core.isp;let c2=0;while(!f2.meco&&c2++<200000)stepFlight(f2);
  const dv2=deltaVIdeal(ii,mm0,fmass(f2)),sp2=Math.hypot(f2.vx,f2.v);
  add('Zero-g flight at a fixed 60 degree pitch: flight-path angle is 30 degrees above horizontal',30,f2.gamma,.05,'deg','90 - 60');
  add('Same flight: speed matches the rocket equation',dv2,sp2,dv2*.005,'m/s','speed, not just vertical speed');
  add('Same flight: horizontal share of the speed is sin 60 degrees',Math.sin(Math.PI/3),f2.vx/sp2,.001,'','');}
 // The 2-D code with the thrust held vertical must reproduce the original 1-D flight.
 {const bb=Object.assign({world:'earth',budget:DEFAULT_BUDGET},EXAMPLES.B);const f1=newFlight(bb);let c3=0;while(f1.phase==='burn'&&c3++<80000)stepFlight(f1);
  const bz=Object.assign({},bb,{pitch:'gentle'});const fz=newFlight(bz);fz.pitchTable=[[0,0],[1e12,0]];c3=0;while(fz.phase==='burn'&&c3++<80000)stepFlight(fz);
  add('2-D flight with zero pitch reproduces the 1-D apogee (example B)',f1.maxY,fz.maxY,1e-6,'m','same equations when vx = 0');
  addBool('2-D flight with zero pitch has no downrange','0 m',fz.x.toFixed(6)+' m',fz.x===0&&fz.vx===0,'');}
 // Reproducibility and stability of the real flight.
 const r1=runHeadless(Object.assign({world:'earth',budget:DEFAULT_BUDGET},EXAMPLES.B)),r2=runHeadless(Object.assign({world:'earth',budget:DEFAULT_BUDGET},EXAMPLES.B));
 addBool('Same build flown twice gives identical results',r1.maxY.toFixed(6)+' m',r2.maxY.toFixed(6)+' m',r1.maxY===r2.maxY&&r1.t===r2.t,'deterministic: no random numbers in the flight model');
 addBool('Real flight stays finite and non-negative (example B)','finite altitude, speed, propellant',[r1.y,r1.v,r1.core.prop].map(x=>x.toFixed(1)).join(' / '),[r1.y,r1.v,r1.core.prop,r1.maxY].every(fin)&&r1.core.prop>=0,'');
 return rows;
}

/* ---------- mission report ----------
   Built only from the build, the finished flight and the supplied context. Nothing is filled in by default:
   a flight that did not finish has outcome null, and a failed one is reported as failed. Research references
   are included only if the caller passes real ones. */
const OUTCOME_TEXT={ORBIT:'Reached the 100 km altitude milestone in the simplified ascent model. This is not orbital insertion.',
 POWER:'Reached 100 km but the power budget was negative, so the mission failed.',PAD_CRASH:'Thrust-to-weight was too low to lift off. Vehicle lost on the pad.',
 BREAKUP:'Structure failed under flight load. Vehicle lost.',SUBORBITAL:'Propellant ran out before 100 km. Suborbital flight.'};
function missionReport(b,f,ctx){
 ctx=ctx||{};const vr=vehicleReport(b),gr=gateReport(b),done=!!(f&&f.outcome);
 const gates=gr.rows.map(r=>({id:r.id,name:r.name,unit:r.unit,value:r.value,limit:r.limit,margin:r.margin,pass:r.pass,explain:r.explain,fix:r.fix||''}));
 const flown=done?{outcome:f.outcome,outcomeText:OUTCOME_TEXT[f.outcome]||'',reachedTarget:f.maxY>=TARGET_ALT,apogeeKm:f.maxY/1000,maxQkPa:f.maxQ/1000,orbit:f.orbit||null,timeline:missionTimeline(f),deltaVBudget:deltaVBudget(f),stages:stageBudget(b).stages.map(r=>({name:r.name,burnS:r.burn,deltaVms:r.dv,massInKg:r.m0,massOutKg:r.m1,vacThrustN:r.thrust,twrAtIgnition:r.twr0})),maxQAltKm:f.maxQAlt/1000,maxQMach:f.maxQMach,maxMach:f.maxMach,qLimitKPa:f.qLim/1000,
   flightTimeS:f.t,ascent:{program:PITCH_PROGRAMS[f.pitchKey||'vertical'].name,twoD:!!f.twoD,downrangeKm:(f.x||0)/1000,horizontalSpeedMs:f.vx||0,verticalSpeedMs:f.v||0,flightPathDeg:f.twoD?f.gamma:90},events:(f.events||[]).map(e=>({t:e.t,text:e.s}))}:null;
 const smp=Array.isArray(ctx.samples)?ctx.samples:[];const step=Math.max(1,Math.ceil(smp.length/60));
 const verdict=!done?'NOT FLOWN':(f.outcome==='ORBIT'&&gr.allPass)?'ASCENT MILESTONE REACHED, ALL GATES PASSED':'FAILED';
 const refs=Array.isArray(ctx.research)?ctx.research.filter(r=>r&&r.url&&r.title):[];
 return {schema:'nitrogravity-mission-report/1',generatedAt:ctx.generatedAt||null,
  mission:{name:ctx.name||'Untitled',purpose:ctx.purpose||'',destination:gr.world,material:MATS[b.mat]?MATS[b.mat].n:b.mat,crew:b.crew,
   parts:PARTS.filter(p=>count(b,p.id)>0&&!p.fixed).map(p=>({part:p.name,count:count(b,p.id)}))},
  vehicle:{dryMassKg:vr.dryMass,propellantKg:vr.propMass,payloadKg:vr.payloadMass,launchMassKg:vr.wetMass,massMarginKg:vr.massMargin,
   thrustN:vr.thrust,twr:vr.twr,idealDeltaVms:vr.idealDv,netPowerKW:vr.power,costUSD:vr.cost},
  gates:gates,allGatesPass:gr.allPass,flight:flown,verdict:verdict,
  telemetry:smp.filter((_,i)=>i%step===0).map(p=>({tS:p.t,altKm:p.alt,speedMs:p.v,downrangeKm:p.x||0})),
  research:{references:refs.map(r=>({title:r.title,url:r.url,organization:r.org||'',retrieved:r.retrieved||''})),
   note:refs.length?'References were supplied by the research tool. Listing a source does not mean its content was verified.':'No research sources are attached to this report.'},
  assumptions:MODEL_ASSUMPTIONS,
  limitations:['Educational model, not flight-certified.','Apogee is vertical-only; there is no orbital insertion.','Challenge limits (TWR, mass, budget, power) are this project\'s rules, not universal aerospace requirements.']};
}
function reportHTML(r){
 const e=x=>String(x==null?'':x).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const n=(v,d)=>typeof v==='number'&&isFinite(v)?v.toFixed(d==null?2:d):'n/a';
 const li=a=>'<ul>'+a.map(x=>'<li>'+e(x)+'</li>').join('')+'</ul>';
 const rows=r.gates.map(g=>'<tr><td>'+e(g.name)+'</td><td>'+n(g.value)+' '+e(g.unit)+'</td><td>'+n(g.limit)+'</td><td>'+n(g.margin)+'</td><td class="'+(g.pass?'p':'f')+'">'+(g.pass?'PASS':'FAIL')+'</td><td>'+e(g.explain)+(g.fix?' <i>Fix: '+e(g.fix)+'</i>':'')+'</td></tr>').join('');
 const v=r.vehicle,fl=r.flight;
 return '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Mission report: '+e(r.mission.name)+'</title><style>body{font:14px/1.5 system-ui,sans-serif;max-width:860px;margin:24px auto;padding:0 16px;color:#111}h1{margin:0}h2{font-size:15px;border-bottom:1px solid #bbb;margin:22px 0 8px}table{border-collapse:collapse;width:100%;font-size:12px}td,th{border:1px solid #ccc;padding:5px 7px;text-align:left;vertical-align:top}.p{color:#0a7a3d;font-weight:700}.f{color:#b3261e;font-weight:700}.v{font-weight:700;padding:8px 10px;border:2px solid #111;display:inline-block}small{color:#555}@media print{button{display:none}}</style></head><body>'
 +'<button onclick="window.print()">Print or save as PDF</button><h1>Mission report: '+e(r.mission.name)+'</h1><small>Generated '+e(r.generatedAt||'')+' by NitroGravity (schema '+e(r.schema)+')</small>'
 +'<h2>Verdict</h2><div class="v">'+e(r.verdict)+'</div>'+(fl?'<p>'+e(fl.outcomeText)+'</p>':'<p>This design has not been flown.</p>')
 +'<h2>Mission</h2><p>'+e(r.mission.purpose)+' Destination: '+e(r.mission.destination)+'. Structure: '+e(r.mission.material)+'. Crew: '+e(r.mission.crew)+'.</p>'+li(r.mission.parts.map(p=>p.count+' x '+p.part))
 +'<h2>Vehicle</h2><table><tr><th>Dry mass</th><th>Propellant</th><th>Payload</th><th>Launch mass</th><th>Mass margin</th><th>Thrust</th><th>T/W</th><th>Ideal delta-v</th><th>Net power</th><th>Cost</th></tr><tr><td>'+n(v.dryMassKg,0)+' kg</td><td>'+n(v.propellantKg,0)+' kg</td><td>'+n(v.payloadKg,0)+' kg</td><td>'+n(v.launchMassKg,0)+' kg</td><td>'+n(v.massMarginKg,0)+' kg</td><td>'+n(v.thrustN/1000,0)+' kN</td><td>'+n(v.twr)+'</td><td>'+n(v.idealDeltaVms,0)+' m/s</td><td>'+n(v.netPowerKW,1)+' kW</td><td>$'+Math.round(v.costUSD).toLocaleString('en-US')+'</td></tr></table>'
 +'<h2>Constraint validation</h2><table><tr><th>Gate</th><th>Value</th><th>Limit</th><th>Margin</th><th>Result</th><th>Why</th></tr>'+rows+'</table>'
 +(fl?'<h2>Flight</h2><p>Apogee '+n(fl.apogeeKm,1)+' km, max dynamic pressure '+n(fl.maxQkPa,1)+' kPa, flight time '+n(fl.flightTimeS,0)+' s.</p>'+(fl.ascent&&fl.ascent.twoD?'<p>Ascent profile: '+e(fl.ascent.program)+'. Downrange '+n(fl.ascent.downrangeKm,1)+' km, horizontal speed '+n(fl.ascent.horizontalSpeedMs,0)+' m/s, final flight-path angle '+n(fl.ascent.flightPathDeg,0)+' degrees.</p>':'')+li(fl.events.map(x=>'T+'+n(x.t,1)+' s  '+x.text)):'')
 +'<h2>Research references</h2>'+(r.research.references.length?'<ul>'+r.research.references.map(x=>'<li>'+e(x.title)+' ('+e(x.organization)+') '+e(x.url)+'</li>').join('')+'</ul>':'')+'<p><small>'+e(r.research.note)+'</small></p>'
 +'<h2>Assumptions</h2>'+li(r.assumptions)+'<h2>Limitations</h2>'+li(r.limitations)+'</body></html>';
}
/* ---------- ascent profile: pitch program ----------
   'vertical' is the original 1-D flight (straight up, downrange stays zero). The other programs tilt the thrust away from vertical
   as a function of ALTITUDE, which is a simplification: real vehicles fly a time-based or guided program. Angle is measured from local vertical. */
const DEG=Math.PI/180;
const PITCH_PROGRAMS={
 vertical:{name:'Vertical ascent (1-D)',table:null,note:'No pitch-over. Downrange stays zero. This is the original model.'},
 gentle:{name:'Gentle pitch program',table:[[0,0],[1000,0],[12000,8],[45000,28],[80000,50],[120000,68]],note:'Straight up past the tower, then a slow pitch-over. Loses less to gravity, builds less downrange.'},
 standard:{name:'Standard pitch program',table:[[0,0],[1000,0],[10000,14],[35000,45],[60000,68],[90000,82]],note:'Tower clear, then a steady pitch-over toward the horizon. Builds the most downrange speed.'}};
function pitchKey(b){ return b&&PITCH_PROGRAMS[b.pitch]?b.pitch:'vertical'; }
function pitchAt(table,alt){ if(!table) return 0; if(!(alt>0)) return table[0][1];
 for(let i=1;i<table.length;i++){ if(alt<=table[i][0]){ const a=table[i-1],c=table[i]; return a[1]+(c[1]-a[1])*(alt-a[0])/(c[0]-a[0]); } }
 return table[table.length-1][1]; }
function newFlight(b,mc){
 const k=x=>(mc&&mc[x]!=null)?mc[x]:1; const d=evalBuild(b); const mmc=matFor(b,PBY['core-stage']);
 let staticDry=0; const boosters=[];
 for(const p of PARTS){ const n=count(b,p.id); const mm=matFor(b,p);
  for(let i=0;i<n;i++){
   if(p.booster) boosters.push({id:p.id,dry:p.dry*mm.m*k('mass'),prop:p.prop,thrust:p.thrust*k('thrust'),isp:p.isp*k('isp'),attached:true});
   else if(p.id!=='core-stage') staticDry+=p.dry*mm.m*k('mass');
  }}
 const pk=pitchKey(b);
 return {W:WORLDS[b.world||'earth'],d,t:0,y:0,v:0,x:0,vx:0,gamma:90,pitch:0,pitchKey:pk,pitchTable:PITCH_PROGRAMS[pk].table,twoD:pk!=='vertical',bud:{ideal:0,gravity:0,drag:0,backPressure:0,steering:0},maxY:0,maxQ:0,maxQAlt:0,maxQT:0,maxQMach:0,maxMach:0,qLim:Q_LIMIT_PA*d.limit/COMPETITION.structG*k('struct'),q:0,a:0,staticDry,
  core:{dry:PBY['core-stage'].dry*mmc.m*k('mass'),prop:PBY['core-stage'].prop,thrust:PBY['core-stage'].thrust*k('thrust'),isp:PBY['core-stage'].isp*k('isp')},boosters,mc:mc||null,
  phase:d.gates.twr.pass?'burn':'shake',events:[],outcome:null,mq:false,liftoff:false,meco:false,thrusting:false,jett:[]};
}
function fmass(f){ let m=f.staticDry+f.core.dry+f.core.prop; for(const b of f.boosters) if(b.attached) m+=b.dry+b.prop; return m; }
function ev(f,s){ f.events.push({t:f.t,s,y:f.y,v:f.v,vx:f.vx||0,m:fmass(f)}); f.newEvents=(f.newEvents||[]); f.newEvents.push(s); }

/* Orbital insertion analysis. From the state at engine cutoff (altitude y, vertical speed vr, horizontal
   speed vt over a spherical, non-rotating world) this returns the Keplerian orbit the vehicle would coast on,
   ignoring drag after cutoff and Earth's rotation. mu = g R^2. A "stable" orbit needs a perigee at or above
   minPerigeeKm (the game's 100 km line). dvToStable is the extra delta-v, burned at apogee, that would lift
   the perigee to that line (or circularise, when the apogee is below it). The vehicle has no propellant left
   at cutoff, so this is the shortfall, not a plan. */
function orbitFromState(W,y,vr,vt,minPerigeeKm){
 const mu=W.g*W.R*W.R,r=W.R+y,minP=(minPerigeeKm==null?TARGET_ALT/1000:minPerigeeKm)*1000;
 const v2=vr*vr+vt*vt,eps=v2/2-mu/r,h=r*vt,vc=Math.sqrt(mu/r);
 const out={altKm:y/1000,verticalSpeed:vr,horizontalSpeed:vt,speed:Math.sqrt(v2),circularSpeedHere:vc,energy:eps,bound:eps<0,radial:Math.abs(h)<1e-6*Math.sqrt(mu*r)};
 if(!(eps<0)){ Object.assign(out,{ecc:null,perigeeKm:null,apogeeKm:null,stable:false,impact:false,dvToStable:null,verdict:'Escape trajectory: faster than escape speed.'}); return out; }
 const a=-mu/(2*eps),e=Math.sqrt(Math.max(0,1+2*eps*h*h/(mu*mu))),rp=a*(1-e),ra=a*(1+e);
 out.ecc=e;out.semiMajorKm=a/1000;out.apogeeKm=(ra-W.R)/1000;out.perigeeKm=(rp-W.R)/1000;out.period=2*Math.PI*Math.sqrt(a*a*a/mu);
 out.impact=rp<W.R;out.stable=rp>=W.R+minP-1;
 const vApo=ra>0?h/ra:0,target=Math.max(rp,W.R+minP);
 if(out.stable){ out.dvToStable=0; out.verdict='Stable orbit: perigee '+out.perigeeKm.toFixed(0)+' km, apogee '+out.apogeeKm.toFixed(0)+' km.'; }
 else if(ra<W.R+minP){ out.dvToStable=null; out.verdict='Apogee '+out.apogeeKm.toFixed(0)+' km is below the '+(minP/1000)+' km line: the vehicle never reaches a usable orbit.'; }
 else { const vNew=Math.sqrt(2*mu*target/(ra*(ra+target))); out.dvToStable=Math.max(0,vNew-vApo); out.verdict=(out.impact?'Suborbital: the path comes back to the surface. ':'Perigee '+out.perigeeKm.toFixed(0)+' km is too low. ')+'A burn of '+Math.round(out.dvToStable)+' m/s at apogee ('+out.apogeeKm.toFixed(0)+' km) would raise the perigee to '+(minP/1000)+' km.'; }
 const vCircApo=Math.sqrt(mu/ra); out.dvToCircularize=Math.max(0,vCircApo-vApo);
 return out;
}
function stepFlight(f){
 const dt=DT;
 if(f.phase==='done'||f.phase==='crash'||f.phase==='breakup') return;
 if(f.phase==='shake'){ f.t+=dt; if(f.t>2.8){ f.phase='crash'; f.outcome='PAD_CRASH'; ev(f,'Thrust below weight margin. Vehicle lost on the pad.'); } return; }

 /* Injected part failures (Monte Carlo reliability). A failed engine stops thrusting at its scheduled time and
    its unburnt propellant stays aboard as dead weight. A failed booster stays attached for the rest of the flight. */
 if(f.mc&&f.mc.fail){ const X=f.mc.fail;
  if(X.core&&!X.core.done&&f.t>=X.core.t&&f.core.prop>0){ X.core.done=true; f.core.dry+=f.core.prop; f.core.prop=0; (f.failures=f.failures||[]).push({kind:'core',t:f.t}); ev(f,'ENGINE FAILURE: core engine lost thrust at '+(f.y/1000).toFixed(1)+' km'); }
  (X.boosters||[]).forEach(bf=>{ const bo=f.boosters[bf.i]; if(bo&&!bf.done&&bo.attached&&f.t>=bf.t&&bo.prop>0){ bf.done=true; bo.dry+=bo.prop; bo.prop=0; (f.failures=f.failures||[]).push({kind:'booster',t:f.t}); ev(f,'BOOSTER FAILURE: booster lost thrust at '+(f.y/1000).toFixed(1)+' km and stays attached'); } });
 }
 let F=0;
 let Fv=0; const A=f.W.layered?atmosphere(f.y):null; f.pf=pressureFraction(f.W,f.y,f.mc?f.mc.rho:1,A); const sfC=engineScale('core',f.pf),sfB=engineScale('booster',f.pf);
 if(f.core.prop>0){ const dm=Math.min(f.core.prop,f.core.thrust/(f.core.isp*G0)*dt); {const q0=f.core.thrust*dm/(f.core.thrust/(f.core.isp*G0)*dt); Fv+=q0; F+=q0*sfC;} f.core.prop-=dm; }
 for(const b of f.boosters){ if(b.attached&&b.prop>0){ const full=b.thrust/(b.isp*G0)*dt; const dm=Math.min(b.prop,full); F+=b.thrust*sfB*dm/full; Fv+=b.thrust*dm/full; b.prop-=dm; if(b.prop<=0){ b.attached=false; f.jett.push(b); ev(f,'Booster separation at '+(f.y/1000).toFixed(1)+' km'); } } }
 f.thrusting=F>0;
 const m=fmass(f);
 const W=f.W;const rho=(W.layered?A.rho:W.rho*Math.exp(-f.y/W.H))*(f.mc?f.mc.rho:1);
 const wnd=(f.mc&&f.mc.wind&&W.layered)?f.mc.wind*windShape(f.y):0,vrel=Math.sqrt(f.v*f.v+wnd*wnd);
 const spd=f.twoD?Math.sqrt((f.vx-wnd)*(f.vx-wnd)+f.v*f.v):vrel;
 const Mach=W.layered?spd/A.a:0; if(Mach>f.maxMach) f.maxMach=Mach;
 const cda=(f.cdaBase||DRAG_CDA)*(W.layered&&!f.flatDrag?dragFactor(Mach):1)*(f.mc?f.mc.drag:1);
 const g=W.g*Math.pow(W.R/(W.R+f.y),2);
 let a;
 if(!f.twoD){
  /* original 1-D model, kept exactly: straight up, no horizontal motion */
  const drag=0.5*rho*vrel*f.v*cda; a=(F-drag)/m-g; if(F>0){ const B=f.bud; B.ideal+=Fv/m*dt; B.gravity+=g*dt; B.drag+=Math.abs(drag)/m*dt; B.backPressure+=(Fv-F)/m*dt; }
  f.a=a; f.v+=a*dt; f.y+=f.v*dt; if(f.y<0){f.y=0; if(f.v<0) f.v=0;}
 } else {
  /* 2-D: altitude y and downrange x in one vertical plane. Thrust is tilted by the pitch program, drag opposes the airspeed vector
     (wind blows along +x), gravity points down, and the centrifugal term vx^2/(R+y) relieves gravity as horizontal speed builds. */
  const th=pitchAt(f.pitchTable,f.y)*DEG; f.pitch=th/DEG;
  const rvx=f.vx-wnd,rvy=f.v,sp=Math.sqrt(rvx*rvx+rvy*rvy),D=0.5*rho*sp*cda;
  const ax=(F*Math.sin(th)-D*rvx)/m;
  const ay=(F*Math.cos(th)-D*rvy)/m-g+f.vx*f.vx/(W.R+f.y);
  a=ay; f.a=Math.sqrt(ax*ax+ay*ay);
  if(F>0){ const B=f.bud,vv=Math.sqrt(f.vx*f.vx+f.v*f.v); B.ideal+=Fv/m*dt; B.gravity+=g*(vv>1e-6?f.v/vv:1)*dt; B.drag+=D*sp/m*dt; B.backPressure+=(Fv-F)/m*dt; if(vv>1){ const ph=Math.atan2(f.vx,f.v); B.steering+=F/m*(1-Math.cos(th-ph))*dt; } }
  f.vx+=ax*dt; f.v+=ay*dt; f.y+=f.v*dt; f.x+=f.vx*dt*W.R/(W.R+Math.max(0,f.y));
  if(f.y<0){ f.y=0; if(f.v<0) f.v=0; }
  f.gamma=Math.atan2(f.v,f.vx)/DEG;
 }
 f.t+=dt; if(f.y>f.maxY) f.maxY=f.y;
 const q=f.twoD?0.5*rho*((f.vx-wnd)*(f.vx-wnd)+f.v*f.v):0.5*rho*(f.v*f.v+wnd*wnd); f.q=q;
 if(!f.liftoff&&f.y>5){f.liftoff=true; ev(f,'Liftoff');}
 if(!f.strc&&f.y>150){f.strc=true; const sc=f.mc&&f.mc.struct!=null?f.mc.struct:null; if(sc!=null?f.d.loadG>f.d.limit*sc:!f.d.gates.struct.pass){ f.phase='breakup'; f.outcome='BREAKUP'; ev(f,'Structure failed under '+f.d.loadG.toFixed(2)+' g load'); return; } }
 if(q>f.maxQ){ f.maxQ=q; f.maxQAlt=f.y; f.maxQT=f.t; f.maxQMach=Mach; }
 if(f.phase==='burn'&&q>f.qLim){ f.phase='breakup'; f.outcome='BREAKUP'; ev(f,'Structure failed at max-Q: '+(q/1000).toFixed(1)+' kPa against a limit of '+(f.qLim/1000).toFixed(1)+' kPa'); return; }
 if(Mach>=1&&!f.sonic){ f.sonic=true; ev(f,'Mach 1 at '+(f.y/1000).toFixed(1)+' km'); }
 if(!f.mq&&f.maxQ>1000&&q<f.maxQ*.97){ f.mq=true; ev(f,'Max-Q passed ('+(f.maxQ/1000).toFixed(1)+' kPa)'); }
 if(!f.meco&&f.core.prop<=0){ f.meco=true; f.cutoff={y:f.y,v:f.v,vx:f.vx||0,t:f.t}; f.orbit=orbitFromState(f.W,f.y,f.v,f.vx||0); ev(f,'Core engine cutoff at '+(f.y/1000).toFixed(1)+' km'); f.mecoT=f.t; }
 if(f.meco&&!f.sep&&f.t>=f.mecoT+.5){ f.sep=true; f.coreDrop=true; f.core.dry*=.45; ev(f,'Stage separation: engine section jettisoned at '+(f.y/1000).toFixed(1)+' km'); }
 if(!f.fair&&f.y>=70000){ f.fair=true; f.fairDrop=true; ev(f,'Fairing jettison at 70 km'); }
 if(f.meco&&f.sep&&F===0&&(f.v<=0||f.y>=TARGET_ALT)){
  if(f.v>0) f.maxY=Math.max(f.maxY,f.y+f.v*f.v/(2*g));
  f.phase='done';
  if(f.maxY>=TARGET_ALT) f.outcome=f.d.power>1e-9?'ORBIT':'POWER'; else f.outcome='SUBORBITAL';
  ev(f,(f.v>0?'Reached ':'Apogee ')+(f.maxY/1000).toFixed(1)+' km');
  if(f.outcome==='ORBIT'||f.outcome==='POWER') ev(f,'Payload deploy at '+(f.y/1000).toFixed(1)+' km');
 }
 if(f.twoD&&f.liftoff&&f.y<=0&&f.v<=0&&f.t>5&&f.phase==='burn'){ f.phase='done'; f.outcome='SUBORBITAL'; ev(f,'Fell back to the ground '+(f.x/1000).toFixed(1)+' km downrange'); }
 if(f.t>3000){ f.phase='done'; f.outcome='SUBORBITAL'; }
}

/* Mission timeline and delta-v budget. The timeline is every logged flight event with the altitude, speed
   and mass at that moment. The budget splits the vacuum ideal delta-v (integral of vacuum thrust over mass)
   into what each loss took, up to engine cutoff, leaving the speed actually gained. "Other" is whatever the
   named terms leave over (centrifugal relief, finite step); it is reported, not hidden. */
function missionTimeline(f){
 return (f.events||[]).filter(e=>e.y!=null).map(e=>({t:e.t,text:e.s,altKm:e.y/1000,speedMs:Math.sqrt(e.v*e.v+(e.vx||0)*(e.vx||0)),massKg:e.m}));
}
function deltaVBudget(f){
 const B=f.bud||{ideal:0,gravity:0,drag:0,backPressure:0,steering:0}; const c=f.cutoff;
 const speed=c?Math.sqrt(c.v*c.v+c.vx*c.vx):Math.sqrt(f.v*f.v+(f.vx||0)*(f.vx||0));
 const other=B.ideal-B.gravity-B.drag-B.backPressure-B.steering-speed;
 return {idealMs:B.ideal,gravityLossMs:B.gravity,dragLossMs:B.drag,backPressureLossMs:B.backPressure,steeringLossMs:B.steering,otherMs:other,speedAtCutoffMs:speed};
}

/* Interplanetary and translunar transfer planning. Patched-conic Hohmann estimates, textbook method:
   - Moon: burn at a circular parking orbit to reach the Moon's distance (trans-lunar injection), then a
     capture burn into a low circular lunar orbit using the arrival speed relative to the Moon.
   - Mars: leave Earth on a Sun-centred Hohmann ellipse (trans-Mars injection from the parking orbit, from the
     hyperbolic excess speed), then capture into a low circular Mars orbit.
   Circular, coplanar planet orbits, no plane change, no gravity losses, no mid-course corrections. Ground to
   the parking orbit uses the existing 9.4 km/s figure (it already includes gravity and drag losses). */
const MU={earth:3.986004418e14,sun:1.32712440018e20,moon:4.9028e12,mars:4.282837e13};
const AU=1.495978707e11,MOON_DIST=3.844e8,MARS_A=1.523679*AU,MOON_R=1737400,MARS_R=3389500;
function hohmannLeg(mu,r1,r2){
 const a=(r1+r2)/2,v1=Math.sqrt(mu/r1),v2=Math.sqrt(mu/r2);
 return {dv1:Math.sqrt(mu*(2/r1-1/a))-v1,dv2:v2-Math.sqrt(mu*(2/r2-1/a)),time:Math.PI*Math.sqrt(a*a*a/mu),vTransfer1:Math.sqrt(mu*(2/r1-1/a)),vTransfer2:Math.sqrt(mu*(2/r2-1/a))};
}
function captureDv(muBody,rBody,altM,vInf){ const r=rBody+altM; return Math.sqrt(vInf*vInf+2*muBody/r)-Math.sqrt(muBody/r); }
function transferPlan(dest,opt){
 opt=opt||{}; const parkKm=opt.parkingKm==null?300:opt.parkingKm,capKm=opt.captureKm==null?(dest==='moon'?100:300):opt.captureKm;
 const rp=WORLDS.earth.R+parkKm*1000,vc=Math.sqrt(MU.earth/rp),ground=DESTS.leo.dv*1000;
 const legs=[{name:'Ground to low Earth orbit',dvMs:ground,note:'Includes gravity and drag losses (existing 9.4 km/s figure).'}];
 let days,window=null;
 if(dest==='moon'){
  const h=hohmannLeg(MU.earth,rp,MOON_DIST),tli=h.vTransfer1-vc;
  const vMoon=Math.sqrt(MU.earth/MOON_DIST),vInf=vMoon-h.vTransfer2;
  legs.push({name:'Trans-lunar injection',dvMs:tli,note:'Burn at '+parkKm+' km to reach the Moon\u2019s distance.'});
  legs.push({name:'Lunar orbit insertion',dvMs:captureDv(MU.moon,MOON_R,capKm*1000,vInf),note:'Capture into a '+capKm+' km circular lunar orbit.'});
  days=h.time/86400;
 } else if(dest==='mars'){
  const h=hohmannLeg(MU.sun,AU,MARS_A),vInfDep=h.vTransfer1-Math.sqrt(MU.sun/AU),vInfArr=Math.sqrt(MU.sun/MARS_A)-h.vTransfer2;
  legs.push({name:'Trans-Mars injection',dvMs:Math.sqrt(vInfDep*vInfDep+2*MU.earth/rp)-vc,note:'Escape Earth from '+parkKm+' km with '+(vInfDep/1000).toFixed(2)+' km/s excess speed.'});
  legs.push({name:'Mars orbit insertion',dvMs:captureDv(MU.mars,MARS_R,capKm*1000,vInfArr),note:'Capture into a '+capKm+' km circular Mars orbit from '+(vInfArr/1000).toFixed(2)+' km/s excess speed.'});
  days=h.time/86400; const T1=365.25636,T2=2*Math.PI*Math.sqrt(MARS_A*MARS_A*MARS_A/MU.sun)/86400; window=1/Math.abs(1/T1-1/T2);
 } else return null;
 const totalMs=legs.reduce((s,l)=>s+l.dvMs,0);
 return {dest,parkingKm:parkKm,captureKm:capKm,legs,transferDays:days,windowDays:window,totalMs,beyondLeoMs:totalMs-ground};
}
/* Can this vehicle do it? Compares the whole ladder with the vehicle's own ideal delta-v, and gives the
   least propellant (Tsiolkovsky, ignoring tank mass) an extra upper stage would need to push the payload
   through the legs beyond low Earth orbit at the given vacuum Isp. */
function transferCheck(b,dest,opt){
 const p=transferPlan(dest,opt); if(!p) return null; opt=opt||{};
 const d=evalBuild(b),ideal=idealDeltaV(b),isp=opt.isp||360,payload=d.payload;
 const prop=payload*(Math.exp(p.beyondLeoMs/(isp*G0))-1);
 return Object.assign({},p,{vehicleIdealMs:ideal,shortfallMs:Math.max(0,p.totalMs-ideal),coversIt:ideal>=p.totalMs,payloadKg:payload,isp,upperStagePropKg:prop,upperStageFitsPad:payload+prop+d.mass<=COMPETITION.mass});
}

/* Sensitivity and trade studies. All numbers come from the same flight model.
   SWEEP_PARAMS: what can be swept. Everything except wind is a multiplier on the nominal value (1 = as
   designed); wind is a jet-stream speed in m/s (0 = calm). */
const SWEEP_PARAMS={thrust:{n:'Thrust',lo:.9,hi:1.1,unit:'x'},isp:{n:'Isp',lo:.95,hi:1.05,unit:'x'},drag:{n:'Drag area',lo:.7,hi:1.5,unit:'x'},mass:{n:'Dry mass',lo:.9,hi:1.15,unit:'x'},rho:{n:'Air density',lo:.8,hi:1.2,unit:'x'},wind:{n:'Wind',lo:0,hi:40,unit:'m/s'}};
function flyWith(b,mc){ const f=newFlight(b,mc); let c=0; while(f.phase==='burn'&&c++<80000) stepFlight(f); if(f.phase==='shake') f.outcome='PAD_CRASH'; return f; }
const NEUTRAL_MC=()=>({thrust:1,isp:1,drag:1,mass:1,rho:1,wind:0});
/* One-at-a-time ("tornado") sensitivity: each input moved to its low and high value with everything else
   nominal, apogee recorded. Sorted by swing, largest first. */
function tornado(b){
 const base=flyWith(b,NEUTRAL_MC()).maxY/1000;
 const rows=Object.keys(SWEEP_PARAMS).map(k=>{const P=SWEEP_PARAMS[k],lo=NEUTRAL_MC(),hi=NEUTRAL_MC();lo[k]=P.lo;hi[k]=P.hi;const a=flyWith(b,lo).maxY/1000,c=flyWith(b,hi).maxY/1000;return {input:k,name:P.n,lo:P.lo,hi:P.hi,unit:P.unit,apogeeAtLoKm:a,apogeeAtHiKm:c,swingKm:Math.abs(c-a)};});
 rows.sort((x,y)=>y.swingKm-x.swingKm);
 return {nominalApogeeKm:base,rows};
}
/* Two-parameter sweep on a grid. metric 'apogee' flies one calm deterministic flight per cell; metric
   'pOrbit' runs a seeded Monte Carlo (n flights) per cell centred on that cell's two values. */
function sweepCell(b,xk,yk,xv,yv,metric,n,seed){
 const mc=NEUTRAL_MC(); mc[xk]=xv; mc[yk]=yv;
 if(metric==='apogee'){ const f=flyWith(b,mc); return {apogeeKm:f.maxY/1000,outcome:f.outcome||'SUBORBITAL'}; }
 const center={}; center[xk]=xv; center[yk]=yv; const sg={}; sg[xk]=0; sg[yk]=0;
 const r=monteCarlo(b,{n:n||30,seed:seed==null?12345:seed,center,sigma:sg}); return {pOrbit:r.pOrbit,apogeeKm:r.apogeeKm.p50};
}
function sweep2D(b,opt){
 opt=opt||{}; const xk=opt.x||'thrust',yk=opt.y||'drag'; if(!SWEEP_PARAMS[xk]||!SWEEP_PARAMS[yk]||xk===yk) throw new Error('pick two different sweep parameters');
 const metric=opt.metric||'pOrbit',nx=Math.max(2,Math.min(opt.nx||7,15)),ny=Math.max(2,Math.min(opt.ny||7,15)),n=opt.n||30;
 const X=SWEEP_PARAMS[xk],Y=SWEEP_PARAMS[yk],xr=opt.xRange||[X.lo,X.hi],yr=opt.yRange||[Y.lo,Y.hi];
 const xs=[],ys=[],cells=[]; for(let i=0;i<nx;i++)xs.push(xr[0]+(xr[1]-xr[0])*i/(nx-1)); for(let j=0;j<ny;j++)ys.push(yr[0]+(yr[1]-yr[0])*j/(ny-1));
 for(let j=0;j<ny;j++){ const row=[]; for(let i=0;i<nx;i++){
  row.push(sweepCell(b,xk,yk,xs[i],ys[j],metric,n,opt.seed));
 } cells.push(row); }
 return {x:{key:xk,name:X.n,unit:X.unit,values:xs},y:{key:yk,name:Y.n,unit:Y.unit,values:ys},metric,n,cells};
}
/* Cost versus robustness. Every booster mix and structural material (payload and crew kept) that passes all
   gates, each with its Monte Carlo chance of reaching the 100 km ascent milestone. A design is on the Pareto front when no other
   design is both cheaper (or equal) and more likely to reach orbit (or equal), with at least one strictly better. */
function tradeCandidates(b){
 const bid=PARTS.filter(p=>p.booster).map(p=>p.id),mats=Object.keys(MATS).filter(k=>k!=='custom');
 const mixes=[]; for(let a=0;a<=2;a++)for(let c=0;a+c<=2;c++)mixes.push([a,c]);
 const label=(c)=>{const bs=bid.map(id=>count(c,id)?count(c,id)+'× '+PBY[id].name:'').filter(Boolean).join(' + ')||'no boosters';return bs+', '+MATS[c.mat].n;};
 const out=[];
 for(const m of mats)for(const mx of mixes){
  const c=clone(b); c.mat=m; bid.forEach((id,i)=>{c.counts[id]=mx[i]||0;}); if(!bid.every((id,i)=>count(c,id)===(mx[i]||0)))continue;
  const f=runHeadless(c); if(!f.d.allPass) continue;
  out.push({label:label(c),b:c,cost:f.d.cost,mass:f.d.mass,eff:efficiency(f.d),nominalOutcome:f.outcome});
 }
 return out;
}
function tradePoint(c,n,seed,rel){ const r=monteCarlo(c.b,Object.assign({n:n||100,seed:seed==null?12345:seed},rel?{reliability:true}:{})); return Object.assign({},c,{pOrbit:r.pOrbit,apogeeP50Km:r.apogeeKm.p50}); }
function tradeFront(pts){
 pts.forEach(p=>{p.pareto=!pts.some(q=>q!==p&&q.cost<=p.cost&&q.pOrbit>=p.pOrbit&&(q.cost<p.cost||q.pOrbit>p.pOrbit));});
 return pts.filter(p=>p.pareto).sort((x,y)=>x.cost-y.cost||y.pOrbit-x.pOrbit);
}
function tradeStudy(b,opt){
 opt=opt||{}; const pts=tradeCandidates(b).map(c=>tradePoint(c,opt.n||100,opt.seed,opt.reliability));
 const front=tradeFront(pts); return {points:pts,front,evaluated:pts.length};
}

/* Validation against a real flight. The model is pointed at a real vehicle built from published numbers and flown
   to engine cutoff, then its event times, altitudes and speeds are compared with the published ones.
   Reference case: Apollo 11 Saturn V, S-IC first stage (AS-506, 16 July 1969). Published inputs (NASA SP-4029
   "Apollo by the Numbers", ground ignition weights and ascent phase tables): total vehicle 6,477,875 lb, S-IC
   total 5,023,648 lb, S-IC dry 287,531 lb, thrust as flown 7,552,000 lbf, propellant burned 2,131,884 kg over
   168.03 s. Isp follows from thrust and mass flow. NOT published and therefore ASSUMED: the drag area (Cd 0.4 at
   Mach 2 on the 10.09 m diameter) and the pitch program (the flown program is not in the sources; the model's
   two stock programs are used, uncalibrated). Earth rotation is not modelled and published Earth-fixed speed is
   compared with the model's ground-relative speed. Differences are reported as they come out. */
const LB=.45359237,LBF=4.4482216152605;
const SATURN_S_IC={
 name:'Apollo 11 Saturn V, S-IC stage',
 inputs:{totalVehicleKg:6477875*LB,stageTotalKg:5023648*LB,stageDryKg:287531*LB,thrustSeaLevelN:7552000*LBF,propBurnedKg:2131884,burnS:168.03,diameterM:10.089,cdAtMach2:.4},
 published:{mach1:{t:66.3,altKm:4.236*1.852},maxQ:{t:83.0,altKm:7.326*1.852,kPa:735.17*47.88026/1000},cutoff:{t:161.63,altKm:35.701*1.852,earthFixedMs:7851.9*.3048,flightPathDeg:19.114,downrangeKm:50.529*1.852}},
 sources:['NASA SP-4029 Apollo 11 ascent phase table (events, altitude, velocity, flight-path angle)','NASA SP-4029 ground ignition weights','NASA SP-4029 ascent data (max q, S-IC burn duration)']
};
function referenceFlight(ref,pitchKey){
 const I=ref.inputs,f=newFlight(EXAMPLES.B);
 const mdot=I.propBurnedKg/I.burnS,ispSL=I.thrustSeaLevelN/(mdot*G0),dry=I.stageDryKg,prop=I.stageTotalKg-I.stageDryKg;
 f.core={dry,prop:I.propBurnedKg,thrust:I.thrustSeaLevelN/SL_FRAC.core,isp:ispSL/SL_FRAC.core};
 f.boosters=[]; f.staticDry=I.totalVehicleKg-I.stageTotalKg+(prop-I.propBurnedKg);
 f.cdaBase=I.cdAtMach2*Math.PI*Math.pow(I.diameterM/2,2);
 f.d=Object.assign({},f.d,{loadG:0,limit:99,gates:Object.assign({},f.d.gates,{struct:{pass:true},twr:{pass:true}})}); f.qLim=1e12;
 f.phase='burn'; f.W=WORLDS.earth; f.pitchKey=pitchKey; f.pitchTable=PITCH_PROGRAMS[pitchKey].table; f.twoD=true;
 const rec={},mass0=fmass(f); let n=0;
 while(!f.meco&&n++<200000){ stepFlight(f);
  if(!rec.mach1&&f.maxMach>=1) rec.mach1={t:f.t,altKm:f.y/1000};
  if(f.maxQ>0&&f.maxQT===f.t) rec.maxQ={t:f.t,altKm:f.y/1000,kPa:f.maxQ/1000}; }
 rec.maxQ=rec.maxQ||{t:f.maxQT,altKm:f.maxQAlt/1000,kPa:f.maxQ/1000};
 rec.cutoff={t:f.t,altKm:f.y/1000,earthFixedMs:Math.sqrt(f.v*f.v+f.vx*f.vx),flightPathDeg:Math.atan2(f.v,f.vx)*180/Math.PI,downrangeKm:f.x/1000};
 return {flight:f,measured:rec,pitchKey,ispSeaLevel:ispSL,mass0};
}
function validateAgainstFlight(ref,pitchKey){
 ref=ref||SATURN_S_IC; pitchKey=pitchKey||'standard';
 const r=referenceFlight(ref,pitchKey),p=ref.published,m=r.measured,rows=[];
 const add=(name,unit,pub,mod,note)=>rows.push({name,unit,published:pub,model:mod,error:mod-pub,errorPct:pub!==0?100*(mod-pub)/pub:null,note:note||''});
 add('Mach 1 time','s',p.mach1.t,m.mach1?m.mach1.t:NaN); add('Mach 1 altitude','km',p.mach1.altKm,m.mach1?m.mach1.altKm:NaN);
 add('Max-Q time','s',p.maxQ.t,m.maxQ.t); add('Max-Q altitude','km',p.maxQ.altKm,m.maxQ.altKm); add('Max-Q dynamic pressure','kPa',p.maxQ.kPa,m.maxQ.kPa);
 add('Engine cutoff altitude','km',p.cutoff.altKm,m.cutoff.altKm); add('Cutoff ground speed','m/s',p.cutoff.earthFixedMs,m.cutoff.earthFixedMs,'Published Earth-fixed speed; the model has no Earth rotation.');
 add('Cutoff flight-path angle','deg',p.cutoff.flightPathDeg,m.cutoff.flightPathDeg,'Depends mostly on the assumed pitch program.'); add('Downrange at cutoff','km',p.cutoff.downrangeKm,m.cutoff.downrangeKm,'Depends mostly on the assumed pitch program.');
 return {case:ref.name,pitchProgram:PITCH_PROGRAMS[pitchKey].name,assumed:['Drag area from Cd 0.4 at Mach 2','Pitch program: stock '+pitchKey+', not the flown one','Sea-level thrust fraction 0.90 from the model default'],sources:ref.sources,ispSeaLevelS:r.ispSeaLevel,rows};
}
function runHeadless(b){ const f=newFlight(b); let n=0; while(f.phase==='burn'&&n++<80000) stepFlight(f); if(f.phase==='shake'){ f.outcome='PAD_CRASH'; } return f; }

/* Monte Carlo dispersion analysis. Re-flies the same deterministic model many times with each uncertain
   input scaled by a random factor. The 1-sigma spreads below are ASSUMED engineering margins (editable),
   not measured data. The same seed gives the same result. */
const MC_SIGMA={thrust:.02,isp:.015,drag:.10,mass:.03,rho:.08,wind:12};/* wind: m/s, one-sided at the jet stream */

/* Reliability model. Assumed, editable failure chances per flight: core engine loses thrust 1.5%, each booster
   2%, and the structure's real strength scatters around its rated value with a 1-sigma of 8%. A failure is
   injected at a random time during the burn. These are placeholders for typical early-flight reliability, not
   data for any real engine. Sampled on a separate seeded stream so the existing dispersion draws are untouched. */
const REL_RATES={coreOut:.015,boosterOut:.02,structSigma:.08};
function relModes(rows,n,rel){
 const frac=a=>a.length?a.filter(r=>r.out==='ORBIT').length/a.length:null;
 const core=rows.filter(r=>r.core),boo=rows.filter(r=>r.booster),none=rows.filter(r=>!r.failed),brk=rows.filter(r=>r.out==='BREAKUP');
 return {rates:rel,coreOut:{count:core.length,pOrbitGiven:frac(core)},boosterOut:{count:boo.length,pOrbitGiven:frac(boo)},structural:{breakups:brk.length},noInjectedFailure:{count:none.length,pOrbitGiven:frac(none)}};
}
function monteCarlo(b,opt){
 opt=opt||{}; const n=Math.max(1,Math.min(opt.n||200,2000)); const sg=Object.assign({},MC_SIGMA,opt.sigma||{});
 let seed=(opt.seed==null?12345:opt.seed)>>>0; const rnd=()=>{seed=(seed+0x6D2B79F5)>>>0;let t=seed;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296;};
 const gauss=()=>{const u=Math.max(1e-12,rnd()),v=rnd();return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*v);};
 const keys=Object.keys(MC_SIGMA),rows=[],counts={};
 const rel=opt.reliability?Object.assign({},REL_RATES,opt.rates||{}):null; if(rel) for(const k of ['coreOut','boosterOut']) if(!(rel[k]>=0&&rel[k]<=1)) throw new Error('rate '+k+' must be between 0 and 1');
 let s2=((opt.seed==null?12345:opt.seed)^0x9E3779B9)>>>0; const rnd2=()=>{s2=(s2+0x6D2B79F5)>>>0;let t=s2;t=Math.imul(t^t>>>15,t|1);t^=t+Math.imul(t^t>>>7,t|61);return((t^t>>>14)>>>0)/4294967296;};
 const gauss2=()=>{const u=Math.max(1e-12,rnd2()),v=rnd2();return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*v);};
 for(let i=0;i<n;i++){
  const mc={};keys.forEach(k=>{const c=opt.center&&opt.center[k];mc[k]=c==null?(k==='wind'?Math.abs(sg[k]*gauss()):Math.max(.2,1+sg[k]*gauss())):(k==='wind'?Math.max(0,c+sg[k]*gauss()):Math.max(.2,c+sg[k]*gauss()));});
  let inj=null;
  if(rel){ const base=newFlight(b,null); mc.struct=Math.max(.3,1+rel.structSigma*gauss2()); inj={};
   const burnT=(e)=>e.prop/(e.thrust/(e.isp*G0));
   if(rnd2()<rel.coreOut) inj.core={t:(.02+.98*rnd2())*burnT(base.core)};
   const bl=[]; base.boosters.forEach((bo,i)=>{ if(rnd2()<rel.boosterOut) bl.push({i,t:(.02+.98*rnd2())*burnT(bo)}); }); if(bl.length) inj.boosters=bl;
   if(inj.core||inj.boosters) mc.fail=inj; }
  const f=newFlight(b,mc);let c=0;while(f.phase==='burn'&&c++<80000)stepFlight(f);if(f.phase==='shake')f.outcome='PAD_CRASH';
  const out=f.outcome||'SUBORBITAL';counts[out]=(counts[out]||0)+1;rows.push({mc,out,ap:f.maxY/1000,failed:!!(inj&&(inj.core||inj.boosters)),core:!!(inj&&inj.core),booster:!!(inj&&inj.boosters)});
 }
 const ap=rows.map(r=>r.ap).sort((a,b)=>a-b),q=p=>ap[Math.min(ap.length-1,Math.floor(p*(ap.length-1)+.5))];
 const mean=ap.reduce((a,b)=>a+b,0)/n,sd=Math.sqrt(ap.reduce((a,b)=>a+(b-mean)*(b-mean),0)/n);
 const corr=k=>{const xs=rows.map(r=>r.mc[k]),mx=xs.reduce((a,b)=>a+b,0)/n;let sxy=0,sxx=0,syy=0;rows.forEach((r,i)=>{sxy+=(xs[i]-mx)*(r.ap-mean);sxx+=(xs[i]-mx)**2;syy+=(r.ap-mean)**2;});return sxx>0&&syy>0?sxy/Math.sqrt(sxx*syy):0;};
 const sens=keys.map(k=>({input:k,sigma:sg[k],corr:corr(k)})).sort((a,b)=>Math.abs(b.corr)-Math.abs(a.corr));
 const lo=ap[0],hi=ap[ap.length-1],B=12,w=(hi-lo)/B||1,hist=Array(B).fill(0);ap.forEach(a=>{hist[Math.min(B-1,Math.floor((a-lo)/w))]++;});
 const nominal=runHeadless(b);
 return {n,seed:opt.seed==null?12345:opt.seed,sigma:sg,nominal:{outcome:nominal.outcome,apogeeKm:nominal.maxY/1000},outcomes:counts,
  failureModes:rel?relModes(rows,n,rel):null,pOrbit:(counts.ORBIT||0)/n,pReach:ap.filter(a=>a>=TARGET_ALT/1000).length/n,apogeeKm:{mean,sd,min:lo,p5:q(.05),p50:q(.5),p95:q(.95),max:hi},hist:{lo,width:w,bins:hist},sens};
}

/* Design optimizer. Exhaustively tries every booster mix (0-2 boosters across both types) and every built-in
   structural material on top of the user's own payload and crew (which stay fixed), flies each design, keeps
   those that pass every gate and reach orbit, ranks them by the chosen objective, then Monte-Carlo-checks the
   best ones so a design only counts as robust if it reaches the 100 km ascent milestone in at least minP of dispersed flights. */
function optimizeDesign(b,opt){
 opt=opt||{}; const mcOpt=x=>Object.assign(x,opt.reliability?{reliability:true,rates:opt.rates}:{}); const obj=opt.objective||'cost', minP=opt.minP==null?.9:opt.minP, nmc=opt.n||150, top=opt.top||5;
 const score={cost:(f)=>f.d.cost,efficiency:(f)=>-efficiency(f.d),mass:(f)=>f.d.mass,time:(f)=>f.d.days}[obj]||null; if(!score) throw new Error('unknown objective '+obj);
 const bid=PARTS.filter(p=>p.booster).map(p=>p.id), mats=Object.keys(MATS).filter(k=>k!=='custom');
 const mixes=[]; for(let a=0;a<=2;a++)for(let c=0;a+c<=2;c++)mixes.push([a,c]);
 const all=[]; let evaluated=0;
 for(const m of mats)for(const mx of mixes){
  const c=clone(b); c.mat=m; bid.forEach((id,i)=>{c.counts[id]=mx[i]||0;}); if(!bid.every((id,i)=>count(c,id)===(mx[i]||0))||!bid.length)continue;
  const f=runHeadless(c); evaluated++;
  if(f.outcome==='ORBIT'&&f.d.allPass) all.push({b:c,f,s:score(f),eff:efficiency(f.d)});
 }
 all.sort((x,y)=>x.s-y.s||y.eff-x.eff);
 const label=(c)=>{const bs=bid.map(id=>count(c,id)?count(c,id)+'× '+PBY[id].name:'').filter(Boolean).join(' + ')||'no boosters';return bs+', '+MATS[c.mat].n;};
 const out=[]; let checked=0;
 for(const r of all){ if(out.length>=top||checked>=40)break; checked++;
  const mc=monteCarlo(r.b,mcOpt({n:nmc,seed:opt.seed==null?12345:opt.seed}));
  if(mc.pOrbit>=minP) out.push({label:label(r.b),b:r.b,cost:r.f.d.cost,mass:r.f.d.mass,days:r.f.d.days,eff:r.eff,apogeeKm:r.f.maxY/1000,pOrbit:mc.pOrbit,p5:mc.apogeeKm.p5});
 }
 const cur=runHeadless(b), cmc=monteCarlo(b,mcOpt({n:nmc,seed:opt.seed==null?12345:opt.seed}));
 return {objective:obj,minP,evaluated,feasible:all.length,checked,
  baseline:{label:label(b),cost:cur.d.cost,mass:cur.d.mass,days:cur.d.days,eff:efficiency(cur.d),outcome:cur.outcome,pOrbit:cmc.pOrbit},candidates:out};
}
/* Ideal (loss-free) delta-v of the ACTUAL assembled vehicle.
   Integrates the same constant-thrust / mass-flow model the flight uses, but with gravity
   and drag removed. Parallel burn (boosters alongside the core) is handled the way the
   engine actually burns them, so this is not a naive single-log estimate. It is the ideal
   velocity gain, NOT a flown velocity: the sim's real apogee still includes gravity and
   drag losses and is reported separately. */

/* Per-stage delta-v budget. Flies the vehicle in vacuum with no gravity (so thrust and Isp are the listed
   vacuum values) and cuts a new row every time the set of burning engines changes. */
function stageBudget(b){
 const f=newFlight(b); f.W={n:'Budget vacuum',g:0,R:1e12,rho:0,H:1000}; const rows=[]; let cur=null,n=0;
 const act=()=>{const bs=f.boosters.filter(x=>x.attached&&x.prop>0).length;return {c:f.core.prop>0,b:bs};};
 while(n++<400000){
  const a=act(); if(!a.c&&!a.b) break;
  const key=(a.c?'C':'')+a.b;
  let F=0,mdot=0; if(a.c){F+=f.core.thrust;mdot+=f.core.thrust/(f.core.isp*G0);}
  for(const bo of f.boosters) if(bo.attached&&bo.prop>0){F+=bo.thrust;mdot+=bo.thrust/(bo.isp*G0);}
  if(!cur||cur.key!==key){ if(cur) rows.push(cur); cur={key,name:(a.b?a.b+' booster'+(a.b>1?'s':'')+(a.c?' + core':''):'Core stage'),m0:fmass(f),thrust:F,ispEff:F/(mdot*G0),burn:0,dv:0}; }
  const m=fmass(f); cur.dv+=F/m*DT; cur.burn+=DT; cur.m1=m;
  if(f.core.prop>0) f.core.prop=Math.max(0,f.core.prop-f.core.thrust/(f.core.isp*G0)*DT);
  for(const bo of f.boosters) if(bo.attached&&bo.prop>0){ bo.prop=Math.max(0,bo.prop-bo.thrust/(bo.isp*G0)*DT); if(bo.prop<=0) bo.attached=false; }
  cur.m1=fmass(f);
 }
 if(cur) rows.push(cur);
 const W0=WORLDS[b.world||'earth'];
 rows.forEach(r=>{r.twr0=r.thrust/(r.m0*W0.g);r.dv=Math.round(r.dv*10)/10;});
 return {stages:rows,totalDv:rows.reduce((s,r)=>s+r.dv,0)};
}
function idealDeltaV(b){
 const f=newFlight(b); let dv=0,n=0;
 while(n++<400000){
  let F=0;
  if(f.core.prop>0) F+=f.core.thrust;
  for(const bo of f.boosters) if(bo.attached&&bo.prop>0) F+=bo.thrust;
  if(F<=0) break;
  dv+=F/fmass(f)*DT;
  if(f.core.prop>0) f.core.prop=Math.max(0,f.core.prop-f.core.thrust/(f.core.isp*G0)*DT);
  for(const bo of f.boosters){ if(bo.attached&&bo.prop>0){ bo.prop=Math.max(0,bo.prop-bo.thrust/(bo.isp*G0)*DT); if(bo.prop<=0) bo.attached=false; } }
 }
 return dv;
}
/* Engineering report computed from the assembled vehicle itself, not from a planning estimate.
   dryMass + propMass must equal evalBuild's mass (mass-conservation check). */
function vehicleReport(b){
 const d=evalBuild(b); let dryMass=0,propMass=0,payloadMass=0;
 for(const p of PARTS){ const n=count(b,p.id); if(!n) continue; const mm=matFor(b,p);
  dryMass+=n*p.dry*mm.m; propMass+=n*p.prop; if(p.payload) payloadMass+=n*p.dry; }
 const wetMass=dryMass+propMass;
 return {dryMass,propMass,payloadMass,wetMass,massMargin:LIM.mass-wetMass,
  idealDv:Math.round(idealDeltaV(b)),twr:d.twr,thrust:d.thrust,cost:d.cost,power:d.power,
  payloadFraction:wetMass>0?payloadMass/wetMass:0,d};
}
/* Transparent constraint report for the assembled vehicle. Every row states the measured value,
   the threshold, the margin, a plain explanation of where the number comes from, and the smallest
   single change that would clear it. Nothing here is hardcoded: all of it is derived from evalBuild.
   Units are fixed per row so the UI never has to guess. */
function gateReport(b){
 const d=evalBuild(b), G=d.gates, W=WORLDS[b.world||'earth'], rows=[];
 const usd=v=>'$'+Math.round(v).toLocaleString('en-US');
 const needThrust=Math.max(0,(LIM.twr-d.twr)*d.mass*W.g), shedMass=Math.max(0,d.mass-d.thrust/(LIM.twr*W.g));
 rows.push({id:'twr',name:'Thrust-to-weight',unit:'x',value:d.twr,limit:LIM.twr,pass:G.twr.pass,
  margin:d.twr-LIM.twr,of:'liftoff',
  explain:'Thrust '+Math.round(d.thrust/1000)+' kN against '+Math.round(d.mass)+' kg at '+W.n.toLowerCase()+' gravity ('+W.g.toFixed(2)+' m/s\u00b2).',
  fix:G.twr.pass?'':(needThrust<=shedMass*W.g?Math.ceil(needThrust/1000)+' kN more thrust clears it, with the mass unchanged.':Math.ceil(shedMass)+' kg less liftoff mass clears it, with the thrust unchanged.')});
 rows.push({id:'budget',name:'Budget',unit:'USD',value:d.cost,limit:G.budget.limit,pass:G.budget.pass,
  margin:G.budget.limit-d.cost,of:'cost',rule:LIM.budget,competitive:d.cost<=LIM.budget,
  explain:'Hardware and crew cost '+usd(d.cost)+': parts, the structure material and $30k for every crew member above four.',
  fix:G.budget.pass?'':'Cut '+usd(d.cost-G.budget.limit)+' of parts or crew, or raise the mission budget.'});
 rows.push({id:'mass',name:'Pad mass',unit:'kg',value:d.mass,limit:LIM.mass,pass:G.mass.pass,
  margin:LIM.mass-d.mass,of:'mass',
  explain:'Dry structure, propellant and payload together weigh '+Math.round(d.mass)+' kg; the pad limit is '+LIM.mass+' kg.',
  fix:G.mass.pass?'':'Shed '+Math.ceil(d.mass-LIM.mass)+' kg: drop a payload, a booster or switch to a lighter structure material.'});
 rows.push({id:'power',name:'Net power',unit:'kW',value:d.power,limit:0,pass:G.power.pass,
  margin:d.power,of:'power',
  explain:'Generation minus payload draw leaves '+(d.power>=0?'+':'')+d.power.toFixed(1)+' kW; it has to stay above zero.',
  fix:G.power.pass?'':'Add at least '+Math.ceil(-d.power*10)/10+' kW of generation, for example one solar wing at +3 kW.'});
 rows.push({id:'struct',name:'Liftoff load',unit:'g',value:d.loadG,limit:d.limit,pass:G.struct.pass,
  margin:d.limit-d.loadG,of:'acceleration',
  explain:'Full thrust loads the stack at '+d.loadG.toFixed(2)+' g; '+MATS[b.mat].n+' holds '+d.limit.toFixed(1)+' g.',
  fix:G.struct.pass?'':'Throttle down, cut thrust or use a stronger structure material.'});
 return {world:W.n,rows:rows,allPass:rows.every(r=>r.pass),failing:rows.filter(r=>!r.pass).map(r=>r.id),d:d};
}
function clone(b){ return {counts:Object.assign({},b.counts),mat:b.mat,crew:b.crew,world:b.world||'earth',budget:b.budget||DEFAULT_BUDGET,comp:Object.assign({},b.comp||DEF_COMP)}; }
function boosterTotal(b){ return count(b,'booster-side')+count(b,'booster-heavy'); }
function canAdd(b,id){ const p=PBY[id]; if(p.fixed) return false; if(count(b,id)>=p.max) return false; if(p.booster&&boosterTotal(b)>=2) return false; return true; }
function efficiency(d,f){
 const mf=Math.min(1,(d.payload/d.mass)/.2);
 const ce=Math.max(0,1-d.cost/d.gates.budget.limit);
 const te=Math.max(0,1-d.days/45);
 const tw=d.loadG>=1.2&&d.loadG<=2.2?1:Math.max(0,1-Math.abs(d.loadG-1.7)/1.5);
 const pu=d.power>0?1:0;
 return Math.round(100*(.3*mf+.25*ce+.2*te+.15*tw+.1*pu));
}
const FAIL_TXT=g=>({TWR:'Not enough thrust',BUDGET:'Over budget',MASS:'Over mass limit',POWER:'Power deficit',STRUCT:'Structure overloaded',DELTAV:'Not enough delta-v'}[g]);
function failures(b){ const f=runHeadless(b); const d=f.d; const list=[]; for(const k in d.gates) if(!d.gates[k].pass) list.push(k);
 if(!list.length&&f.outcome==='SUBORBITAL') list.push('DELTAV'); return {f,list,score:list.length}; }
function neighbors(b){
 const cands=[];
 for(const p of PARTS){ if(p.fixed) continue;
  if(canAdd(b,p.id)){ const c=clone(b); c.counts[p.id]=count(b,p.id)+1; cands.push({b:c,label:'Add '+p.name}); }
  if(count(b,p.id)>0){ const c=clone(b); c.counts[p.id]=count(b,p.id)-1; cands.push({b:c,label:'Remove '+p.name}); } }
 for(const k in MATS){ if(k!==b.mat){ const c=clone(b); c.mat=k; cands.push({b:c,label:'Switch structure to '+MATS[k].n}); } }
 if(b.crew<10){ const c=clone(b); c.crew++; cands.push({b:c,label:'Hire one more crew member'}); }
 if(b.crew>4){ const c=clone(b); c.crew--; cands.push({b:c,label:'Release one crew member'}); }
 return cands;
}
function advise(b){
 const base=failures(b); if(!base.list.length) return [];
 const out=[];
 for(const c of neighbors(b)){ const r=failures(c.b); const fixed=base.list.filter(x=>!r.list.includes(x)); const added=r.list.filter(x=>!base.list.includes(x));
  if(r.score<base.score||(r.score===base.score&&fixed.length&&!added.length)){ out.push({label:c.label,b:c.b,fixed,left:r.list,d:r.f.d,score:r.score,added}); } }
 out.sort((a,b)=>a.score-b.score||a.added.length-b.added.length||a.d.cost-b.d.cost);
 return out.slice(0,3);
}
function improve(b){
 const cur=failures(b); if(cur.list.length) return [];
 const e0=efficiency(cur.f.d); const out=[];
 for(const c of neighbors(b)){ const r=failures(c.b); if(r.list.length) continue; const e=efficiency(r.f.d); if(e>e0) out.push({label:c.label,b:c.b,d:r.f.d,eff:e,gain:e-e0}); }
 out.sort((a,b)=>b.gain-a.gain); return out.slice(0,3);
}
const EXAMPLES={
 A:{name:'A · Underpowered',counts:{radar:1,spectrometer:1,'solar-wing':1},mat:'al-standard',crew:4},
 B:{name:'B · Clean orbit',counts:{camera:1,'solar-wing':1,'booster-side':1},mat:'al-standard',crew:4},
 C:{name:'C · Heavy hauler',counts:{'booster-heavy':2,radar:1,spectrometer:1,'solar-wing':1,rtg:1},mat:'al-lithium',crew:4}
};
if(typeof module!=='undefined') module.exports={suitAll,LIM,G0,TARGET_ALT,DT,recommend,DESTS,PURPS,FUELS,PROPS,suitability,blend,setCustom,USES,WORLD_TIP,CONST,DEF_COMP,DEFAULT_BUDGET,WORLDS,improve,neighbors,evalBuild,runHeadless,REL_RATES,SATURN_S_IC,referenceFlight,validateAgainstFlight,tornado,sweep2D,sweepCell,tradeStudy,tradeCandidates,tradePoint,tradeFront,SWEEP_PARAMS,transferPlan,transferCheck,missionTimeline,deltaVBudget,orbitFromState,stageBudget,pressureFraction,engineScale,SL_FRAC,dragFactor,MACH_DRAG,Q_LIMIT_PA,atmosphere,windShape,monteCarlo,MC_SIGMA,optimizeDesign,advise,EXAMPLES,MATS,userMaterial,validateUserMaterial,PARTS,efficiency,failures,newFlight,stepFlight,idealDeltaV,vehicleReport,gateReport,COMPETITION,DRAG_CDA,twrOf,deltaVIdeal,massFlow,gravityAt,netPower,validationReport,MODEL_ASSUMPTIONS,missionReport,reportHTML,count,PITCH_PROGRAMS,pitchAt,pitchKey};
