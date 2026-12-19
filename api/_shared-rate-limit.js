/* Shared, atomic rate limits for billable provider routes.
 * Configure UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN in Vercel.
 * Fail closed when the shared store is unavailable; local in-memory limits cannot
 * protect a serverless deployment because each instance has its own memory.
 */
const testHits = new Map();
function clientIp(headers) {
  headers = headers || {};
  const direct = String(headers['x-real-ip'] || headers['x-vercel-forwarded-for'] || '').split(',')[0].trim();
  if (direct) return direct.slice(0, 80);
  const forwarded = String(headers['x-forwarded-for'] || '').split(',').map(x => x.trim()).filter(Boolean);
  return (forwarded[forwarded.length - 1] || 'unknown').slice(0, 80);
}

async function allow(route, ip, limit, windowSeconds) {
  if (process.env.NODE_ENV === 'test') {
    const key = route + ':' + String(ip || 'unknown'), now = Date.now();
    const hits = (testHits.get(key) || []).filter(t => now - t < windowSeconds * 1000);
    hits.push(now); testHits.set(key, hits);
    return { ok: hits.length <= limit, configured: true, remaining: Math.max(0, limit - hits.length) };
  }
  const base = String(process.env.UPSTASH_REDIS_REST_URL || '').replace(/\/+$/, '');
  const token = process.env.UPSTASH_REDIS_REST_TOKEN || '';
  if (!base || !token) return { ok: false, configured: false };
  const key = 'ng:rl:' + route + ':' + String(ip || 'unknown').slice(0, 80);
  const script = "local n = redis.call('INCR', KEYS[1]); if n == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]); end; return n";
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const response = await fetch(base, {
      method: 'POST', signal: controller.signal,
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify(['EVAL', script, '1', key, String(windowSeconds)])
    });
    if (!response.ok) return { ok: false, configured: true, unavailable: true };
    const payload = await response.json();
    const count = Number(payload && payload.result);
    if (!Number.isFinite(count) || count < 1) return { ok: false, configured: true, unavailable: true };
    return { ok: count <= limit, configured: true, remaining: Math.max(0, limit - count) };
  } catch (_) {
    return { ok: false, configured: true, unavailable: true };
  } finally { clearTimeout(timer); }
}

module.exports = { allow, clientIp };
