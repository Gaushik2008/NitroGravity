/* Mission Control AI bridge.
   build.js splices this file into the end of the app.js closure, so it can reach the live build,
   setBuild, launch and friends without changing app.js. It exposes window.__ngBridge. */
window.__ngBridge=(function(){
 const wait=ms=>new Promise(r=>setTimeout(r,ms));
 function prep(){
  if(mode!=='build')backToBuild();
  closeDeb();
  if(view!=='build')setView('build');
 }
 // Assemble a design on the pad one part at a time so the 3D rocket visibly builds, one undo step per change.
 async function applyDesign(target,opts){
  prep();
  const delay=opts&&opts.delay!=null?opts.delay:260;
  const ids=new Set([...Object.keys(build.counts),...Object.keys(target.counts)]);
  const step=async(mut,added,msg)=>{const nb=clone(build);mut(nb);setBuild(nb,added,msg);if(delay)await wait(delay);};
  for(const id of ids){
   const p=PBY[id];if(!p||p.fixed)continue;
   while((build.counts[id]||0)>(target.counts[id]||0))
    await step(nb=>{nb.counts[id]--;if(!nb.counts[id])delete nb.counts[id];},null,'Agent removed '+p.name);
  }
  for(const id of ids){
   const p=PBY[id];if(!p||p.fixed)continue;
   while((build.counts[id]||0)<(target.counts[id]||0)){
    if(!canAdd(build,id))break;
    await step(nb=>{nb.counts[id]=(nb.counts[id]||0)+1;},id,'Agent added '+p.name);
   }
  }
  if(build.mat!==target.mat)await step(nb=>{nb.mat=target.mat;},null,'Agent set structure to '+(MATS[target.mat]?MATS[target.mat].n:target.mat));
  if(build.crew!==target.crew)await step(nb=>{nb.crew=target.crew;},null,'Agent set crew to '+target.crew);
  return clone(build);
 }
 // Fly the rocket on the pad and resolve when the physics engine says the flight is over.
 // It resolves on the simulator's terminal phase, not on the rendered mode: a tab whose
 // animation frames are suspended still completes the flight, and that must not look like a
 // timeout. The visual state travels with the result so a report can say what was drawn.
 function visualState(){
  const s=window.__ngFlight&&window.__ngFlight.status;
  if(!s)return null;
  return {rendered:s.visual.drawn>0,frames:s.visual.drawn,converged:s.visual.converged,
   hidden_frames:s.visual.hiddenFrames,lag_km:s.visual.lagKm,physics_at:s.visual.physicsAt,visual_at:s.visual.visualAt};
 }
 function launchAndWait(opts){
  return new Promise(resolve=>{
   prep();
   speed=(opts&&opts.speed)||6;
   launch();
   if(mode==='build'){resolve({outcome:'NOT_LAUNCHED',physics_complete:false,visual:visualState()});return;}
   const t0=performance.now();
   const limit=(opts&&opts.timeout)||300000;
   const iv=setInterval(()=>{
    const over=!!fl&&!!fl.outcome&&(fl.phase==='done'||fl.phase==='crash'||fl.phase==='breakup');
    if(over){
     clearInterval(iv);
     resolve({outcome:fl.outcome,apogee_km:Math.round(fl.maxY/100)/10,flight_time_s:Math.round(fl.t),
      max_q_kpa:typeof fl.maxQ==='number'?Math.round(fl.maxQ/100)/10:null,
      events:fl.events.slice(0,14).map(e=>({t:Math.round(e.t),s:e.s})),
      physics_complete:true,visual:visualState()});
    }else if(performance.now()-t0>limit){
     clearInterval(iv);
     resolve({outcome:'TIMEOUT',physics_complete:false,visual:visualState(),
      note:'The physics engine did not finish within '+Math.round(limit/1000)+' s'+(fl?' (phase '+fl.phase+')':'')+', so no flight result is claimed.'});
    }
   },250);
  });
 }
 return {
  applyDesign,launchAndWait,
  getFlight:()=>window.__ngFlight?window.__ngFlight.status:null,
  getBudget:()=>build.budget,
  setBudget:v=>setBudget(v),
  getBuild:()=>clone(build),
  getMode:()=>mode,
  showBuild:()=>{prep();}
 };
})();
