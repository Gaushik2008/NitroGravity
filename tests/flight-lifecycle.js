/* Run: JSDOM_PATH=/path/to/node_modules/jsdom node tests/flight-lifecycle.js
   MOCKED-ENVIRONMENT tests (jsdom, no WebGL, requestAnimationFrame deliberately stubbed): they
   prove the flight lifecycle does not depend on animation frames, that a hidden tab defers only
   drawing, and that the watchdog never fabricates a result. 'rendered' is always false here
   because there is no WebGL context; the actual rendered flight is verified in a real browser. */
const { JSDOM } = require(process.env.JSDOM_PATH || 'jsdom');
const fs = require('fs');
const assert = require('assert');

const html = fs.readFileSync(__dirname + '/../index.html', 'utf8').replace(/<script src="https:[^>]*><\/script>/g, '');
const CAMERA = { counts: { camera: 1, 'solar-wing': 1, 'booster-side': 1 }, mat: 'al-standard', crew: 4 };
const CRASHER = { counts: { radar: 1, spectrometer: 1, 'solar-wing': 1 }, mat: 'al-standard', crew: 4 };

let passed = 0;
const doms = [];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const t = async (name, fn) => {
  try { await fn(); passed++; console.log('ok   ' + name); }
  catch (e) { console.error('FAIL ' + name + '\n     ' + (e.stack || e)); process.exitCode = 1; }
};
async function until(fn, ms, label) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { if (fn()) return true; await sleep(50); }
  throw new Error('timed out waiting for ' + label);
}

/* A page whose animation frames never arrive, exactly like an occluded or minimised window. */
function boot(opts) {
  opts = opts || {};
  const errors = [];
  const dom = new JSDOM(html, {
    runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/',
    beforeParse(w) {
      w.requestAnimationFrame = () => 0;
      w.cancelAnimationFrame = () => {};
      w.fetch = opts.fetch || (async () => { throw new Error('offline'); });
      w.addEventListener('error', e => errors.push(e.message));
      if (opts.hidden) Object.defineProperty(w.document, 'hidden', { configurable: true, get: () => true });
    }
  });
  dom.window.__errors = errors;
  doms.push(dom);
  return dom;
}

async function fly(w, design, opts) {
  await w.__ngBridge.applyDesign(design, { delay: 0 });
  return w.__ngBridge.launchAndWait(Object.assign({ speed: 60, timeout: 60000 }, opts || {}));
}

