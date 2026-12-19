/* Regression tests for user-controlled text and the 100 km/orbit distinction.
   Run after npm run build; this uses the real page in jsdom and never calls a provider. */
const { JSDOM } = require(process.env.JSDOM_PATH || 'jsdom');
const fs = require('fs'), assert = require('assert');
const html = fs.readFileSync(__dirname + '/../index.html', 'utf8').replace(/<script src="https:[^>]*><\/script>/g, '');
const errors = [];
const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/',
  beforeParse(w) {
    w.requestAnimationFrame = () => 0;
    w.cancelAnimationFrame = () => {};
    w.fetch = async () => { throw new Error('offline'); };
    w.addEventListener('error', e => errors.push(e.message));
  }
});
const w = dom.window, d = w.document;
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, ms, label) {
  const start = Date.now();
  while (Date.now() - start < ms) { if (fn()) return; await sleep(50); }
  throw new Error('timed out waiting for ' + label);
}

(async () => {
  await sleep(250);
  d.querySelector('[data-pk="open"]').click();
  await until(() => !d.querySelector('#peek').hidden, 2000, 'mission setup');
  const attack = '\"><img src=x onerror="window.__ngXss=1">';
  for (const [field, value] of [['name', attack], ['dest', attack], ['purp', attack]]) {
    const input = d.querySelector('#f-' + field);
    input.value = value;
    input.dispatchEvent(new w.Event('change', { bubbles: true }));
    await sleep(30);
    assert.strictEqual(d.querySelector('#pkBody img'), null, field + ' stays text in the mission form');
    assert.strictEqual(input.hasAttribute('onerror'), false, field + ' cannot create an event attribute');
  }
  d.querySelector('[data-pk="step1"]').click();
  await sleep(30);
  const payload = d.querySelector('#f-pl');
  payload.value = attack;
  payload.dispatchEvent(new w.Event('change', { bubbles: true }));
  d.querySelector('[data-pk="step0"]').click();
  d.querySelector('[data-pk="step1"]').click();
  await sleep(30);
  assert.strictEqual(d.querySelector('#pkBody img'), null, 'payload text cannot create markup');
  assert.strictEqual(w.__ngXss, undefined, 'injected event code never runs');
  d.querySelector('[data-pk="close"]').click();
  console.log('ok   mission fields escape user-controlled HTML');

  await w.__ngBridge.applyDesign({ counts: { camera: 1, 'solar-wing': 1, 'booster-side': 1 }, mat: 'al-standard', crew: 4 }, { delay: 0 });
  const flight = await w.__ngBridge.launchAndWait({ speed: 60, timeout: 60000 });
  await until(() => !d.querySelector('#deb').hidden, 8000, 'mission debrief');
  const heading = d.querySelector('#debT').textContent;
  assert.strictEqual(flight.outcome, 'ORBIT', 'legacy simulator enum remains compatible');
  assert.match(heading, /100 km ascent milestone/i);
  assert.doesNotMatch(heading, /orbit reached|orbit achieved/i);
  assert(w.__ng.fl.orbit && w.__ng.fl.orbit.stable === false, 'vertical ascent does not count as a stable orbit');
  assert(!errors.length, 'no browser errors: ' + errors.join(' | '));
  console.log('ok   100 km ascent is not presented as orbital insertion');
  w.close();
})().catch(e => { console.error('FAIL ' + (e.stack || e)); w.close(); process.exit(1); });
