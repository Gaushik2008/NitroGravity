/* Olostep search proxy. Keep OLOSTEP_API_KEY server-side. */
const KEY = () => process.env.OLOSTEP_API_KEY || '';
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
  let hits = 0;
  for (const w of words) if (text.indexOf(w) >= 0) hits++;
  return hits;
}

module.exports = async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method === 'GET') return res.status(200).json({ ok: true, configured: !!KEY() });
  if (req.method !== 'POST') return res.status(405).json({ error: 'method_not_allowed' });
  if (!KEY()) return res.status(503).json({ error: 'olostep_not_configured', message: 'Add OLOSTEP_API_KEY in Vercel environment variables.' });
  const ip = String((req.headers['x-forwarded-for'] || '').split(',')[0] || 'local').trim();
  if (limited(ip)) return res.status(429).json({ error: 'rate_limited' });
  const query = String(req.body && req.body.query || '').trim().slice(0, 500);
  if (query.length < 8) return res.status(400).json({ error: 'query_too_short' });
  const ac = new AbortController(), timer = setTimeout(() => ac.abort(), 35000);
  try {
    const upstream = await fetch('https://api.olostep.com/v1/searches', {
      method: 'POST', signal: ac.signal,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + KEY() },
      body: JSON.stringify({
        query,
        limit: 5,
        include_domains: AUTHORITATIVE_DOMAINS,
        scrape_options: { formats: ['markdown'], timeout: 25, remove_css_selectors: 'default' }
      })
    });
    if (!upstream.ok) {
      const error = upstream.status === 401 || upstream.status === 403 ? 'olostep_unauthorized'
        : upstream.status === 429 ? 'olostep_rate_limited'
        : 'olostep_upstream_' + upstream.status;
      return res.status(502).json({ error, upstream_status: upstream.status });
    }
    const data = await upstream.json();
    const result = data && data.result ? data.result : {};
    const rawLinks = Array.isArray(result.links) ? result.links : [];
    /* Filter unsafe sources first, map once, then deduplicate by canonical URL, rank by
       relevance and authority, and only then cap: junk, duplicates and unrelated hits must
       not consume one of the 5 result slots. */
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
    const links = ranked.slice(0, 5).map(l => ({ title: l.title, url: l.url, description: l.description, excerpt: l.excerpt, content: l.content }));
    return res.status(200).json({ ok: true, provider: 'Olostep', search_id: data.id || null, links, count: links.length });
  } catch (e) {
    return res.status(e && e.name === 'AbortError' ? 504 : 502).json({ error: e && e.name === 'AbortError' ? 'olostep_timeout' : 'olostep_failed' });
  } finally { clearTimeout(timer); }
};
