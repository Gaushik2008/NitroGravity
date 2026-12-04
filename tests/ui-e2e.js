/* Run: node tests/ui-e2e.js   (needs: npm i jsdom, and `node build.js` first)
   Loads the built page in jsdom (no WebGL), runs the offline autopilot through the real panel
   and checks the rocket was assembled and flown by the real app code. */
const { JSDOM } = require(process.env.JSDOM_PATH || 'jsdom');
const fs = require('fs'), assert = require('assert');
const html = fs.readFileSync(__dirname + '/../index.html', 'utf8').replace(/<script src="https:[^>]*><\/script>/g, '');
const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/' });
const w = dom.window, d = w.document;
const netCalls = [];
w.fetch = async (u, o) => { netCalls.push(String((o && o.method) || 'GET') + ' ' + String(u)); throw new Error('offline'); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errs = []; w.addEventListener('error', e => errs.push(e.message));
(async () => {
  await sleep(300);
  assert(d.querySelector('#nv-agent'), 'nav button mounted');
  assert(d.querySelector('.cta-row [data-ag=open]'), 'hero CTA mounted');
  d.querySelector('#nv-agent').click();
  assert(!d.querySelector('#agent').hidden, 'panel opens');
  d.querySelector('#ag-offline').checked = true;
  d.querySelector('#ag-brief').value = 'Heavy radar mapper to orbit, budget $1.2M, fastest build';
  d.querySelector('#ag-go').click();
  const t0 = Date.now();
  while (d.querySelector('#ag-report').hidden && Date.now() - t0 < 120000) await sleep(500);
  assert(!d.querySelector('#ag-report').hidden, 'report appears');
  const calls = [...d.querySelectorAll('#ag-trace .call .nm')].map(n => n.textContent);
  console.log('tool calls:', calls.join(' > '));
  assert(calls.includes('apply_design') && calls.includes('launch'));
  const b = w.__ngBridge.getBuild();
  assert(b.counts.radar === 1, 'radar on the pad');
  assert(w.__ng.fl && w.__ng.fl.outcome === 'ORBIT', 'real app flew to orbit: ' + (w.__ng.fl && w.__ng.fl.outcome));
  assert.strictEqual(b.budget, 1200000, 'budget synced to the app');
  console.log('report:', d.querySelector('#ag-rtext').textContent.split('\n')[0]);
  console.log('sub:', d.querySelector('#ag-rsub').textContent);
  assert(!errs.length, 'no page errors: ' + errs.join('|'));
  // The panel's one readiness probe (GET /api/agent) is allowed; nothing may be sent to a provider.
  const sent = netCalls.filter(c => c.indexOf('GET ') !== 0);
  assert.strictEqual(sent.length, 0, 'offline mode must not post to a proxy: ' + sent.join(', '));
  assert.strictEqual(netCalls.filter(c => c.indexOf('/api/research') >= 0).length, 0, 'offline mode must not research: ' + netCalls.join(', '));
  console.log('offline network calls:', netCalls.join(', ') || 'none');
  console.log('ui e2e ok'); w.close(); process.exit(0);
})().catch(e => { console.error('FAIL', e.stack || e, errs); process.exit(1); });
