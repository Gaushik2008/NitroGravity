/* Run: node tests/proxy-http.js          (hermetic: upstream is mocked, no network)
   Run: LIVE=1 node tests/proxy-http.js   (also probes the real providers with deliberately
                                           invalid credentials: auth failure only, no credits)

   Both Vercel functions are mounted unchanged behind a real HTTP server, so every case below
   is an actual request over a socket through the real handler code. Upstream responses are
   injected by replacing global.fetch, which is how the success/4xx/5xx/timeout matrices are
   produced without spending provider credits.

   Note: `vercel dev` could not be used on this machine (the CLI's project lookup fails with
   "Challenge required (403)"), so this harness stands in for the platform's transport. It
   reproduces the platform contract the handlers rely on: req.method, req.headers, req.body
   (already parsed JSON, or undefined when the body could not be parsed) and res.status().json().
*/
const http = require('http');
const assert = require('assert');
const fs = require('fs');
const path = require('path');
process.env.NODE_ENV = 'test';

/* Node < 15 has no AbortController; the handlers need real abort semantics for the timeout path. */
if (typeof AbortController === 'undefined') {
  global.AbortController = class {
    constructor() {
      const ls = [];
      this.signal = {
        aborted: false,
        addEventListener: (n, f) => { if (n === 'abort') ls.push(f); },
        removeEventListener: (n, f) => { const i = ls.indexOf(f); if (i >= 0) ls.splice(i, 1); }
      };
      this._fire = () => ls.slice().forEach(f => f());
    }
    abort() { if (this.signal.aborted) return; this.signal.aborted = true; this._fire(); }
  };
}

const REAL_FETCH = global.fetch;
const KEY_R = 'test_olostep_key_not_real';
const KEY_A = 'test_nvidia_key_not_real';

/* ---------------- upstream mock ---------------- */

const calls = [];              // every fetch the handlers attempted
let queue = [];                // scripted upstream behaviours, consumed in order

function ok(status, body) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => { if (body && body.__badjson) throw new SyntaxError('Unexpected token <'); return body; }
  };
}

global.fetch = async (url, opts) => {
  const u = String(url);
  calls.push({ url: u, opts: opts || {} });
  if (u.indexOf('/v1/scrapes') >= 0) {
    const scripted = queue.length ? queue.shift() : null;
    if (scripted && scripted.status) return ok(scripted.status, scripted.body || {});
    return ok(200, { result: { markdown_content: 'Extracted page text: ' + JSON.parse((opts || {}).body || '{}').url_to_scrape + ' describes the tested mission and its instruments.' } });
  }
  const b = queue.length ? queue.shift() : null;
  if (!b) {
    if (u.indexOf('/chat/completions') >= 0) return ok(200, { choices: [{ message: { role: 'assistant', content: 'ok' } }] });
    return ok(200, { result: { links: [] } });
  }
  if (b.hang) {
    /* Behaves like a stalled request: never resolves, rejects on abort exactly as fetch does. */
    return new Promise((_, reject) => {
      const sig = opts && opts.signal;
      const onAbort = () => { const e = new Error('The operation was aborted'); e.name = 'AbortError'; reject(e); };
      if (!sig) return;
      if (sig.aborted) return onAbort();
      sig.addEventListener('abort', onAbort);
    });
  }
  if (b.reject) { const e = new Error(b.reject); if (b.name) e.name = b.name; throw e; }
  if (b.delay) await new Promise(r => setTimeout(r, b.delay));
  return ok(b.status || 200, b.body === undefined ? {} : b.body);
};

function reset(script) { calls.length = 0; queue = (script || []).slice(); }
const searchCalls = () => calls.filter(c => c.url.indexOf('/v1/searches') >= 0);

/* ---------------- server that runs the real handlers ---------------- */

const handlers = {
  '/api/research': require('../api/research.js'),
  '/api/agent': require('../api/agent.js')
};

function makeRes(nodeRes) {
  const headers = {};
  return {
    statusCode: 200,
    setHeader(k, v) { headers[String(k).toLowerCase()] = v; },
    status(c) { this.statusCode = c; return this; },
    json(body) {
      const s = JSON.stringify(body);
      nodeRes.writeHead(this.statusCode, Object.assign({ 'Content-Type': 'application/json' }, headers));
      nodeRes.end(s);
      return this;
    }
  };
}

let unhandled = [];
const server = http.createServer((req, res) => {
  const pathname = req.url.split('?')[0];
  const handler = handlers[pathname];
  let raw = '';
  req.on('data', c => { raw += c; });
  req.on('end', async () => {
    if (!handler) { res.writeHead(404, { 'Content-Type': 'application/json' }); return res.end('{"error":"not_found"}'); }
    let body;
    if (raw) { try { body = JSON.parse(raw); } catch (e) { body = undefined; } }
    try {
      await handler({ method: req.method, headers: req.headers, body, url: req.url }, makeRes(res));
    } catch (e) {
      unhandled.push(e);
      if (!res.writableEnded) {
        res.writeHead(500, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'unhandled', message: String(e && e.message) }));
      }
    }
  });
});

/* ---------------- request helper ---------------- */

let port = 0;
let ipSeq = 0;
const freshIp = () => 'ip-' + (++ipSeq);

function request(method, pathname, opt) {
  opt = opt || {};
  return new Promise((resolve, reject) => {
    const payload = opt.rawBody !== undefined ? opt.rawBody
      : opt.body !== undefined ? JSON.stringify(opt.body) : undefined;
    /* Send Content-Length like a browser/platform does: Node's server rejects a chunked
       body on DELETE/OPTIONS with an empty 400 before the handler is ever called. */
    const headers = Object.assign(
      { 'X-Forwarded-For': opt.ip || freshIp() },
      payload !== undefined ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(payload) } : {},
      opt.headers || {});
    const r = http.request({ host: '127.0.0.1', port, path: pathname, method, headers }, res => {
      let data = '';
      res.on('data', c => { data += c; });
      res.on('end', () => {
        let json = null;
        try { json = JSON.parse(data); } catch (e) { /* non-JSON body */ }
        resolve({ status: res.statusCode, headers: res.headers, body: json, raw: data });
      });
    });
    r.on('error', reject);
    if (payload !== undefined) r.write(payload);
    r.end();
  });
}

