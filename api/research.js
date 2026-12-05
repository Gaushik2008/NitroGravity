/* Olostep Search proxy. Keep OLOSTEP_API_KEY server-side.
 *
 * Search is deliberately links-only: Olostep's Search endpoint returns ranked URLs,
 * titles and descriptions. Inline scraping makes the search request wait on several
 * unrelated target websites and was causing 12-second request aborts. Source selection
 * happens here; page extraction can be a separate, explicitly bounded operation later.
 * At most one transient retry is allowed and the whole request stays inside Vercel's limit.
 */
const KEY = () => process.env.OLOSTEP_API_KEY || '';
const SEARCH_URL = 'https://api.olostep.com/v1/searches';

/* --- latency budget ------------------------------------------------------- */
const BUDGET_MS = 30000;        // whole request, well inside maxDuration 45000
const ATTEMPT_MS = 12000;       // one provider call
const MAX_ATTEMPTS = 2;         // one retry, never more
const BACKOFF_MS = 400;         // pause before the retry
const MIN_ATTEMPT_MS = 1500;    // do not start an attempt with less budget than this
const MAX_SOURCES = 5;

/* --- result cache --------------------------------------------------------- */
const MEMO_TTL_MS = 120000, MEMO_MAX = 40;
const memo = new Map();         // normalised query -> { at, payload }
const pending = new Map();      // normalised query -> in-flight job (shared, single provider call)

const sleep = ms => new Promise(r => setTimeout(r, ms));
const keyOf = query => String(query || '').toLowerCase().replace(/\s+/g, ' ').trim();

const hits = new Map();
const LIMIT = 30, WINDOW = 10 * 60 * 1000;
function limited(ip) {
  const now = Date.now(), recent = (hits.get(ip) || []).filter(t => now - t < WINDOW);
  recent.push(now); hits.set(ip, recent);
  if (hits.size > 1000) for (const [k, v] of hits) if (!v.some(t => now - t < WINDOW)) hits.delete(k);
  return recent.length > LIMIT;
}

/* Only absolute http(s) URLs are ever returned to the browser. */
function safeUrl(raw) {
  try {
    const u = new URL(String(raw || ''));
    return u.protocol === 'http:' || u.protocol === 'https:' ? u.href : '';
  } catch (e) { return ''; }
}

/* Authoritative space/science domains to prioritize in research. */
const AUTHORITATIVE_DOMAINS = [
  'nasa.gov', 'esa.int', 'isro.gov.in', 'jaxa.jp', 'cnsa.gov.cn', 'roscosmos.ru',
  'spacex.com', 'blueorigin.com', 'ulalaunch.com', 'rocketlabusa.com',
  'science.nasa.gov', 'solarsystem.nasa.gov', 'climate.nasa.gov',
  'earthobservatory.nasa.gov', 'exoplanets.nasa.gov',
  'eol.jsc.nasa.gov', 'ntrs.nasa.gov', 'techport.nasa.gov',
  'spaceref.com', 'space.com', 'spacenews.com', 'spacedaily.com',
  'arxiv.org', 'doi.org', 'sciencedirect.com', 'nature.com', 'science.org',
  'planetary.org', 'spacepolicyonline.com', 'nasaspaceflight.com',
  'everydayastronaut.com', 'theplanetarysociety.org'
];

/* One entry per page: drop tracking fragments, trailing slashes and the www prefix. */
function canonical(url) {
  try {
    const u = new URL(url);
    return (u.hostname.replace(/^www\./, '') + u.pathname.replace(/\/+$/, '')).toLowerCase();
  } catch (e) { return ''; }
}

function authorityScore(url) {
  let host = '';
  try { host = new URL(url).hostname.replace(/^www\./, '').toLowerCase(); } catch (e) { return 0; }
  for (let i = 0; i < AUTHORITATIVE_DOMAINS.length; i++) {
    const d = AUTHORITATIVE_DOMAINS[i];
    if (host === d || host.endsWith('.' + d)) return AUTHORITATIVE_DOMAINS.length - i;
  }
  return 0;
}

/* Prefer evidence that actually mentions the mission's subject over an unrelated hit. */
function relevanceScore(link, query) {
  const words = String(query).toLowerCase().split(/[^a-z0-9]+/).filter(w => w.length > 3);
  if (!words.length) return 0;
  const text = (String(link.title || '') + ' ' + String(link.description || '')).toLowerCase();
  let n = 0;
  for (const w of words) if (text.indexOf(w) >= 0) n++;
  return n;
}

/* Filter unsafe sources first, map once, then deduplicate by canonical URL, rank by
   relevance and authority, and only then cap: junk, duplicates and unrelated hits must
   not consume one of the 5 result slots. */
