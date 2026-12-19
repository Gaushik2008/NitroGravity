// /api/model: availability, input validation, response sanitising, rate limiting. The upstream provider is mocked.
const assert=require('assert');
process.env.NODE_ENV='test';
let n=0,bad=0;const t=async(name,fn)=>{try{await fn();n++;console.log('ok   '+name);}catch(e){bad++;console.log('FAIL '+name+'\n     '+e.message);}};
const fresh=()=>{delete require.cache[require.resolve('../api/model.js')];return require('../api/model.js');};
const call=async(h,{method='POST',body,ip='1.1.1.1'}={})=>{let code=200,out;const res={setHeader(){},status(c){code=c;return res;},json(o){out=o;return res;}};
 await h({method,body,headers:{'x-forwarded-for':ip}},res);return{status:code,body:out};};
const good=(parts)=>({ok:true,status:200,json:async()=>({usage:{total_tokens:5},choices:[{message:{content:JSON.stringify({name:'Probe',description:'d',parts})}}]})});
const parts=[{shape:'box',size:[1,1,1],position:[0,0,0]},{shape:'cone',size:[1,2,1],position:[0,1,0]}];
(async()=>{
 delete process.env.NVIDIA_API_KEY;delete process.env.Nvidia_key;delete process.env.NVIDIA_KEY;delete process.env.LLM_API_KEY;
 await t('GET reports unavailable without a key and never returns a key',async()=>{const r=await call(fresh(),{method:'GET'});assert.strictEqual(r.body.available,false);assert.ok(!JSON.stringify(r.body).includes('nvapi'));});
 await t('POST without a key is 503',async()=>{const r=await call(fresh(),{body:{prompt:'a small rover with six wheels'}});assert.strictEqual(r.status,503);});
 await t('model route fails closed when shared rate-limit storage is absent',async()=>{process.env.NVIDIA_API_KEY='nvapi-test-not-real';const prev=process.env.NODE_ENV;process.env.NODE_ENV='production';delete process.env.UPSTASH_REDIS_REST_URL;delete process.env.UPSTASH_REDIS_REST_TOKEN;const r=await call(fresh(),{body:{prompt:'a detailed launch tower'}});assert.strictEqual(r.status,503);assert.strictEqual(r.body.error,'shared_rate_limit_unconfigured');process.env.NODE_ENV=prev;});
 process.env.NVIDIA_API_KEY='nvapi-test-not-real';
 await t('wrong method is 405',async()=>{assert.strictEqual((await call(fresh(),{method:'PUT'})).status,405);});
 await t('too-short prompt is 400 and never reaches the provider',async()=>{let hit=0;global.fetch=async()=>{hit++;return good(parts);};const r=await call(fresh(),{body:{prompt:'hi'}});assert.strictEqual(r.status,400);assert.strictEqual(hit,0);});
 await t('missing body is 400, not a crash',async()=>{assert.strictEqual((await call(fresh(),{body:undefined})).status,400);});
 await t('valid model is accepted and numbers are clamped',async()=>{global.fetch=async()=>good([{shape:'box',size:[999,-5,1],position:[0,0,0]},{shape:'bogus',size:[1,1,1],position:[0,0,0]}]);
  const r=await call(fresh(),{body:{prompt:'a launch tower with a gantry'}});assert.strictEqual(r.status,200);assert.ok(r.body.model.parts.every(p=>p.size.every(v=>v>=.08&&v<=12)));assert.strictEqual(r.body.model.parts[1].shape,'box');});
 await t('invalid JSON from the provider is a clear 502',async()=>{global.fetch=async()=>({ok:true,status:200,json:async()=>({choices:[{message:{content:'{not json}'}}]})});assert.strictEqual((await call(fresh(),{body:{prompt:'a launch tower with a gantry'}})).body.error,'invalid_model_json');});
 await t('provider 429 is reported as upstream_rate_limited',async()=>{global.fetch=async()=>({ok:false,status:429});const r=await call(fresh(),{body:{prompt:'a launch tower with a gantry'}});assert.strictEqual(r.status,429);assert.strictEqual(r.body.error,'upstream_rate_limited');});
 await t('one model with fewer than two parts is rejected',async()=>{global.fetch=async()=>good([parts[0]]);assert.strictEqual((await call(fresh(),{body:{prompt:'a launch tower with a gantry'}})).body.error,'model_too_simple');});
 await t('per-IP rate limit blocks after 20 requests, other IPs unaffected',async()=>{global.fetch=async()=>good(parts);const h=fresh();let last;for(let i=0;i<21;i++)last=await call(h,{body:{prompt:'a launch tower with a gantry'},ip:'9.9.9.9'});
  assert.strictEqual(last.status,429);assert.strictEqual(last.body.error,'rate_limited');assert.strictEqual((await call(h,{body:{prompt:'a launch tower with a gantry'},ip:'8.8.8.8'})).status,200);});
 console.log(bad?bad+' failed':n+' checks passed');process.exit(bad?1:0);})();