/* ---------------- tiny harness ---------------- */

let pass = 0, fail = 0;
async function t(name, fn) {
  try { await fn(); pass++; console.log('ok   ' + name); }
  catch (e) { fail++; console.error('FAIL ' + name + '\n     ' + String(e && (e.message || e))); }
}

const researchLinks = {
  id: 'srch_abc',
  result: {
    links: [
      { url: 'https://www.nasa.gov/mission/artemis', title: '  NASA   Artemis  ', description: 'Program\n overview', markdown_content: 'A'.repeat(5000) },
      { url: 'https://esa.int/space/x', title: '', description: '', markdown_content: 'short text' }
    ]
  }
};

/* A full five-source answer, for the latency, retry and cache cases. */
const researchFive = {
  id: 'srch_five',
  result: {
    links: [0, 1, 2, 3, 4].map(i => ({
      url: 'https://science.nasa.gov/mission-' + i,
      title: 'Science mission ' + i,
      description: 'Radar and spectrometer instruments for mission ' + i,
      markdown_content: 'Content for mission ' + i
    }))
  }
};

/* ---------------- main ---------------- */

(async () => {
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  port = server.address().port;
  console.log('proxy harness on 127.0.0.1:' + port + '\n');

  /* ===================== /api/research ===================== */
  console.log('--- /api/research ---');

  await t('GET reports configuration without leaking the key', async () => {
    reset();
    process.env.OLOSTEP_API_KEY = KEY_R;
    let r = await request('GET', '/api/research');
    assert.strictEqual(r.status, 200);
    assert.deepStrictEqual(r.body, { ok: true, configured: true });
    assert.strictEqual(r.headers['cache-control'], 'no-store');
    delete process.env.OLOSTEP_API_KEY;
    r = await request('GET', '/api/research');
    assert.deepStrictEqual(r.body, { ok: true, configured: false });
    assert.strictEqual(calls.length, 0, 'health check must not call Olostep');
  });

  await t('GET probe performs one live-shaped Olostep search and never exposes the credential', async () => {
    reset([{ status: 200, body: researchFive }]);
    process.env.OLOSTEP_API_KEY = KEY_R;
    const r = await request('GET', '/api/research?probe=1');
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.body.ok, true);
    assert.strictEqual(r.body.configured, true);
    assert.strictEqual(r.body.provider, 'Olostep');
    assert.strictEqual(r.body.source_count, 3);
    assert(r.body.sources[0].url.startsWith('https://'));
    assert.strictEqual(r.raw.indexOf(KEY_R), -1, 'probe response must never include the key');
    assert.strictEqual(searchCalls().length, 1, 'one probe causes one bounded provider search');
  });

  await t('GET probe reports a missing production credential without calling upstream', async () => {
    reset();
    delete process.env.OLOSTEP_API_KEY;
    const r = await request('GET', '/api/research?probe=1');
    assert.strictEqual(r.status, 503);
    assert.strictEqual(r.body.ok, false);
    assert.strictEqual(r.body.configured, false);
    assert.strictEqual(calls.length, 0);
  });

  await t('POST without OLOSTEP_API_KEY is 503 and never calls upstream', async () => {
    reset();
    delete process.env.OLOSTEP_API_KEY;
    const r = await request('POST', '/api/research', { body: { query: 'earth orbit science mission' } });
    assert.strictEqual(r.status, 503);
    assert.strictEqual(r.body.error, 'olostep_not_configured');
    assert.strictEqual(calls.length, 0);
  });

  await t('missing query, empty query and too-short query are 400 without upstream', async () => {
    reset();
    process.env.OLOSTEP_API_KEY = KEY_R;
    const cases = [{ body: {} }, { body: { query: '' } }, { body: { query: '   ' } }, { body: { query: 'orbit' } }];
    for (const c of cases) {
      const r = await request('POST', '/api/research', c);
      assert.strictEqual(r.status, 400, JSON.stringify(c));
      assert.strictEqual(r.body.error, 'query_too_short');
    }
    assert.strictEqual(calls.length, 0);
  });

  await t('over-long query is clamped to 500 chars, not rejected', async () => {
    reset([{ status: 200, body: { result: { links: [] } } }]);
    process.env.OLOSTEP_API_KEY = KEY_R;
    const r = await request('POST', '/api/research', { body: { query: 'x'.repeat(900) } });
    assert.strictEqual(r.status, 200);
    const sent = JSON.parse(calls[0].opts.body);
    assert.strictEqual(sent.query.length, 500);
  });

  await t('malformed JSON body cannot crash the handler', async () => {
    reset();
    process.env.OLOSTEP_API_KEY = KEY_R;
    const r = await request('POST', '/api/research', { rawBody: '{"query": "earth orb' });
    assert.strictEqual(r.status, 400);
    assert.strictEqual(r.body.error, 'query_too_short');
    assert.strictEqual(unhandled.length, 0);
  });

  await t('successful mocked Olostep response maps result.links', async () => {
    reset([{ status: 200, body: researchLinks }]);
    process.env.OLOSTEP_API_KEY = KEY_R;
    const r = await request('POST', '/api/research', { body: { query: 'artemis mission overview' } });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.body.ok, true);
    assert.strictEqual(r.body.provider, 'Olostep');
    assert.strictEqual(r.body.search_id, 'srch_abc');
    assert.strictEqual(r.body.count, 2);
    assert.strictEqual(r.body.links.length, 2);
    assert.strictEqual(r.body.links[0].title, 'NASA Artemis', 'whitespace collapsed');
    assert.strictEqual(r.body.links[0].content.length, 1800, 'extract capped at 1800');
    assert.strictEqual(r.body.links[1].title, 'esa.int', 'falls back to hostname without www.');
    const sent = JSON.parse(calls[0].opts.body);
    assert.strictEqual(calls[0].url, 'https://api.olostep.com/v1/searches');
    assert.deepStrictEqual(Object.keys(sent).sort(), ['limit', 'query']);
    assert.strictEqual(sent.limit, 3, 'keep provider discovery bounded to three links');
    assert.strictEqual(r.body.partial, true, 'two of five slots filled is a partial answer');
    assert.strictEqual(r.body.partial_reason, 'fewer_sources');
    assert(r.body.timings && r.body.timings.attempts === 1 && r.body.timings.retries === 0, 'timings report one attempt');
    assert.strictEqual(sent.include_domains, undefined, 'do not constrain discovery to a narrow allowlist; rank authoritative domains after retrieval');
    assert.strictEqual(sent.scrape_options, undefined, 'search must not synchronously scrape every result page');
    assert.strictEqual(calls[0].opts.headers.Authorization, 'Bearer ' + KEY_R, 'key is sent server-side only');
  });

  await t('research extracts bounded page text and labels it separately from snippets', async () => {
    reset([{ status: 200, body: { result: { links: [
      { url: 'https://science.nasa.gov/mission/aurora', title: 'Aurora mission', description: 'mission instruments' }
    ] } } }]);
    process.env.OLOSTEP_API_KEY = KEY_R;
    const r = await request('POST', '/api/research', { body: { query: 'Aurora mission instruments' } });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.body.links[0].content_source, 'page_extract');
    assert.match(r.body.links[0].content, /Extracted page text/);
    assert.strictEqual(r.body.research_mode, 'page_extract_with_search_fallback');
    const scrapes = calls.filter(c => c.url.indexOf('/v1/scrapes') >= 0);
    assert.strictEqual(scrapes.length, 1);
    assert(scrapes[0].opts.body.includes('https://science.nasa.gov/mission/aurora'));
  });

  await t('empty and shape-less results return an empty link set', async () => {
    process.env.OLOSTEP_API_KEY = KEY_R;
    for (const body of [{ result: { links: [] } }, { result: {} }, {}, { result: { links: null } }]) {
      reset([{ status: 200, body }]);
      const r = await request('POST', '/api/research', { body: { query: 'lunar south pole water ice' } });
      assert.strictEqual(r.status, 200, JSON.stringify(body));
      assert.strictEqual(r.body.count, 0);
      assert.deepStrictEqual(r.body.links, []);
    }
  });

  await t('javascript:, relative and malformed source URLs are dropped', async () => {
    reset([{ status: 200, body: { result: { links: [
      { url: 'javascript:alert(1)', title: 'x', markdown_content: 'x' },
      { url: 'data:text/html,<script>', title: 'd' },
      { url: '/relative/path', title: 'r' },
      { url: 'not a url', title: 'y' },
      { url: '', title: 'z' }
    ] } } }]);
    process.env.OLOSTEP_API_KEY = KEY_R;
    const r = await request('POST', '/api/research', { body: { query: 'orbital debris tracking study' } });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.body.count, 0);
    assert(r.raw.indexOf('javascript:') < 0 && r.raw.indexOf('data:text') < 0, 'unsafe schemes must not appear');

    /* Unsafe entries must not consume the 5-result cap, and the cap still applies. */
    const mixed = [{ url: 'javascript:alert(1)' }, { url: 'not a url' }, { url: 'data:text/html,x' }];
    for (let i = 0; i < 7; i++) mixed.push({ url: 'https://nasa.gov/p' + i, title: 'p' + i });
    reset([{ status: 200, body: { result: { links: mixed } } }]);
    const capped = await request('POST', '/api/research', { body: { query: 'orbital debris tracking study' } });
    assert.strictEqual(capped.status, 200);
    assert.strictEqual(capped.body.count, 5, 'filtered first, then capped at 5');
    assert.strictEqual(capped.body.links[0].url, 'https://nasa.gov/p0', 'valid results survive a junk prefix');
  });

  await t('localhost and numeric-host results are rejected before exposure or extraction', async () => {
    reset([{ status: 200, body: { result: { links: [
      { url: 'http://127.0.0.1/admin', title: 'local' },
      { url: 'https://localhost/private', title: 'loopback' },
      { url: 'https://science.nasa.gov/public', title: 'public', description: 'NASA mission' }
    ] } } }]);
    process.env.OLOSTEP_API_KEY = KEY_R;
    const r = await request('POST', '/api/research', { body: { query: 'NASA public mission' } });
    assert.strictEqual(r.status, 200);
    assert.deepStrictEqual(r.body.links.map(l => l.url), ['https://science.nasa.gov/public']);
    const scrapes = calls.filter(c => c.url.indexOf('/v1/scrapes') >= 0);
    assert.strictEqual(scrapes.length, 1);
    assert(scrapes.every(c => !/127\.0\.0\.1|localhost/.test(c.opts.body)));
  });

  await t('sources are deduplicated and ranked for relevance before the 5-result cap', async () => {
    reset([{ status: 200, body: { result: { links: [
      { url: 'https://space.com/celebrity-gossip', title: 'Celebrity news', description: 'Nothing about spacecraft here' },
      { url: 'https://science.nasa.gov/weather-satellites', title: 'Weather satellite instruments', description: 'Imagers and radiometers for weather observation' },
      { url: 'https://www.science.nasa.gov/weather-satellites/', title: 'Weather satellite instruments (duplicate)', description: 'Same page again' },
      { url: 'https://esa.int/weather', title: 'Weather monitoring from orbit', description: 'Weather payload mass and power budget' }
    ] } } }]);
    process.env.OLOSTEP_API_KEY = KEY_R;
    const r = await request('POST', '/api/research', { body: { query: 'weather imager payload mass power orbit' } });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.body.count, 3, 'the duplicate page is dropped before the cap');
    const norm = u => u.replace(/^https:\/\/www\./, 'https://').replace(/\/$/, '');
    assert.strictEqual(new Set(r.body.links.map(l => norm(l.url))).size, 3, 'no two links are the same page');
    const hosts = r.body.links.map(l => new URL(l.url).hostname.replace(/^www\./, ''));
    assert(/nasa|esa/.test(hosts[0]), 'the most relevant authoritative source comes first: ' + hosts.join(','));
    assert(hosts[hosts.length - 1].indexOf('space.com') >= 0, 'the unrelated hit ranks last: ' + hosts.join(','));
    assert(r.body.links[0].title.indexOf('duplicate') < 0, 'the first occurrence of a page is kept');
    assert(r.body.links.every(l => l.excerpt && l.excerpt.length <= 320), 'every source carries a short excerpt');
  });

  await t('upstream 401 and 403 map to olostep_unauthorized', async () => {
    process.env.OLOSTEP_API_KEY = KEY_R;
    for (const st of [401, 403]) {
      reset([{ status: st, body: {} }]);
      const r = await request('POST', '/api/research', { body: { query: 'deep space network scheduling' } });
      assert.strictEqual(r.status, 502);
      assert.strictEqual(r.body.error, 'olostep_unauthorized');
      assert.strictEqual(r.body.upstream_status, st);
    }
  });

  await t('upstream 429, 500 and non-JSON responses map to distinct errors', async () => {
    process.env.OLOSTEP_API_KEY = KEY_R;
    let r;
    reset([{ status: 429, body: {} }]);
    r = await request('POST', '/api/research', { body: { query: 'launch window analysis' } });
    assert.strictEqual(r.status, 502); assert.strictEqual(r.body.error, 'olostep_rate_limited'); assert.strictEqual(r.body.upstream_status, 429);
    /* Search calls are billable: do not duplicate a 5xx request automatically. */
    reset([{ status: 500, body: {} }, { status: 200, body: researchFive }]);
    r = await request('POST', '/api/research', { body: { query: 'launch window analysis' } });
    assert.strictEqual(r.status, 502); assert.strictEqual(r.body.error, 'olostep_upstream_500');
    assert.strictEqual(r.body.timings.attempts, 1, 'one provider request only');
    assert.strictEqual(searchCalls().length, 1, 'no duplicate billable search');
    reset([{ status: 200, body: { __badjson: true } }]);
    r = await request('POST', '/api/research', { body: { query: 'launch window analysis' } });
    assert.strictEqual(r.status, 502); assert.strictEqual(r.body.error, 'olostep_failed');
    reset([{ reject: 'getaddrinfo ENOTFOUND api.olostep.com' }, { status: 200, body: researchFive }]);
    r = await request('POST', '/api/research', { body: { query: 'launch window analysis' } });
    assert.strictEqual(r.status, 502); assert.strictEqual(r.body.error, 'olostep_failed');
    assert.strictEqual(r.body.timings.attempts, 1, 'network failures are not retried automatically');
    assert.strictEqual(searchCalls().length, 1);
  });

  await t('slow but successful research still returns its sources', async () => {
    reset([{ status: 200, body: researchFive, delay: 1200 }]);
    process.env.OLOSTEP_API_KEY = KEY_R;
    const t0 = Date.now();
    const r = await request('POST', '/api/research', { body: { query: 'slow provider still answers mission' } });
    const dt = Date.now() - t0;
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.body.count, 5);
    assert.strictEqual(r.body.partial, false, 'five sources is a complete answer');
    assert(r.body.timings.attempts === 1, 'one attempt');
    assert(dt >= 1100 && dt < 5000, 'took ' + dt + ' ms');
  });

  await t('a 5xx is not retried because each search may be billable', async () => {
    reset([{ status: 503, body: {} }, { status: 200, body: researchFive }]);
    process.env.OLOSTEP_API_KEY = KEY_R;
    const r = await request('POST', '/api/research', { body: { query: 'transient five hundred single attempt' } });
    assert.strictEqual(r.status, 502);
    assert.strictEqual(r.body.error, 'olostep_upstream_503');
    assert.strictEqual(r.body.timings.attempts, 1);
    assert.strictEqual(r.body.timings.retries, 0);
    assert.strictEqual(searchCalls().length, 1);
  });

  await t('a 5xx response is reported without a duplicate search', async () => {
    reset([{ status: 503, body: {} }, { status: 503, body: {} }, { status: 200, body: researchFive }]);
    process.env.OLOSTEP_API_KEY = KEY_R;
    const r = await request('POST', '/api/research', { body: { query: 'provider down single attempt probe' } });
    assert.strictEqual(r.status, 502);
    assert.strictEqual(r.body.error, 'olostep_upstream_503');
    assert.strictEqual(r.body.timings.attempts, 1);
    assert.strictEqual(searchCalls().length, 1, 'the second and third scripted answers are never consumed');
    assert.strictEqual(r.body.partial, false);
    assert(!('links' in r.body), 'a failed research never returns links');
  });

  await t('credentials failure and rate limiting are never retried', async () => {
    process.env.OLOSTEP_API_KEY = KEY_R;
    for (const [status, error] of [[401, 'olostep_unauthorized'], [403, 'olostep_unauthorized'], [429, 'olostep_rate_limited']]) {
      reset([{ status, body: {} }, { status: 200, body: researchFive }]);
      const r = await request('POST', '/api/research', { body: { query: 'no retry for ' + status + ' probe' } });
      assert.strictEqual(r.status, 502);
      assert.strictEqual(r.body.error, error);
      assert.strictEqual(searchCalls().length, 1, status + ' must not be retried');
      assert.strictEqual(r.body.timings.attempts, 1);
    }
  });

  await t('malformed provider JSON is reported once and not retried', async () => {
    reset([{ status: 200, body: { __badjson: true } }, { status: 200, body: researchFive }]);
    process.env.OLOSTEP_API_KEY = KEY_R;
    const r = await request('POST', '/api/research', { body: { query: 'malformed json from provider probe' } });
    assert.strictEqual(r.status, 502);
    assert.strictEqual(r.body.error, 'olostep_failed');
    assert.strictEqual(searchCalls().length, 1, 'a parse failure is not a transient transport failure');
  });

  await t('partial results are returned and labelled, never padded', async () => {
    reset([{ status: 200, body: { id: 'srch_p', result: { links: [
      { url: 'https://nasa.gov/a', title: 'Radar instrument', description: 'radar' },
      { url: 'https://esa.int/b', title: 'Spectrometer instrument', description: 'spectrometer' },
      { url: 'https://arxiv.org/c', title: 'Orbital power budget', description: 'power' }
    ] } } }]);
    process.env.OLOSTEP_API_KEY = KEY_R;
    const r = await request('POST', '/api/research', { body: { query: 'partial radar spectrometer orbital power' } });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.body.ok, true);
    assert.strictEqual(r.body.count, 3);
    assert.strictEqual(r.body.partial, true);
    assert.strictEqual(r.body.partial_reason, 'fewer_sources');
    assert.strictEqual(r.body.links.length, 3, 'no fabricated fourth and fifth source');
    assert(r.body.links.every(l => l.url && l.title && typeof l.excerpt === 'string'), 'each source keeps its url, title and excerpt');
  });

  await t('an answer with no usable source is empty success, not a failed request', async () => {
    reset([{ status: 200, body: { result: { links: [{ url: 'javascript:alert(1)' }] } } }]);
    process.env.OLOSTEP_API_KEY = KEY_R;
    const r = await request('POST', '/api/research', { body: { query: 'no usable source probe mission' } });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.body.count, 0);
    assert.strictEqual(r.body.partial, true);
    assert.strictEqual(r.body.partial_reason, 'no_usable_sources');
    assert(/empty/.test(r.body.note || ''), 'the note tells the agent research came back empty');
    assert.strictEqual(searchCalls().length, 1);
  });

  await t('a stalled Olostep search times out once without a duplicate billable request', async () => {
    reset([{ hang: true }, { hang: true }]);
    process.env.OLOSTEP_API_KEY = KEY_R;
    const t0 = Date.now();
    const r = await request('POST', '/api/research', { body: { query: 'timeout behaviour probe two' } });
    const dt = Date.now() - t0;
    assert.strictEqual(r.status, 504);
    assert.strictEqual(r.body.error, 'olostep_timeout');
    assert.strictEqual(r.body.timings.attempts, 1, 'one provider call only');
    assert.strictEqual(searchCalls().length, 1);
    assert(dt < 25000, 'search timeout stays inside the extraction budget, took ' + dt + ' ms');
    assert(dt > 18000, 'the configured 20-second search timeout elapsed, took ' + dt + ' ms');
  });

  await t('identical concurrent research shares one provider call', async () => {
    reset([{ status: 200, body: researchFive, delay: 600 }]);
    process.env.OLOSTEP_API_KEY = KEY_R;
    const q = { body: { query: 'concurrent identical research question' } };
    const rs = await Promise.all([
      request('POST', '/api/research', q),
      request('POST', '/api/research', q),
      request('POST', '/api/research', q)
    ]);
    assert(rs.every(r => r.status === 200 && r.body.count === 5), rs.map(r => r.status + ':' + r.body.count).join(','));
    assert.strictEqual(searchCalls().length, 1, 'one provider request, not three');
    assert.strictEqual(rs.filter(r => r.body.shared).length, 2, 'the followers say they shared the answer');
  });

  await t('a repeated question inside the TTL costs no provider call', async () => {
    reset([{ status: 200, body: researchFive }]);
    process.env.OLOSTEP_API_KEY = KEY_R;
    const q = { body: { query: 'cached research question for reuse' } };
    const first = await request('POST', '/api/research', q);
    const second = await request('POST', '/api/research', { body: { query: '  Cached   research question for  reuse ' } });
    assert.strictEqual(first.body.cached, undefined);
    assert.strictEqual(second.status, 200);
    assert.strictEqual(second.body.cached, true, 'normalised query hits the cache');
    assert.strictEqual(second.body.count, 5);
    assert.strictEqual(second.body.timings.attempts, 0);
    assert.strictEqual(searchCalls().length, 1, 'only the first request reached the provider');
  });

  await t('per-IP rate limit allows 30 requests then returns 429', async () => {
    process.env.OLOSTEP_API_KEY = KEY_R;
    reset();
    const ip = 'rl-research';
    for (let i = 1; i <= 30; i++) {
      const r = await request('POST', '/api/research', { ip, body: { query: 'rate limit probe ' + i } });
      assert.strictEqual(r.status, 200, 'request ' + i);
    }
    const over = await request('POST', '/api/research', { ip, body: { query: 'rate limit probe over' } });
    assert.strictEqual(over.status, 429);
    assert.strictEqual(over.body.error, 'rate_limited');
    const other = await request('POST', '/api/research', { ip: 'rl-research-other', body: { query: 'rate limit probe other' } });
    assert.strictEqual(other.status, 200, 'limit is per IP');
  });

  await t('rate-limit window expires and the stale-entry sweep runs cleanly', async () => {
    process.env.OLOSTEP_API_KEY = KEY_R;
    reset();
    const ip = 'rl-window';
    for (let i = 0; i < 30; i++) await request('POST', '/api/research', { ip, body: { query: 'window probe ' + i } });
    assert.strictEqual((await request('POST', '/api/research', { ip, body: { query: 'window probe over' } })).status, 429);
    const realNow = Date.now;
    let skew = 0;
    Date.now = () => realNow() + skew;
    try {
      skew = 11 * 60 * 1000; // window is 10 minutes
      const r = await request('POST', '/api/research', { ip, body: { query: 'window probe after reset' } });
      assert.strictEqual(r.status, 200, 'expired entries no longer count');
      /* Exercise the >1000-entry sweep: it must not throw and must not lock out fresh IPs. */
      for (let i = 0; i < 1100; i++) {
        const s = await request('POST', '/api/research', { ip: 'sweep-' + i, body: { query: 'sweep probe ' + i } });
        assert(s.status === 200 || s.status === 429, 'sweep ' + i + ' -> ' + s.status);
      }
      const after = await request('POST', '/api/research', { ip: 'sweep-after', body: { query: 'sweep probe after' } });
      assert.strictEqual(after.status, 200, 'fresh IP after sweep');
    } finally { Date.now = realNow; }
  });

  /* ===================== /api/agent ===================== */
  console.log('\n--- /api/agent ---');

  await t('GET reports availability, model, and no key material', async () => {
    reset();
    process.env.NVIDIA_API_KEY = KEY_A;
    let r = await request('GET', '/api/agent');
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.body.ok, true);
    assert.strictEqual(r.body.llm, true);
    assert.strictEqual(r.body.model, 'nvidia/nemotron-3-ultra-550b-a55b');
    assert(r.raw.indexOf(KEY_A) < 0, 'GET must not echo the key');
    assert.strictEqual(r.headers['cache-control'], 'no-store');
    delete process.env.NVIDIA_API_KEY;
    r = await request('GET', '/api/agent');
    assert.deepStrictEqual(r.body, { ok: true, llm: false, model: null });
  });

  await t('POST without NVIDIA_API_KEY is 503', async () => {
    reset();
    delete process.env.NVIDIA_API_KEY;
    const r = await request('POST', '/api/agent', { body: { messages: [{ role: 'user', content: 'hi' }] } });
    assert.strictEqual(r.status, 503);
    assert.strictEqual(r.body.error, 'no_api_key');
    assert.strictEqual(calls.length, 0);
  });

  await t('malformed body and invalid conversations are 400', async () => {
    process.env.NVIDIA_API_KEY = KEY_A;
    reset();
    const bad = [
      {},
      { messages: 'nope' },
      { messages: [] },
      { messages: new Array(61).fill({ role: 'user', content: 'x' }) },
      { messages: [{ role: 'developer', content: 'x' }] },
      { messages: [{ role: 'user', content: 'x' }, { role: 'system' }] },  // valid: 2 messages, system empty ok
      { messages: [{ role: 'assistant_tool', content: 'x' }] }
    ];
    for (const b of bad.slice(0, 5).concat([bad[6]])) {
      reset();
      const r = await request('POST', '/api/agent', { body: b });
      assert.strictEqual(r.status, 400, JSON.stringify(b).slice(0, 80));
      assert.strictEqual(r.body.error, 'bad_request');
      assert.strictEqual(calls.length, 0, 'rejected before upstream');
    }
    reset();
    const okBody = await request('POST', '/api/agent', { body: bad[5] });
    assert.strictEqual(okBody.status, 200, 'system message without content is accepted');
  });

  await t('malformed JSON body cannot crash the agent handler', async () => {
    process.env.NVIDIA_API_KEY = KEY_A;
    reset();
    const r = await request('POST', '/api/agent', { rawBody: '{messages: [' });
    assert.strictEqual(r.status, 400);
    assert.strictEqual(r.body.error, 'bad_request');
    assert.strictEqual(unhandled.length, 0);
  });

  await t('invalid tool schemas are rejected; tool_call lists are capped at 8', async () => {
    process.env.NVIDIA_API_KEY = KEY_A;
    const call = { id: 'c1', type: 'function', function: { name: 'get_catalog', arguments: '{}' } };
    const tool = n => ({ type: 'function', function: { name: n, description: 'd', parameters: { type: 'object', properties: {} } } });
    const rejects = [
      { messages: [{ role: 'user', content: 'x' }], tools: new Array(13).fill(tool('get_catalog')) },
      { messages: [{ role: 'user', content: 'x' }], tools: [{ type: 'function', function: { name: 'Bad Name' } }] },
      { messages: [{ role: 'user', content: 'x' }], tools: [{ type: 'widget', function: { name: 'ok' } }] },
      { messages: [{ role: 'user', content: 'x' }], tools: [{ type: 'function' }] }
    ];
    for (const b of rejects) {
      reset();
      const r = await request('POST', '/api/agent', { body: b });
      assert.strictEqual(r.status, 400, JSON.stringify(b).slice(0, 60));
      assert.strictEqual(calls.length, 0);
    }
    reset();
    const r = await request('POST', '/api/agent', {
      body: { messages: [{ role: 'user', content: 'x' }, { role: 'assistant', content: null, tool_calls: new Array(10).fill(call) }] }
    });
    assert.strictEqual(r.status, 200);
    const sent = JSON.parse(calls[0].opts.body);
    assert.strictEqual(sent.messages[1].tool_calls.length, 8, 'tool_calls capped at 8');
  });

  await t('successful mocked completion returns only the assistant message', async () => {
    process.env.NVIDIA_API_KEY = KEY_A;
    reset([{ status: 200, body: {
      id: 'cmpl', model: 'nvidia/nemotron-3-ultra-550b-a55b',
      choices: [{ message: { role: 'assistant', content: 'Flight report text.' } }],
      usage: { prompt_tokens: 11, completion_tokens: 7, total_tokens: 18 }
    } }]);
    const r = await request('POST', '/api/agent', { body: { messages: [{ role: 'user', content: 'design a rocket' }] } });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.body.message.role, 'assistant');
    assert.strictEqual(r.body.message.content, 'Flight report text.');
    assert(!('tool_calls' in r.body.message), 'no tool_calls key when absent');
    assert.deepStrictEqual(r.body.usage, { prompt_tokens: 11, completion_tokens: 7, total_tokens: 18 });
    assert.strictEqual(r.body.model, 'nvidia/nemotron-3-ultra-550b-a55b');
    const sent = JSON.parse(calls[0].opts.body);
    assert.strictEqual(calls[0].url, 'https://integrate.api.nvidia.com/v1/chat/completions');
    assert.strictEqual(sent.model, 'nvidia/nemotron-3-ultra-550b-a55b', 'browser cannot choose the model');
    assert.strictEqual(sent.temperature, 0.2);
    assert.strictEqual(sent.max_tokens, 2048, 'a truncated tool call cannot be parsed, so the reply budget covers it');
    assert(sent.messages.length === 1 && sent.messages[0].role === 'user');
    assert.strictEqual(calls[0].opts.headers.Authorization, 'Bearer ' + KEY_A);
    assert(r.raw.indexOf(KEY_A) < 0 && r.raw.toLowerCase().indexOf('bearer') < 0, 'no credential in the response');
    assert(r.headers.authorization === undefined, 'no Authorization response header');
  });

  await t('tool-calling turn and its follow-up round-trip', async () => {
    process.env.NVIDIA_API_KEY = KEY_A;
    const toolCall = { id: 'call_1', type: 'function', function: { name: 'research_mission', arguments: '{"query":"artemis radiation"}' } };
    reset([{ status: 200, body: { model: 'm', choices: [{ message: { role: 'assistant', content: null, tool_calls: [toolCall] } }] } }]);
    const tools = [{ type: 'function', function: { name: 'research_mission', description: 'd', parameters: { type: 'object', properties: { query: { type: 'string' } } } } }];
    const first = await request('POST', '/api/agent', { body: { messages: [{ role: 'user', content: 'research artemis' }], tools } });
    assert.strictEqual(first.status, 200);
    assert.strictEqual(first.body.message.tool_calls[0].id, 'call_1');
    assert.strictEqual(first.body.message.tool_calls[0].function.name, 'research_mission');
    const sent1 = JSON.parse(calls[0].opts.body);
    assert.strictEqual(sent1.tool_choice, 'auto');
    assert.strictEqual(sent1.tools.length, 1);

    reset([{ status: 200, body: { choices: [{ message: { role: 'assistant', content: 'Report.' } }] } }]);
    const second = await request('POST', '/api/agent', { body: {
      messages: [
        { role: 'user', content: 'research artemis' },
        { role: 'assistant', content: null, tool_calls: [toolCall] },
        { role: 'tool', tool_call_id: 'call_1', content: '{"links":[{"url":"https://nasa.gov/a"}]}' }
      ],
      tools
    } });
    assert.strictEqual(second.status, 200);
    assert.strictEqual(second.body.message.content, 'Report.');
    const sent2 = JSON.parse(calls[0].opts.body);
    assert.strictEqual(sent2.messages[2].role, 'tool');
    assert.strictEqual(sent2.messages[2].tool_call_id, 'call_1');
    assert.strictEqual(sent2.messages[1].tool_calls[0].id, 'call_1');
  });

  await t('a 400 from the template kwargs is retried once without them', async () => {
    process.env.NVIDIA_API_KEY = KEY_A;
    reset([{ status: 400, body: {} }, { status: 200, body: { choices: [{ message: { role: 'assistant', content: 'second try' } }] } }]);
    const r = await request('POST', '/api/agent', { body: { messages: [{ role: 'user', content: 'x' }] } });
    assert.strictEqual(r.status, 200);
    assert.strictEqual(r.body.message.content, 'second try');
    assert.strictEqual(calls.length, 2);
    assert('chat_template_kwargs' in JSON.parse(calls[0].opts.body), 'first call carries the template flag');
    assert(!('chat_template_kwargs' in JSON.parse(calls[1].opts.body)), 'retry drops it');
  });

  await t('upstream 401/403/429/500 and empty choices map to structured errors', async () => {
    process.env.NVIDIA_API_KEY = KEY_A;
    const cases = [
      [401, 'upstream_unauthorized'],
      [403, 'upstream_403'],
      [429, 'upstream_rate_limited'],
      [500, 'upstream_500']
    ];
    for (const [status, error] of cases) {
      reset([{ status, body: {} }]);
      const r = await request('POST', '/api/agent', { body: { messages: [{ role: 'user', content: 'x' }] } });
      assert.strictEqual(r.status, 502);
      assert.strictEqual(r.body.error, error);
      assert.strictEqual(r.body.upstream_status, status);
      assert(r.raw.indexOf(KEY_A) < 0, 'no key echoed on failure');
    }
    reset([{ status: 200, body: { choices: [] } }]);
    const empty = await request('POST', '/api/agent', { body: { messages: [{ role: 'user', content: 'x' }] } });
    assert.strictEqual(empty.status, 502);
    assert.strictEqual(empty.body.error, 'upstream_empty');
  });

  if (process.env.SKIP_SLOW === '1') console.log('skip stalled NVIDIA timeout (SKIP_SLOW=1)');
  else await t('stalled NVIDIA call aborts at 50 s and returns 504 timeout', async () => {
    reset([{ hang: true }]);
    process.env.NVIDIA_API_KEY = KEY_A;
    const t0 = Date.now();
    const r = await request('POST', '/api/agent', { body: { messages: [{ role: 'user', content: 'x' }] } });
    const dt = Date.now() - t0;
    assert.strictEqual(r.status, 504);
    assert.strictEqual(r.body.error, 'timeout');
    assert(dt >= 48000 && dt < 58000, 'aborted near 50 s, took ' + dt + ' ms');
  });

  await t('per-IP rate limit allows 60 agent calls then returns 429', async () => {
    process.env.NVIDIA_API_KEY = KEY_A;
    reset();
    const ip = 'rl-agent';
    for (let i = 1; i <= 60; i++) {
      const r = await request('POST', '/api/agent', { ip, body: {} });   // invalid body still counts
      assert.strictEqual(r.status, 400, 'request ' + i);
    }
    const over = await request('POST', '/api/agent', { ip, body: {} });
    assert.strictEqual(over.status, 429);
    assert.strictEqual(over.body.error, 'rate_limited');
    assert.strictEqual(calls.length, 0, 'rate limiting costs no credits');
    const other = await request('POST', '/api/agent', { ip: 'rl-agent-other', body: {} });
    assert.strictEqual(other.status, 400, 'per-IP isolation');
  });

  await t('an aborted client request does not break the function', async () => {
    process.env.NVIDIA_API_KEY = KEY_A;
    reset([{ hang: true }]);
    await new Promise(resolve => {
      const r = http.request({
        host: '127.0.0.1', port, path: '/api/agent', method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': freshIp() }
      }, () => resolve());
      r.on('error', () => resolve());
      r.write(JSON.stringify({ messages: [{ role: 'user', content: 'x' }] }));
      setTimeout(() => { r.destroy(); resolve(); }, 250);
    });
    const after = await request('GET', '/api/agent');
    assert.strictEqual(after.status, 200, 'function still serving');
    assert.strictEqual(unhandled.length, 0, 'no unhandled rejection');
  });

  await t('unsupported methods are 405 and no CORS headers are emitted', async () => {
    process.env.NVIDIA_API_KEY = KEY_A;
    process.env.OLOSTEP_API_KEY = KEY_R;
    for (const p of ['/api/agent', '/api/research']) {
      for (const m of ['PUT', 'DELETE', 'OPTIONS']) {
        reset();
        const r = await request(m, p, { body: {} });
        assert.strictEqual(r.status, 405, m + ' ' + p + ' -> ' + r.status + ' ' + r.raw);
        assert.strictEqual(r.body.error, 'method_not_allowed');
        assert.strictEqual(r.headers['access-control-allow-origin'], undefined, 'same-origin: no CORS grant');
      }
    }
  });

  await t('billable routes fail closed without the shared quota store', async () => {
    const previous = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    process.env.NVIDIA_API_KEY = KEY_A;
    process.env.OLOSTEP_API_KEY = KEY_R;
    reset();
    const research = await request('POST', '/api/research', { body: { query: 'NASA satellite mission design' } });
    const agent = await request('POST', '/api/agent', { body: { messages: [{ role: 'user', content: 'design a rocket' }] } });
    assert.strictEqual(research.status, 503);
    assert.strictEqual(research.body.error, 'shared_rate_limit_unconfigured');
    assert.strictEqual(agent.status, 503);
    assert.strictEqual(agent.body.error, 'shared_rate_limit_unconfigured');
    assert.strictEqual(calls.length, 0, 'no provider is called when global limits are unavailable');
    process.env.NODE_ENV = previous;
  });

  /* ===================== integration contract ===================== */
  console.log('\n--- integration contract ---');

  await t('the agent kernel never reaches a provider when research is disabled (offline mode)', async () => {
    const A = require('../src/agent-core.js');
    const S = require('../src/sim.js');
    let touched = 0;
    const io = { getBudget: () => 1e6, setBudget: () => { touched++; }, applyDesign: async () => {}, launch: async () => ({ outcome: 'ORBIT' }), researchMission: null };
    const tools = A.makeTools(S, io);
    const res = await tools.run('research_mission', { query: 'artemis radiation environment' });
    assert(res && res.error, 'research tool reports unavailability');
    assert(/unavailable/i.test(res.error), 'error explains why: ' + res.error);
    assert.strictEqual(calls.length, 0, 'no provider request');
    assert.strictEqual(touched, 0);
  });

  await t('offline mode is a network-free path in the browser controller', async () => {
    const ui = fs.readFileSync(path.join(__dirname, '../src/agent-ui.js'), 'utf8');
    assert(/ioFor\s*=\s*\(\)\s*=>\s*\$\('#ag-offline'\)\.checked\s*\?\s*Object\.assign\(\{\},\s*io,\s*\{\s*researchMission:\s*null\s*\}\)\s*:\s*io/.test(ui),
      'offline drops researchMission before tools are built');
    assert(/useLLM\s*=\s*!\$\('#ag-offline'\)\.checked/.test(ui), 'offline never selects the LLM path');
  });

  await t('no provider credential or endpoint is reachable from the shipped frontend', async () => {
    const files = ['index.html', 'src/agent-ui.js', 'src/agent-core.js', 'src/agent.html', 'src/bridge.js'];
    for (const f of files) {
      const s = fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
      assert(s.indexOf('api.olostep.com') < 0, f + ' must not call Olostep directly');
      assert(s.indexOf('integrate.api.nvidia.com') < 0, f + ' must not call NVIDIA directly');
      assert(!/OLOSTEP_API_KEY|NVIDIA_API_KEY/.test(s), f + ' must not reference key env vars');
      assert(!/Bearer\s/.test(s), f + ' must not build an Authorization header');
    }
    const ui = fs.readFileSync(path.join(__dirname, '../src/agent-ui.js'), 'utf8');
    assert(ui.indexOf("fetch('/api/agent'") >= 0 && ui.indexOf("fetch('/api/research'") >= 0, 'browser only calls the proxies');
  });

  await t('vercel.json keeps function timeouts above the client abort timers', async () => {
    const vc = JSON.parse(fs.readFileSync(path.join(__dirname, '../vercel.json'), 'utf8'));
    assert.strictEqual(vc.buildCommand, 'node build.js');
    assert.strictEqual(vc.outputDirectory, '.');
    assert(vc.functions['api/agent.js'].maxDuration * 1000 > 50000, 'agent needs > 50 s');
    assert(vc.functions['api/research.js'].maxDuration * 1000 > 35000, 'research needs > 35 s');
  });

  /* ===================== live auth-failure probes ===================== */
  if (process.env.LIVE === '1') {
    console.log('\n--- live upstream auth-failure probes (invalid credentials, no credits) ---');
    if (typeof REAL_FETCH !== 'function') {
      console.log('skip: this Node has no global fetch; run with Node >= 18');
    } else {
      global.fetch = REAL_FETCH;
      await t('real Olostep rejects an invalid key with 502 olostep_unauthorized', async () => {
        process.env.OLOSTEP_API_KEY = 'ng_invalid_key_contract_probe_000000';
        const r = await request('POST', '/api/research', { body: { query: 'earth observation mission reference' } });
        assert.strictEqual(r.status, 502, 'status ' + r.status + ' ' + r.raw);
        assert.strictEqual(r.body.error, 'olostep_unauthorized');
        assert([401, 403].indexOf(r.body.upstream_status) >= 0, 'upstream ' + r.body.upstream_status);
        assert(r.raw.indexOf('ng_invalid_key_contract_probe_000000') < 0);
      });
      await t('real NVIDIA rejects an invalid key with a structured 502', async () => {
        process.env.NVIDIA_API_KEY = 'nvapi-invalid-contract-probe-000000';
        const r = await request('POST', '/api/agent', { body: { messages: [{ role: 'user', content: 'ping' }] } });
        assert.strictEqual(r.status, 502, 'status ' + r.status + ' ' + r.raw);
        /* NVIDIA answers a bad key with 403 (not 401), so the proxy reports upstream_403. */
        assert([401, 403].indexOf(r.body.upstream_status) >= 0, 'upstream ' + r.body.upstream_status);
        assert.strictEqual(r.body.error, r.body.upstream_status === 401 ? 'upstream_unauthorized' : 'upstream_403');
        assert(r.raw.indexOf('nvapi-invalid-contract-probe-000000') < 0, 'key never echoed');
      });
      global.fetch = async () => { throw new Error('network disabled after live probes'); };
    }
  }

  /* ---------------- summary ---------------- */
  console.log('\nunhandled handler exceptions: ' + unhandled.length);
  console.log(pass + ' checks passed, ' + fail + ' failed');
  server.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('HARNESS FAIL', e && e.stack || e); process.exit(1); });
