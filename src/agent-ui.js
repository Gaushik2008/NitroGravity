/* Mission Control AI: browser controller. Wires the panel to the agent core, the /api/agent proxy and the live app. */
(function(){
 const Core=window.NGAgentCore, B=window.__ngBridge;
 const $=s=>document.querySelector(s);
 if(!Core||!B||!$('#agent'))return;
 const S={PARTS,MATS,DEF_COMP,DEFAULT_BUDGET,runHeadless,failures,advise,improve,efficiency};
 const EXAMPLES=[
  'Put a weather camera in orbit as cheaply as possible',
  'Radar and spectrometer science mission to orbit, budget $1M',
  'Heavy radar mapper to orbit, budget $1.2M, fastest build'
 ];
 let ctl=null, llmInfo=null, llmProbe=null;

 const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e;};
 const trace=$('#ag-trace'), body=$('#agBody');
 const scroll=()=>{body.scrollTop=body.scrollHeight;};
 // One brief at a time: choosing an example or starting a run replaces the field, never appends.
 function setBrief(text){
  const ta=$('#ag-brief');if(!ta)return '';
  ta.value=String(text==null?'':text).replace(/\s+/g,' ').trim().slice(0,400);
  return ta.value;
 }

 function openPanel(){
  const pk=$('#peek'); if(pk)pk.hidden=true;
  $('#agent').hidden=false; press(true);
  if(!$('#ag-brief').value)$('#ag-brief').focus();
  if(llmInfo===null)health();
 }
 function closePanel(){$('#agent').hidden=true;press(false);}
 function press(v){document.querySelectorAll('[data-ag=toggle]').forEach(x=>x.setAttribute('aria-pressed',String(v)));}
 // The probe must not report "no model" while it is still in flight, or a run started during
 // the probe would silently drop to the local solver. Callers await the same promise.
 async function health(){
  if(llmProbe)return llmProbe;
  llmProbe=(async()=>{
   try{const r=await fetch('/api/agent',{cache:'no-store'});const j=await r.json();llmInfo=j&&j.llm?j:false;}
   catch(e){llmInfo=false;}
   meta();
   return llmInfo;
  })();
  return llmProbe;
 }
 function meta(extra){
  const m=$('#ag-meta');m.textContent='';
  const on=!!llmInfo&&!$('#ag-offline').checked;
  m.appendChild(el('span','dot '+(on?'on':'off')));
  const b=el('b',null,on?'LLM ready':'Local solver');
  m.appendChild(b);
  m.appendChild(document.createTextNode(on?' · '+llmInfo.model:(llmInfo===null?' · checking':' · works offline, no key needed')));
  if(extra)m.appendChild(document.createTextNode(' · '+extra));
 }

 function add(cls,text){const li=el('li',cls,text);trace.appendChild(li);scroll();return li;}
  const fmtArgs=a=>{try{const s=JSON.stringify(a);return s==='{}'?'':s.length>220?s.slice(0,220)+'…':s;}catch(e){return '';}};
 const byId=new Map();
 // Research links come from a third party: accept absolute http(s) only, never javascript: or data:.
 function safeUrl(raw){
  try{const u=new URL(String(raw||''));return u.protocol==='http:'||u.protocol==='https:'?u.href:'';}catch(e){return '';}
 }
 function renderResearchEvidence(li, result) {
  const links=(result.links||[]).map(l=>({title:String(l.title||''),description:String(l.description||''),url:safeUrl(l.url)})).filter(l=>l.url);
  if (!links.length) return;
  const panel = el('div', 'ag-evidence');
  const hdr = el('div', 'ag-evidence-hdr');
  hdr.appendChild(el('span', 'nm', 'Research evidence'));
  hdr.appendChild(el('span', 'cnt', links.length + ' sources'));
  panel.appendChild(hdr);
  const list = el('div', 'ag-evidence-list');
  links.forEach(link => {
    const item = el('div', 'ag-evidence-item');
    const title = el('a', 'ag-evidence-title', link.title || link.url);
    title.href = link.url;
    title.target = '_blank';
    title.rel = 'noopener noreferrer';
    item.appendChild(title);
    if (link.description) {
      const desc = el('div', 'ag-evidence-desc', link.description.slice(0, 300));
      item.appendChild(desc);
    }
    const meta = el('div', 'ag-evidence-meta');
    meta.appendChild(el('span', 'ag-evidence-domain', new URL(link.url).hostname.replace(/^www\./, '')));
    list.appendChild(item);
  });
  panel.appendChild(list);
  // The proxy runs link discovery only: it never scrapes these pages. Say so, so a title and a
  // snippet are never read as an extracted, reviewed document.
  panel.appendChild(el('div', 'ag-evidence-meta', 'Link discovery only: titles, snippets and URLs from the search provider. Page text is not extracted or summarised here.'));
  li.appendChild(panel);
 }
 function render(tools,e){
  if(e.type==='think'){add('think',e.text);}
  else if(e.type==='call'){
   const li=el('li','call');li.appendChild(el('span','nm run',e.name));
   const a=fmtArgs(e.args);if(a)li.appendChild(el('div','args',a));
   byId.set(e.id,li);trace.appendChild(li);scroll();
  }else if(e.type==='result'){
   const li=byId.get(e.id)||add('call'),nm=li.querySelector('.nm');if(nm)nm.classList.remove('run');
   const d=tools.describe(e.name,e.result);
   if(d.text)li.appendChild(el('div','res'+(e.result&&e.result.error?' err':''),d.text));
   if(e.name === 'research_mission' && e.result && e.result.links) {
     renderResearchEvidence(li, e.result);
   }
   if(d.chips.length){const c=el('div','ag-chips');d.chips.forEach(x=>c.appendChild(el('span',x.k,x.t)));li.appendChild(c);}
   scroll();
  }else if(e.type==='phase'){add('sys','Stage '+e.phase.toUpperCase());}
  else if(e.type==='kernel'){add('sys',e.text);}
  else if(e.type==='aborted'){add('sys','Stopped.');}
 }

 function statsLine(st){
  if(!st)return '';
  const bits=[];
  if(st.model)bits.push(st.model);
  bits.push(st.tool_calls+' tool calls');
  if(st.requests)bits.push(st.requests+' model requests');
  if(st.research_requests)bits.push(st.research_requests+' research request'+(st.research_requests===1?'':'s'));
  if(st.prompt_tokens||st.completion_tokens)bits.push(st.prompt_tokens.toLocaleString('en-US')+' in / '+st.completion_tokens.toLocaleString('en-US')+' out');
  if(st.total_tokens)bits.push(st.total_tokens.toLocaleString('en-US')+' tokens');
  if(st.duration_ms)bits.push((st.duration_ms/1000).toFixed(1)+' s');
  if(st.stage)bits.push('stage '+String(st.stage).toUpperCase());
  return bits.join(' · ');
 }
 // Research evidence survives into the report even when the model forgets to cite it.
 function renderSources(urls){
  const box=$('#ag-src');if(!box)return;
  box.textContent='';box.hidden=!urls.length;
  if(!urls.length)return;
  box.appendChild(el('div','ag-src-h','Research sources used'));
  const list=el('div','ag-src-list');
  urls.slice(0,5).forEach(u=>{
   const a=el('a',null,u);a.href=u;a.target='_blank';a.rel='noopener noreferrer';list.appendChild(a);
  });
  box.appendChild(list);
 }

 function llmCall(signal){
  return async(messages,tools)=>{
   const r=await fetch('/api/agent',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({messages,tools}),signal});
   let j=null;try{j=await r.json();}catch(e){}
   if(!r.ok||!j||!j.message)throw new Error((j&&j.error)||('http_'+r.status));
   return j;
  };
 }
 const io={
  getBudget:()=>B.getBudget(),
  setBudget:v=>B.setBudget(v),
  applyDesign:b=>B.applyDesign(b),
  launch:()=>B.launchAndWait({speed:6}),
  // Bounded client wait: the proxy keeps its own budget, and a stuck request must surface as
  // a research error rather than freezing the run.
  researchMission:async query=>{
   const ac=new AbortController(),timer=setTimeout(()=>ac.abort(),40000);
   try{
    const r=await fetch('/api/research',{method:'POST',signal:ac.signal,headers:{'Content-Type':'application/json'},body:JSON.stringify({query})});
    let j=null;try{j=await r.json();}catch(e){}
    if(!r.ok||!j||!j.ok)throw new Error((j&&j.message)||(j&&j.error)||('olostep_http_'+r.status));
    return j;
   }catch(e){
    throw new Error(e&&e.name==='AbortError'?'olostep_timeout':(e&&e.message)||'olostep_failed');
   }finally{clearTimeout(timer);}
  }
 };
 // Offline mode must not touch the network: it gets no research tool at all, and says so.
 const ioFor=()=>$('#ag-offline').checked?Object.assign({},io,{researchMission:null}):io;

 function setBusy(b){
  $('#ag-go').disabled=b;$('#ag-stop').hidden=!b;$('#ag-brief').disabled=b;$('#ag-offline').disabled=b;
  $('#ag-go').textContent=b?'Running…':'Run agent';
 }
 // Physics completion and visual completion are reported separately: a flight can be verified
 // by the simulator even when no frame was ever drawn (hidden tab).
 function flightLine(tools){
  const f=tools.state.flight;
  if(!f)return '';
  const v=f.visual||null;
  const bits=['flight '+String(f.outcome||'unknown')];
  if(f.verified===false)bits.push('not verified');
  if(v)bits.push(v.rendered?'rendered '+v.frames+' frames'+(v.converged?' · picture converged':''):'no frames drawn');
  return ' · '+bits.join(' · ');
 }
 function finish(text,sub,ok){
  const rp=$('#ag-report');rp.classList.toggle('ok',ok===true);rp.classList.toggle('fail',ok===false);
  $('#ag-rtext').textContent=text;$('#ag-rsub').textContent=sub||'';$('#ag-report').hidden=false;scroll();
 }

 async function run(){
  if(ctl)return;
  // Snapshot exactly one brief for this run and put that same text back in the field.
  const brief=setBrief($('#ag-brief').value.trim()||EXAMPLES[0])||EXAMPLES[0];
  ctl=new AbortController();const signal=ctl.signal;
  trace.textContent='';byId.clear();$('#ag-report').hidden=true;renderSources([]);setBusy(true);
  B.showBuild();
  // Run must not start before the readiness probe has answered, or it silently loses the LLM.
  if(llmInfo===null&&!$('#ag-offline').checked)await health();
  if(signal.aborted){ctl=null;setBusy(false);return;}
  let engine='LLM',stats=null,finalText='',tools=Core.makeTools(S,ioFor());
  const emitKeep=e=>{
   if(e.type==='final'){finalText=e.text;return;}
   if(e.type==='stats'){stats=e.stats;return;}
   render(tools,e);
  };
  try{
   const useLLM=!$('#ag-offline').checked&&llmInfo!==false;
   if(useLLM){
    try{
     meta('thinking');
     const r=await Core.runAgent({brief,llm:llmCall(signal),tools,emit:emitKeep,signal});
     stats=r.stats||stats;
    }catch(err){
     if(signal.aborted)throw err;
     if(tools.state.launched){finalText='The LLM connection dropped after launch ('+err.message+'). The flight result is above.';}
     else{
      add('sys','LLM unavailable ('+err.message+'). Switching to the local solver.');
      engine='Local solver';tools=Core.makeTools(S,ioFor());
      await Core.runAutopilot({brief,tools,S,emit:emitKeep,signal,pace:450});
     }
    }
   }else{
    engine='Local solver';
    await Core.runAutopilot({brief,tools,S,emit:emitKeep,signal,pace:450});
   }
   if(!signal.aborted){
    if(!tools.state.verified)add('sys','No verified flight this run, so no flight success is claimed.');
    renderSources(tools.researchUrls());
    finish(finalText||'No report.',engine+' · '+statsLine(stats)+flightLine(tools),tools.state.flight?String(tools.state.flight.outcome)==='ORBIT':null);
   }
  }catch(err){
   if(!signal.aborted){add('sys','The run failed: '+(err&&err.message?err.message:err));}
  }finally{ctl=null;setBusy(false);meta();}
 }

 function mount(){
  const ico='<svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 2l1.6 4.4L15 8l-4.4 1.6L9 14l-1.6-4.4L3 8l4.4-1.6z"/></svg>';
  const side=$('.sb-nav');
  if(side){const b=el('button');b.id='nv-agent';b.dataset.ag='toggle';b.setAttribute('aria-pressed','false');b.title='Agent Build';
   b.innerHTML=ico+'<span class="sb-lbl">Agent Build</span>';side.appendChild(b);}
  const mn=$('#mnav nav');
  if(mn){const m=el('button',null,'Agent');m.id='nv-agent-m';m.dataset.ag='toggle';m.setAttribute('aria-pressed','false');m.title='Agent Build';mn.insertBefore(m,mn.querySelector('.mute'));}
  const ex=$('#ag-ex');
  EXAMPLES.forEach(t=>{const x=el('button',null,t);x.type='button';x.dataset.agEx=t;ex.appendChild(x);});
  meta();
 }

 document.addEventListener('click',e=>{
  const t=e.target.closest('[data-ag],[data-ag-ex],[data-pk]');if(!t)return;
  if(t.dataset.agEx){setBrief(t.dataset.agEx);$('#ag-brief').focus();return;}
  if(t.dataset.pk==='open'){closePanel();return;}
  const a=t.dataset.ag;
  if(a==='toggle'){$('#agent').hidden?openPanel():closePanel();}
  else if(a==='open')openPanel();
  else if(a==='close')closePanel();
  else if(a==='run')run();
  else if(a==='stop'&&ctl)ctl.abort();
 });
 document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('#agent').hidden&&!ctl)closePanel();});
 $('#ag-offline').addEventListener('change',()=>meta());
 mount();
 window.__ngAgent={open:openPanel,close:closePanel,run};
})();
