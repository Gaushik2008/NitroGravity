/* Olostep search proxy. Keep OLOSTEP_API_KEY server-side. */
const KEY = () => process.env.OLOSTEP_API_KEY || '';
const hits = new Map();
const LIMIT = 30, WINDOW = 10 * 60 * 1000;
function limited(ip) {
  const now = Date.now(), recent = (hits.get(ip) || []).filter(t => now - t < WINDOW);
  recent.push(now); hits.set(ip, recent);
  return recent.length > LIMIT;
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
  'every dayastronaut.com', 'theplanetarysociety.org'
];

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
    if (!upstream.ok) return res.status(502).json({ error: 'olostep_upstream_' + upstream.status });
    const data = await upstream.json();
    const result = data && data.result ? data.result : {};
    const rawLinks = Array.isArray(result.links) ? result.links : [];
    const links = rawLinks.slice(0, 5).map(x => ({
      title: String(x.title || '').slice(0, 240),
      url: String(x.url || '').slice(0, 1000),
      description: String(x.description || x.snippet || '').slice(0, 700),
      content: String(x.markdown_content || x.text_content || '').slice(0, 5000)
    })).filter(x => /^https?:\/\//i.test(x.url));
    return res.status(200).json({ ok: true, provider: 'Olostep', search_id: data.id || null, links });
  } catch (e) {
    return res.status(e && e.name === 'AbortError' ? 504 : 502).json({ error: e && e.name === 'AbortError' ? 'olostep_timeout' : 'olostep_failed' });
  } finally { clearTimeout(timer); }
};
