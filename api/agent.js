/* Vercel serverless function: thin, locked-down proxy to an OpenAI-compatible chat model.
   Keeps the API key on the server. The browser cannot choose the model or the upstream URL.
   Env: NVIDIA_API_KEY (also accepts Nvidia_key, NVIDIA_KEY, LLM_API_KEY) required. Optional: NG_LLM_MODEL, LLM_BASE_URL, NG_LLM_THINKING=1. */
const BASE = (process.env.LLM_BASE_URL || 'https://integrate.api.nvidia.com/v1').replace(/\/+$/, '');
const MODEL = process.env.NG_LLM_MODEL || 'nvidia/nemotron-3-ultra-550b-a55b';
const KEY = () => process.env.NVIDIA_API_KEY || process.env.Nvidia_key || process.env.NVIDIA_KEY || process.env.LLM_API_KEY || '';
/* A tool call that gets cut off mid-JSON cannot be parsed, so the reply budget must cover
   reasoning plus the call. 2,048 tokens is the measured ceiling for one tool-calling turn. */
const MAX_TOKENS = Math.min(4096, Math.max(512, Number(process.env.NG_LLM_MAX_TOKENS) || 2048));
const ROLES = new Set(['system', 'user', 'assistant', 'tool']);
const hits = new Map(); // best-effort per-instance rate limit
const LIMIT = 60, WINDOW = 10 * 60 * 1000;

function limited(ip) {
  const now = Date.now(), arr = (hits.get(ip) || []).filter(t => now - t < WINDOW);
  arr.push(now); hits.set(ip, arr);
  if (hits.size > 500) for (const [k, v] of hits) if (!v.some(t => now - t < WINDOW)) hits.delete(k);
  return arr.length > LIMIT;
}

function clean(body) {
  if (!body || !Array.isArray(body.messages) || body.messages.length < 1 || body.messages.length > 60) return null;
  const messages = [];
  for (const m of body.messages) {
    if (!m || !ROLES.has(m.role)) return null;
    const o = { role: m.role };
    if (m.content != null) o.content = String(m.content).slice(0, 12000);
    else if (m.role !== 'assistant') o.content = '';
    if (m.role === 'assistant' && Array.isArray(m.tool_calls)) {
      o.tool_calls = m.tool_calls.slice(0, 8).map(c => ({ id: String(c.id || '').slice(0, 64), type: 'function', function: { name: String((c.function || {}).name || '').slice(0, 64), arguments: String((c.function || {}).arguments || '{}').slice(0, 4000) } }));
    }
    if (m.role === 'tool') o.tool_call_id = String(m.tool_call_id || '').slice(0, 64);
    messages.push(o);
  }
  let tools;
  if (Array.isArray(body.tools) && body.tools.length) {
    if (body.tools.length > 12) return null;
    tools = body.tools.map(t => (t && t.type === 'function' && t.function && /^[a-z_]{1,40}$/.test(t.function.name)) ? { type: 'function', function: { name: t.function.name, description: String(t.function.description || '').slice(0, 600), parameters: t.function.parameters || { type: 'object', properties: {} } } } : null);
    if (tools.some(x => !x)) return null;
  }
  return { messages, tools };
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET') return res.status(200).json({ ok: true, llm: !!KEY(), model: KEY() ? MODEL : null });
  if (req.method !== 'POST') return res.status(405).json({ error: 'method_not_allowed' });
  if (!KEY()) return res.status(503).json({ error: 'no_api_key' });
  const ip = String((req.headers['x-forwarded-for'] || '').split(',')[0] || 'local').trim();
  if (limited(ip)) return res.status(429).json({ error: 'rate_limited' });
  const c = clean(req.body && typeof req.body === 'object' ? req.body : null);
  if (!c) return res.status(400).json({ error: 'bad_request' });

  const payload = { model: MODEL, messages: c.messages, temperature: 0.2, top_p: 0.9, max_tokens: MAX_TOKENS };
  if (c.tools) { payload.tools = c.tools; payload.tool_choice = 'auto'; }
  const call = async extra => {
    const ac = new AbortController(), timer = setTimeout(() => ac.abort(), 50000);
    try {
      return await fetch(BASE + '/chat/completions', {
        method: 'POST', signal: ac.signal,
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + KEY() },
        body: JSON.stringify(Object.assign({}, payload, extra))
      });
    } finally { clearTimeout(timer); }
  };
  try {
    const think = process.env.NG_LLM_THINKING === '1';
    let r = await call({ chat_template_kwargs: { enable_thinking: think } });
    if (r.status === 400) r = await call({}); // upstream may not accept the template flag
    if (!r.ok) return res.status(502).json({ error: r.status === 401 ? 'upstream_unauthorized' : r.status === 429 ? 'upstream_rate_limited' : 'upstream_' + r.status, upstream_status: r.status });
    const j = await r.json();
    const m = j && j.choices && j.choices[0] && j.choices[0].message;
    if (!m) return res.status(502).json({ error: 'upstream_empty' });
    const choice = j.choices[0];
    return res.status(200).json({
      message: { role: 'assistant', content: m.content == null ? null : m.content, tool_calls: m.tool_calls || undefined },
      finish_reason: choice.finish_reason || null,
      usage: j.usage || null,
      model: j.model || MODEL
    });
  } catch (e) {
    return res.status(504).json({ error: e && e.name === 'AbortError' ? 'timeout' : 'upstream_failed' });
  }
};