function rankLinks(rawLinks, query) {
  const seen = Object.create(null);
  const ranked = [];
  for (const x of rawLinks) {
    const url = safeUrl(x && x.url);
    if (!url) continue;
    const key = canonical(url);
    if (!key || seen[key]) continue;
    seen[key] = 1;
    const title = String(x.title || '').replace(/\s+/g, ' ').trim().slice(0, 240);
    const description = String(x.description || x.snippet || '').replace(/\s+/g, ' ').trim().slice(0, 700);
    const body = String(x.markdown_content || x.text_content || '').replace(/\s+/g, ' ').trim();
    ranked.push({
      title: title || new URL(url).hostname.replace(/^www\./, ''),
      url,
      description,
      excerpt: (description || body).slice(0, 320),
      content: body.slice(0, 1800),
      rank: authorityScore(url) * 2 + relevanceScore({ title, description }, query) * 3
    });
  }
  ranked.sort((a, b) => b.rank - a.rank);
  return ranked.slice(0, MAX_SOURCES).map(l => ({
    title: l.title, url: l.url, description: l.description, excerpt: l.excerpt, content: l.content
  }));
}

/* One provider call. Resolves to a classified outcome: never throws. */
async function callProvider(query, ms) {
  const started = Date.now();
  const ac = new AbortController(), timer = setTimeout(() => ac.abort(), ms);
  try {
    const upstream = await fetch(SEARCH_URL, {
      method: 'POST', signal: ac.signal,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + KEY() },
      /* Search-only avoids blocking discovery on scraping every result page. */
      body: JSON.stringify({ query, limit: MAX_SOURCES, fast_mode: true })
    });
    if (!upstream.ok) {
      const status = upstream.status;
      /* 5xx is worth one retry; a bad key, a bad request or a rate limit is not. */
      return {
        kind: 'http', status, elapsed_ms: Date.now() - started,
        error: status === 401 || status === 403 ? 'olostep_unauthorized'
          : status === 429 ? 'olostep_rate_limited'
          : 'olostep_upstream_' + status,
        retry: status >= 500
      };
    }
    let data;
    try { data = await upstream.json(); }
    catch (e) { return { kind: 'parse', error: 'olostep_failed', elapsed_ms: Date.now() - started, retry: false }; }
    return { kind: 'ok', data, elapsed_ms: Date.now() - started };
  } catch (e) {
    if (e && (e.name === 'AbortError' || e.name === 'TimeoutError')) return { kind: 'abort', error: 'olostep_timeout', elapsed_ms: Date.now() - started, retry: true };
    return { kind: 'network', error: 'olostep_failed', network_code: e && e.cause && /^[A-Z0-9_]{2,24}$/.test(String(e.cause.code || '')) ? String(e.cause.code) : undefined, elapsed_ms: Date.now() - started, retry: true };
  } finally { clearTimeout(timer); }
}

/* Search with a bounded budget, at most one transient retry, and partial-result reporting.
   Always resolves to { status, body } so the caller never sees an exception. */
async function research(query) {
  const t0 = Date.now();
  let attempts = 0, last = null;
  const attemptMs = [];
  while (attempts < MAX_ATTEMPTS) {
    const remaining = BUDGET_MS - (Date.now() - t0);
    if (remaining < MIN_ATTEMPT_MS) break;
    attempts++;
    last = await callProvider(query, Math.min(ATTEMPT_MS, remaining));
    attemptMs.push(last.elapsed_ms || 0);
    if (last.kind === 'ok' || !last.retry || attempts >= MAX_ATTEMPTS) break;
    const left = BUDGET_MS - (Date.now() - t0);
    if (left < BACKOFF_MS + MIN_ATTEMPT_MS) break;
    await sleep(BACKOFF_MS);
  }
  const retries = Math.max(0, attempts - 1);
  const timings = { total_ms: Date.now() - t0, attempts, retries, attempt_ms: attemptMs, budget_ms: BUDGET_MS, mode: 'links_only' };

  if (last && last.kind === 'ok') {
    const data = last.data, result = data && data.result ? data.result : {};
    const rawLinks = Array.isArray(result.links) ? result.links : [];
    const links = rankLinks(rawLinks, query);
    const partial = links.length < MAX_SOURCES;
    const body = {
      ok: true, provider: 'Olostep', search_id: data.id || null, links, count: links.length,
      partial, timings
    };
    if (partial) body.partial_reason = links.length ? 'fewer_sources' : 'no_usable_sources';
    if (!links.length) body.note = 'Olostep answered but returned no usable source; treat research as empty, not as evidence.';
    return { status: 200, body, cacheable: links.length > 0 };
  }
  if (!last) {
    return { status: 504, body: { error: 'olostep_timeout', attempts, timings, partial: false, message: 'The research budget was exhausted before an answer arrived.' } };
  }
  if (last.kind === 'abort') {
    return { status: 504, body: { error: 'olostep_timeout', failure_kind: last.kind, attempts, retries, timings, partial: false, message: 'Olostep did not answer within the time budget.' } };
  }
  if (last.kind === 'http') {
    return { status: 502, body: { error: last.error, upstream_status: last.status, attempts, retries, timings, partial: false } };
  }
  return { status: 502, body: { error: last.error || 'olostep_failed', failure_kind: last.kind, network_code: last.network_code, attempts, retries, timings, partial: false } };
}

