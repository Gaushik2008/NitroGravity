// Layered atmosphere and wind tests. Reference values: US Standard Atmosphere 1976 table, at geometric altitude.
const S=require('../src/sim.js');let ok=true;const t=(n,c,x)=>{console.log((c?'ok   ':'FAIL ')+n+(x?'  ('+x+')':''));if(!c)ok=false;};
const ref=[[0,1.2250,288.15],[10000,.41351,223.25],[20000,.088910,216.65],[30000,.018410,226.51],[50000,.0010269,270.65],[70000,8.2829e-5,219.58]];
ref.forEach(([z,rho,T])=>{const a=S.atmosphere(z);t('standard atmosphere at '+z/1000+' km',Math.abs(a.rho/rho-1)<.01&&Math.abs(a.T-T)<1.0,'rho '+a.rho.toExponential(3)+' vs '+rho+', T '+a.T.toFixed(1));});
t('density falls monotonically with altitude',(()=>{let p=Infinity;for(let z=0;z<=150000;z+=500){const r=S.atmosphere(z).rho;if(!(r<=p))return false;p=r;}return true;})());
t('no jump at the 86 km tail join',Math.abs(S.atmosphere(86001).rho/S.atmosphere(85999).rho-1)<.01);
t('speed of sound at sea level is about 340 m/s',Math.abs(S.atmosphere(0).a-340.3)<1);
t('wind shape peaks near the jet stream',S.windShape(11000)===1&&S.windShape(0)<S.windShape(11000)&&S.windShape(80000)<S.windShape(11000));
const B=S.EXAMPLES.B.build||S.EXAMPLES.B;
const calm=S.monteCarlo(B,{n:5,sigma:{thrust:0,isp:0,drag:0,mass:0,rho:0,wind:0}});
t('calm zero-spread Monte Carlo equals the nominal flight',Math.abs(calm.apogeeKm.mean-calm.nominal.apogeeKm)<1e-6);
const lo=S.newFlight(B,{thrust:1,isp:1,drag:1,mass:1,rho:1,wind:0}),hi=S.newFlight(B,{thrust:1,isp:1,drag:1,mass:1,rho:1,wind:40});
[lo,hi].forEach(f=>{let c=0;while(f.phase==='burn'&&c++<80000)S.stepFlight(f);});
t('a 40 m/s jet-stream wind raises max dynamic pressure',hi.maxQ>lo.maxQ,(lo.maxQ/1000).toFixed(1)+' to '+(hi.maxQ/1000).toFixed(1)+' kPa');
t('a 40 m/s wind lowers apogee (extra drag)',hi.maxY<lo.maxY);
const m=S.monteCarlo(B,{n:150,seed:3});
t('wind appears in the sensitivity ranking with a negative correlation',(()=>{const w=m.sens.find(x=>x.input==='wind');return w&&w.corr<0;})());
t('other worlds keep the simple exponential atmosphere',!S.WORLDS.moon.layered&&!S.WORLDS.mars.layered);
process.exit(ok?0:1);
