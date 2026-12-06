/* AI procedural 3D model generator. Uses the existing server-side NVIDIA key; never exposes it to the browser. */
const BASE=(process.env.LLM_BASE_URL||'https://integrate.api.nvidia.com/v1').replace(/\/+$/,'');
const MODEL=process.env.NG_MODEL_STUDIO_MODEL||'nvidia/nemotron-3.5-lightning-30b-a3b';
const KEY=()=>process.env.NVIDIA_API_KEY||process.env.Nvidia_key||process.env.NVIDIA_KEY||process.env.LLM_API_KEY||'';
const clamp=(v,a,b)=>Math.max(a,Math.min(b,Number(v)||0));
/* Best-effort per-instance rate limit, same approach as /api/agent. Model generation is the heaviest call, so the cap is lower. */
const hits=new Map(),LIMIT=20,WINDOW=10*60*1000;
function limited(ip){const now=Date.now(),arr=(hits.get(ip)||[]).filter(t=>now-t<WINDOW);arr.push(now);hits.set(ip,arr);
 if(hits.size>500)for(const[k,v]of hits)if(!v.some(t=>now-t<WINDOW))hits.delete(k);return arr.length>LIMIT;}
module.exports=async(req,res)=>{
 res.setHeader('Cache-Control','no-store');
 if(req.method==='GET')return res.status(200).json({ok:true,available:!!KEY(),model:KEY()?MODEL:null});
 if(req.method!=='POST')return res.status(405).json({error:'method_not_allowed'});
 if(!KEY())return res.status(503).json({error:'no_api_key'});
 const ip=String((req.headers&&req.headers['x-forwarded-for']||'').split(',')[0]||'local').trim();
 if(limited(ip))return res.status(429).json({error:'rate_limited'});
 const prompt=String(req.body&&req.body.prompt||'').trim().slice(0,1000);
 if(prompt.length<5)return res.status(400).json({error:'prompt_too_short'});
 const system='You are a professional procedural 3D artist. Convert the user description into a detailed, coherent, multi-part 3D model recipe. Return ONLY valid JSON: {"name":"short name","description":"one sentence","parts":[{"shape":"box|cylinder|cone|sphere|torus","size":[x,y,z],"position":[x,y,z],"rotation":[x,y,z],"color":"#RRGGBB","material":"metal|matte|glass|emissive","detail":"short part label"}]}. Use 8 to 14 parts for detail. Coordinates and dimensions are in metres; keep each size between 0.08 and 12, positions within -10..10, and total model within roughly 20 units. Build recognisable silhouettes, layered structures, supports, joints, panels and small details. Avoid floating parts; orient objects coherently. Cylinders and cones have their long axis along Y. Torus is a ring in XY plane. Do not include code, URLs, external assets or markdown.';
 const ac=new AbortController(),timer=setTimeout(()=>ac.abort(),45000);
 try{
  const upstream=await fetch(BASE+'/chat/completions',{method:'POST',signal:ac.signal,headers:{'Content-Type':'application/json',Authorization:'Bearer '+KEY()},body:JSON.stringify({model:MODEL,messages:[{role:'system',content:system},{role:'user',content:prompt}],temperature:.25,top_p:.9,max_tokens:2400,chat_template_kwargs:{enable_thinking:false}})});
  if(!upstream.ok)return res.status(upstream.status===429?429:502).json({error:upstream.status===429?'upstream_rate_limited':'upstream_'+upstream.status});
  const data=await upstream.json(),message=data&&data.choices&&data.choices[0]&&data.choices[0].message||{},raw=message.content||message.reasoning_content||'';
  const match=String(raw).match(/\{[\s\S]*\}/);if(!match)return res.status(502).json({error:'invalid_model_response'});
  let model;try{model=JSON.parse(match[0]);}catch(_){return res.status(502).json({error:'invalid_model_json'});}
  if(!Array.isArray(model.parts))return res.status(502).json({error:'missing_model_parts'});
  model.parts=model.parts.slice(0,24).map(p=>({shape:['box','cylinder','cone','sphere','torus'].includes(p.shape)?p.shape:'box',size:Array.isArray(p.size)?p.size.slice(0,3).map(v=>clamp(v,.08,12)):[1,1,1],position:Array.isArray(p.position)?p.position.slice(0,3).map(v=>clamp(v,-10,10)):[0,0,0],rotation:Array.isArray(p.rotation)?p.rotation.slice(0,3).map(v=>clamp(v,-6.28,6.28)):[0,0,0],color:/^#[0-9a-fA-F]{6}$/.test(p.color)?p.color:'#9aa8bb',material:['metal','matte','glass','emissive'].includes(p.material)?p.material:'metal',detail:String(p.detail||'Component').slice(0,50)}));
  if(model.parts.length<2)return res.status(502).json({error:'model_too_simple'});
  return res.status(200).json({ok:true,model:{name:String(model.name||'Generated model').slice(0,80),description:String(model.description||'AI-generated procedural model').slice(0,180),parts:model.parts},usage:data.usage||null});
 }catch(e){return res.status(e&&e.name==='AbortError'?504:502).json({error:e&&e.name==='AbortError'?'model_generation_timeout':'model_generation_failed'});}
 finally{clearTimeout(timer);}
};