const probeHits = new Map();
function probeLimited(ip) {
  const now = Date.now(), previous = probeHits.get(ip) || 0;
  if (now - previous < 10 * 60 * 1000) return true;
  probeHits.set(ip, now);
  if (probeHits.size > 1000) for (const [k, at] of probeHits) if (now - at >= 10 * 60 * 1000) probeHits.delete(k);
  return false;
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET') {
    if (/(?:\?|&)probe=1(?:&|$)/.test(String(req.url || ''))) {
      const ip = String((req.headers['x-forwarded-for'] || '').split(',')[0] || 'local').trim();
      if (probeLimited(ip)) return res.status(429).json({ ok: false, error: 'probe_rate_limited', diagnostic: 'Wait ten minutes before running another live probe from this address.' });
      if (!KEY()) return res.status(503).json({ ok: false, configured: false, error: 'olostep_not_configured', diagnostic: 'OLOSTEP_API_KEY is not available to this deployment.' });
      const started = Date.now();
      const out = await research('Olostep live connectivity probe: NASA Earth observation satellite data');
      const links = (out.body && Array.isArray(out.body.links) ? out.body.links : []).slice(0, 3).map(l => ({ title: l.title, url: l.url }));
      const ok = out.status === 200 && links.length > 0;
      const timings = out.body && out.body.timings || {};
      const status = ok ? 200 : out.status === 200 ? 502 : out.status;
      const diagnostic = ok ? 'Live Olostep search succeeded and returned usable source URLs.'
        : out.body && out.body.error === 'olostep_timeout' ? 'Olostep did not answer within the bounded time budget.'
        : out.body && out.body.error === 'olostep_unauthorized' ? 'Olostep rejected the configured credential (401/403).'
        : out.body && out.body.error === 'olostep_rate_limited' ? 'Olostep rate-limited this request (429).'
        : out.body && out.body.error ? 'Olostep request failed: ' + out.body.error
        : 'Olostep answered without any usable source URLs.';
      return res.status(status).json({
        ok, configured: true, provider: 'Olostep',
        latency_ms: timings.total_ms == null ? Date.now() - started : timings.total_ms,
        attempts: timings.attempts || 0, attempt_ms: timings.attempt_ms || [], mode: timings.mode || 'links_only', failure_kind: out.body && out.body.failure_kind || null, failure_code: out.body && out.body.error || null, network_code: out.body && out.body.network_code || null, source_count: links.length, sources: links, diagnostic
      });
    }
    return res.status(200).json({ ok: true, configured: !!KEY() });
  }
  if (req.method !== 'POST') return res.status(405).json({ error: 'method_not_allowed' });
  if (!KEY()) return res.status(503).json({ error: 'olostep_not_configured', message: 'Add OLOSTEP_API_KEY in Vercel environment variables.' });
  const ip = String((req.headers['x-forwarded-for'] || '').split(',')[0] || 'local').trim();
  if (limited(ip)) return res.status(429).json({ error: 'rate_limited' });
  const query = String(req.body && req.body.query || '').trim().slice(0, 500);
  if (query.length < 8) return res.status(400).json({ error: 'query_too_short' });

  const key = keyOf(query);

  /* A repeated question inside the TTL costs nothing: the model sometimes re-asks after a
     slow first answer, and that retry must not pay provider latency twice. */
  const hit = memo.get(key);
  if (hit && Date.now() - hit.at < MEMO_TTL_MS) {
    return res.status(hit.status).json(Object.assign({}, hit.payload, {
      cached: true,
      timings: Object.assign({}, hit.payload.timings, { total_ms: 0, attempts: 0, retries: 0, cache_age_ms: Date.now() - hit.at })
    }));
  }

  /* Concurrent identical research shares one provider call instead of racing several. */
  let job = pending.get(key), leader = false;
  if (!job) {
    leader = true;
    job = research(query).then(out => {
      if (out.cacheable) {
        memo.set(key, { at: Date.now(), status: out.status, payload: out.body });
        if (memo.size > MEMO_MAX) memo.delete(memo.keys().next().value);
      }
      return out;
    }).catch(() => ({ status: 502, body: { error: 'olostep_failed', partial: false } }))
      .then(out => { pending.delete(key); return out; });
    pending.set(key, job);
  }
  const out = await job;
  const body = leader ? out.body : Object.assign({}, out.body, { shared: true });
  return res.status(out.status).json(body);
};
