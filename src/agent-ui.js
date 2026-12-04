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
 let ctl=null, llmInfo=null;

 const el=(tag,cls,text)=>{const e=document.createElement(tag);if(cls)e.className=cls;if(text!=null)e.textContent=text;return e;};
 const trace=$('#ag-trace'), body=$('#agBody');
 const scroll=()=>{body.scrollTop=body.scrollHeight;};

 function openPanel(){
  const pk=$('#peek'); if(pk)pk.hidden=true;
  $('#agent').hidden=false; $('#nv-agent').setAttribute('aria-pressed','true');
  if(!$('#ag-brief').value)$('#ag-brief').focus();
  if(llmInfo===null)health();
 }
 function closePanel(){$('#agent').hidden=true;$('#nv-agent').setAttribute('aria-pressed','false');}
 async function health(){
  llmInfo=false;
  try{const r=await fetch('/api/agent',{cache:'no-store'});const j=await r.json();llmInfo=j&&j.llm?j:false;}catch(e){llmInfo=false;}
  meta();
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
  }else if(e.type==='aborted'){add('sys','Stopped.');}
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
  researchMission:async query=>{
   const r=await fetch('/api/research',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({query})});
   let j=null;try{j=await r.json();}catch(e){}
   if(!r.ok||!j||!j.ok)throw new Error((j&&j.message)|| (j&&j.error)||('olostep_http_'+r.status));
   return j;
  }
 };
 // Offline mode must not touch the network: it gets no research tool at all, and says so.
 const ioFor=()=>$('#ag-offline').checked?Object.assign({},io,{researchMission:null}):io;

 function setBusy(b){
  $('#ag-go').disabled=b;$('#ag-stop').hidden=!b;$('#ag-brief').disabled=b;$('#ag-offline').disabled=b;
  $('#ag-go').textContent=b?'Running…':'Run agent';
 }
 function finish(text,sub){
  $('#ag-rtext').textContent=text;$('#ag-rsub').textContent=sub||'';$('#ag-report').hidden=false;scroll();
 }

 async function run(){
  if(ctl)return;
  const brief=($('#ag-brief').value.trim())||EXAMPLES[0];
  if(!$('#ag-brief').value.trim())$('#ag-brief').value=brief;
  ctl=new AbortController();const signal=ctl.signal;
  trace.textContent='';byId.clear();$('#ag-report').hidden=true;setBusy(true);
  B.showBuild();
  let engine='LLM',steps=0,tokens=0,model='',finalText='',tools=Core.makeTools(S,ioFor());
  const emitKeep=e=>{if(e.type==='final'){finalText=e.text;return;}if(e.type==='call')steps++;render(tools,e);};
  try{
   const useLLM=!$('#ag-offline').checked&&llmInfo!==false;
   if(useLLM){
    try{
     meta('thinking');
     const r=await Core.runAgent({brief,llm:llmCall(signal),tools,emit:emitKeep,signal});
     tokens=r.tokens||0;model=r.model||'';
    }catch(err){
     if(signal.aborted)throw err;
     if(tools.state.launched){finalText='The LLM connection dropped after launch ('+err.message+'). The flight result is above.';}
     else{
      add('sys','LLM unavailable ('+err.message+'). Switching to the local solver.');
      engine='Local solver';tools=Core.makeTools(S,ioFor());steps=0;
      await Core.runAutopilot({brief,tools,S,emit:emitKeep,signal,pace:450});
     }
    }
   }else{
    engine='Local solver';
    await Core.runAutopilot({brief,tools,S,emit:emitKeep,signal,pace:450});
   }
   if(!signal.aborted)finish(finalText||'No report.',engine+' · '+steps+' tool calls'+(tokens?' · '+tokens+' tokens':'')+(model?' · '+model:''));
  }catch(err){
   if(!signal.aborted){add('sys','The run failed: '+(err&&err.message?err.message:err));}
  }finally{ctl=null;setBusy(false);meta();}
 }

 function mount(){
  const nav=$('#nav nav'),mute=$('#mute');
  const b=el('button');b.id='nv-agent';b.dataset.ag='toggle';b.setAttribute('aria-pressed','false');b.title='Mission Control AI';
  b.appendChild(document.createTextNode('AI'));b.appendChild(el('span','lg',' agent'));
  nav.insertBefore(b,mute);
  const row=$('.cta-row');
  if(row){const c=el('button','cta ghost','Ask Mission Control AI');c.dataset.ag='open';row.appendChild(c);}
  const ex=$('#ag-ex');
  EXAMPLES.forEach(t=>{const x=el('button',null,t);x.type='button';x.dataset.agEx=t;ex.appendChild(x);});
  meta();
 }

 document.addEventListener('click',e=>{
  const t=e.target.closest('[data-ag],[data-ag-ex],[data-pk]');if(!t)return;
  if(t.dataset.agEx){$('#ag-brief').value=t.dataset.agEx;$('#ag-brief').focus();return;}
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