(async () => {
  await t('physics completes with requestAnimationFrame dead, and it is not a TIMEOUT', async () => {
    const dom = boot(), w = dom.window, d = w.document;
    await sleep(250);
    const r = await fly(w, CAMERA);
    const st = w.__ngFlight.status;
    assert.strictEqual(st.visual.rafFrames, 0, 'no animation frame ever arrived');
    assert(st.visual.pumpFrames > 0, 'the watchdog pump drove the clock');
    assert.strictEqual(r.physics_complete, true);
    assert.strictEqual(r.outcome, 'ORBIT', 'real outcome, got ' + r.outcome + ' ' + JSON.stringify(r.note || ''));
    assert.notStrictEqual(r.outcome, 'TIMEOUT');
    assert.strictEqual(st.physics.complete, true);
    assert(st.physics.maxKm >= 100, 'apogee ' + st.physics.maxKm);
    assert.strictEqual(r.visual.rendered, false, 'jsdom has no WebGL, so nothing was drawn');
    assert.strictEqual(st.mode, 'ended', 'the UI reached its end state');
    assert.strictEqual(d.querySelector('#status').textContent, '100 km milestone reached', 'the status pill names the altitude milestone');
    assert(!dom.window.__errors.length, 'page errors: ' + dom.window.__errors.join(' | '));
    w.close();
  });

  await t('the watchdog still reports TIMEOUT, and never a success, when physics is paused', async () => {
    const dom = boot(), w = dom.window, d = w.document;
    await sleep(250);
    await w.__ngBridge.applyDesign(CAMERA, { delay: 0 });
    const pending = w.__ngBridge.launchAndWait({ speed: 1, timeout: 1500 });
    await until(() => d.querySelector('[data-pause]'), 5000, 'the speed row');
    await sleep(700);
    d.querySelector('[data-pause]').click();
    const r = await pending;
    assert.strictEqual(r.outcome, 'TIMEOUT', 'no flight result when the physics never finished');
    assert.strictEqual(r.physics_complete, false);
    assert(/no flight result is claimed/.test(r.note || ''), r.note);
    assert.strictEqual(w.__ngFlight.status.physics.complete, false);
    w.close();
  });

  await t('a hidden tab defers only the drawing: the physics result is preserved', async () => {
    const dom = boot({ hidden: true }), w = dom.window;
    await sleep(250);
    const r = await fly(w, CAMERA);
    const st = w.__ngFlight.status;
    assert(st.visual.hiddenFrames > 0, 'frames ran while hidden: ' + st.visual.hiddenFrames);
    assert.strictEqual(r.outcome, 'ORBIT');
    assert.strictEqual(r.visual.rendered, false, 'drawing is skipped while hidden');
    assert.strictEqual(r.physics_complete, true);
    assert.strictEqual(st.outcome, 'ORBIT', 'the completed physics result survives');
    w.close();
  });

  await t('returning to a visible tab records the resume and redraws', async () => {
    const dom = boot(), w = dom.window;
    await sleep(250);
    const hidden = { v: true };
    Object.defineProperty(w.document, 'hidden', { configurable: true, get: () => hidden.v });
    await w.__ngBridge.applyDesign(CAMERA, { delay: 0 });
    const run = w.__ngBridge.launchAndWait({ speed: 60, timeout: 60000 });
    await sleep(400);
    const duringHidden = w.__ngFlight.status.visual.hiddenFrames;
    assert(duringHidden > 0, 'covered the flight while hidden');
    hidden.v = false;
    w.document.dispatchEvent(new w.Event('visibilitychange'));
    const r = await run;
    const st = w.__ngFlight.status;
    assert.strictEqual(r.outcome, 'ORBIT');
    assert(st.visual.resumedAt != null, 'the resume was recorded');
    assert(st.visual.resumedAt >= st.visual.hiddenAt, 'resume follows the hide');
    assert.strictEqual(st.hidden, false);
    w.close();
  });

  await t('focus and blur are recorded without disturbing the flight clock', async () => {
    const dom = boot(), w = dom.window;
    await sleep(250);
    await w.__ngBridge.applyDesign(CAMERA, { delay: 0 });
    const run = w.__ngBridge.launchAndWait({ speed: 60, timeout: 60000 });
    w.dispatchEvent(new w.Event('blur'));
    await sleep(300);
    assert(w.__ngFlight.status.visual.blurred != null, 'blur recorded');
    w.dispatchEvent(new w.Event('focus'));
    const r = await run;
    assert.strictEqual(r.outcome, 'ORBIT', 'a focus change does not lose the flight');
    w.close();
  });

  await t('a failing build reports the real crash: not a timeout, not a success', async () => {
    const dom = boot(), w = dom.window, d = w.document;
    await sleep(250);
    const r = await fly(w, CRASHER);
    assert.strictEqual(r.outcome, 'PAD_CRASH', r.outcome);
    assert.strictEqual(r.physics_complete, true);
    assert.strictEqual(r.flight_time_s > 0, true);
    assert.strictEqual(d.querySelector('#status').textContent, 'Lost on pad');
    assert(!/Orbit/.test(d.querySelector('#status').textContent));
    w.close();
  });

  await t('flight events are the simulator\'s own, chronological, and end with the real outcome', async () => {
    const dom = boot(), w = dom.window;
    await sleep(250);
    const r = await fly(w, CAMERA);
    const names = r.events.map(e => e.s);
    assert.strictEqual(names[0], 'Ignition', 'the sequence starts at engine ignition: ' + names.join(' | '));
    [/Liftoff/, /Max-Q passed/, /Booster separation/, /Fairing jettison/, /Core engine cutoff/, /Reached/]
      .forEach(p => assert(names.some(n => p.test(n)), 'missing ' + p + ' in: ' + names.join(' | ')));
    const times = r.events.map(e => e.t);
    assert(times.every((x, i) => i === 0 || x >= times[i - 1]), 'events are chronological: ' + times.join(','));
    const lastEvents = names.slice(-3).join(' | ');
    assert(/Reached/.test(lastEvents), 'the final events include the orbital result: ' + lastEvents);
    assert.strictEqual(r.outcome, 'ORBIT');
    assert(r.visual.physics_at != null, 'physics completion time recorded');
    w.close();
  });

  await t('pressing Run before the readiness probe answers still uses the model (mocked provider)', async () => {
    const posts = [];
    const ok = body => ({ ok: true, status: 200, json: async () => body });
    const fakeFetch = async (url, opt) => {
      const u = String(url);
      if (u.indexOf('/api/research') >= 0) return ok({ ok: true, provider: 'Olostep', links: [{ title: 'A', url: 'https://nasa.gov/a', description: 'd' }] });
      if (u.indexOf('/api/agent') < 0) throw new Error('unexpected ' + u);
      if (!opt || opt.method !== 'POST') return ok({ ok: true, llm: true, model: 'nvidia/nemotron-test' });
      const body = JSON.parse(opt.body); posts.push(body);
      const last = body.messages[body.messages.length - 1];
      if (last.role === 'user' && /flight director report/i.test(String(last.content))) {
        return ok({ message: { role: 'assistant', content: 'LLM report after the flight.' }, finish_reason: 'stop', usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 }, model: 'nvidia/nemotron-test' });
      }
      const n = posts.length;
      const cam = { parts: { camera: 1, 'solar-wing': 1, 'booster-side': 1 } };
      const step = n === 1 ? ['research_mission', { query: 'weather camera orbit payload mass power' }]
        : n === 2 ? ['evaluate_design', cam]
        : n === 3 ? ['apply_design', cam]
        : ['launch', {}];
      return ok({
        message: { role: 'assistant', content: null, tool_calls: [{ id: 'c' + n, type: 'function', function: { name: step[0], arguments: JSON.stringify(step[1]) } }] },
        finish_reason: 'tool_calls', usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 }, model: 'nvidia/nemotron-test'
      });
    };
    const dom = boot({ fetch: fakeFetch }), w = dom.window, d = w.document;
    await sleep(250);
    d.querySelector('#nv-agent').click();                                   // probe starts here
    d.querySelector('#ag-brief').value = 'Put a weather camera in orbit as cheaply as possible';
    d.querySelector('#ag-go').click();                                        // immediately
    await until(() => !d.querySelector('#ag-report').hidden, 60000, 'the LLM report');
    const first = d.querySelector('#ag-trace li');
    assert(!/Local solver/.test(first ? first.textContent : ''), 'the run did not drop to the local solver: ' + (first && first.textContent));
    assert(posts.length >= 4, 'the model was actually called: ' + posts.length);
    // The kernel keeps the model's answer verbatim and appends a provenance note carrying the
    // sources that were actually retrieved, so neither half may be dropped.
    const rtext = d.querySelector('#ag-rtext').textContent;
    assert(rtext.indexOf('LLM report after the flight.') === 0, 'model answer kept verbatim: ' + rtext);
    assert(/Research provenance: live Olostep retrieval[\s\S]*https:\/\/nasa\.gov\/a/.test(rtext), 'provenance note cites the retrieved source: ' + rtext);
    assert(/nvidia\/nemotron-test/.test(d.querySelector('#ag-rsub').textContent), d.querySelector('#ag-rsub').textContent);
    assert.strictEqual(w.__ngFlight.status.physics.complete, true, 'and the flight really ran');
    w.close();
  });

  await t('offline mode still assembles and flies through the real app code', async () => {
    const dom = boot(), w = dom.window, d = w.document;
    await sleep(300);
    d.querySelector('#nv-agent').click();
    d.querySelector('#ag-offline').checked = true;
    d.querySelector('#ag-brief').value = 'Put a weather camera in orbit as cheaply as possible';
    d.querySelector('#ag-go').click();
    await until(() => !d.querySelector('#ag-report').hidden, 180000, 'the offline report');
    const st = w.__ngFlight.status;
    assert.strictEqual(st.physics.complete, true, 'the offline solver flew the rocket');
    assert.strictEqual(st.outcome, 'ORBIT');
    assert(/camera/i.test(w.__ngBridge.getBuild().counts.camera ? 'camera' : ''));
    w.close();
  });

  doms.forEach(d => { try { d.window.close(); } catch (e) {} });
  console.log('\n' + passed + ' checks passed' + (process.exitCode ? ', with failures' : ''));
  process.exit(process.exitCode ? 1 : 0);
})();
