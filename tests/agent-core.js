/* Run: node tests/agent-core.js
   Checks design validation, every tool, the offline autopilot on several briefs,
   and the LLM tool-calling loop against a scripted fake model. No network needed. */
const assert = require('assert');
// AbortController is only global from Node 15; the test only needs the signal flag.
if (typeof AbortController === 'undefined') {
  global.AbortController = class {
    constructor() { this.signal = { aborted: false }; }
    abort() { this.signal.aborted = true; }
  };
}
const S = require('../src/sim.js');
const A = require('../src/agent-core.js');

let passed = 0;
const t = async (name, fn) => { try { await fn(); passed++; console.log('ok   ' + name); } catch (e) { console.error('FAIL ' + name + '\n     ' + (e.stack || e)); process.exitCode = 1; } };

function fakeIO(log) {
  let budget = S.DEFAULT_BUDGET, built = null;
  return {
    getBudget: () => budget,
    setBudget: v => { budget = v; log.push(['setBudget', v]); },
    applyDesign: async b => { built = b; log.push(['apply', JSON.stringify(b.counts), b.mat]); },
    launch: async () => {
      const f = S.runHeadless(Object.assign({}, built, { budget }));
      return { outcome: f.outcome, apogee_km: f.maxY / 1000, flight_time_s: f.t, max_q_kpa: f.maxQ / 1000, events: f.events.map(e => ({ t: Math.round(e.t), s: e.s })) };
    }
  };
}

(async () => {
  await t('normalizeDesign trims, clamps and rejects', () => {
    const n = A.normalizeDesign(S, { parts: { camera: 3, 'booster-side': 2, 'booster-heavy': 2, 'core-stage': 1 }, material: 'steel', crew: 99 }, 1e6);
    assert(n.ok);
    assert.strictEqual(n.build.counts.camera, 1);
    assert.strictEqual((n.build.counts['booster-side'] || 0) + (n.build.counts['booster-heavy'] || 0), 2);
    assert.strictEqual(n.build.crew, 10);
    assert(n.warnings.length >= 3);
    assert.strictEqual(n.build.budget, 1e6);
    const bad = A.normalizeDesign(S, { parts: { warpdrive: 1 }, material: 'unobtainium' });
    assert(!bad.ok && bad.errors.length === 2);
  });

  await t('evaluate_design matches the simulator golden builds', async () => {
    const tools = A.makeTools(S, fakeIO([]));
    const b = await tools.run('evaluate_design', { parts: { camera: 1, 'solar-wing': 1, 'booster-side': 1 } });
    assert.strictEqual(b.passes_all, true);
    assert.strictEqual(b.outcome, 'ORBIT');
    const a = await tools.run('evaluate_design', { parts: { radar: 1, spectrometer: 1, 'solar-wing': 1 } });
    assert.strictEqual(a.passes_all, false);
    assert(a.failing.includes('thrust_to_weight'));
    assert.strictEqual(a.outcome, 'PAD_CRASH');
  });

  await t('suggest_fixes returns fixes for a failing build and upgrades for a passing one', async () => {
    const tools = A.makeTools(S, fakeIO([]));
    const f = await tools.run('suggest_fixes', { parts: { radar: 1, spectrometer: 1, 'solar-wing': 1 } });
    assert.strictEqual(f.mode, 'fixes');
    assert(f.candidates.length > 0 && f.candidates[0].design && f.candidates[0].change);
    const u = await tools.run('suggest_fixes', { parts: { camera: 1, 'solar-wing': 1, 'booster-side': 1 } });
    assert.strictEqual(u.mode, 'efficiency_upgrades');
  });

  await t('tools return errors instead of throwing', async () => {
    const tools = A.makeTools(S, fakeIO([]));
    assert((await tools.run('nope', {})).error);
    assert((await tools.run('evaluate_design', { parts: { x: 1 } })).error);
    assert((await tools.run('set_budget', { budget_usd: 5 })).error);
    assert((await tools.run('launch', {})).error, 'launch before apply must be refused');
  });

  await t('launch is allowed once, after apply_design', async () => {
    const log = [], tools = A.makeTools(S, fakeIO(log));
    await tools.run('apply_design', { parts: { camera: 1, 'solar-wing': 1, 'booster-side': 1 } });
    const l = await tools.run('launch', {});
    assert.strictEqual(l.verdict, 'success');
    assert((await tools.run('launch', {})).error);
  });

  await t('parseBrief reads budget, payload and priority', () => {
    const p = A.parseBrief('Radar mapper to orbit, budget $1.2M, fastest build');
    assert.strictEqual(p.budget, 1200000);
    assert.deepStrictEqual(p.instruments, ['radar']);
    assert.strictEqual(p.priority, 'time');
    assert.deepStrictEqual(A.parseBrief('weather satellite').instruments, ['camera']);
    assert.strictEqual(A.parseBrief('science mission, under 2 million dollars').budget, 2000000);
    assert.strictEqual(A.parseBrief('no money mentioned').budget, null);
  });

  const briefs = [
    'Put a weather camera in orbit as cheaply as possible',
    'Radar and spectrometer science mission to orbit, budget $1M',
    'Heavy radar mapper to orbit, budget $1.2M, fastest build',
    'Earth observation satellite with camera and radar'
  ];
  for (const brief of briefs) {
    await t('autopilot solves: ' + brief, async () => {
      const log = [], tools = A.makeTools(S, fakeIO(log)), ev = [];
      const r = await A.runAutopilot({ brief, tools, S, emit: e => ev.push(e) });
      assert(r.ok);
      const fin = ev.filter(e => e.type === 'final');
      assert.strictEqual(fin.length, 1);
      assert(r.launched, 'expected a launch. Final text: ' + fin[0].text);
      const launch = ev.find(e => e.type === 'result' && e.name === 'launch');
      assert.strictEqual(launch.result.outcome, 'ORBIT');
      const P = A.parseBrief(brief), applied = tools.state.applied;
      P.instruments.forEach(id => assert(applied.design.parts[id] >= 1, 'kept ' + id));
      const last = ev.filter(e => e.type === 'result' && e.name === 'evaluate_design').pop();
      assert.strictEqual(last.result.passes_all, true);
      if (P.budget) assert(last.result.cost_usd <= P.budget, 'within budget');
    });
  }

  await t('autopilot reports honestly when nothing fits', async () => {
    const tools = A.makeTools(S, fakeIO([])), ev = [];
    // every instrument on one rocket under the minimum budget is not possible at $1M
    const r = await A.runAutopilot({ brief: 'radar spectrometer camera science mapper, budget $1M', tools, S, emit: e => ev.push(e) });
    assert(r.ok);
    if (!r.launched) assert(/could not find/.test(ev.filter(e => e.type === 'final')[0].text));
  });

  await t('runAgent drives tools from a scripted model and stops on a final answer', async () => {
    const tools = A.makeTools(S, fakeIO([])), ev = [];
    const script = [
      { message: { role: 'assistant', content: '<think>plan</think>Checking the catalog.', tool_calls: [{ id: 'c1', type: 'function', function: { name: 'get_catalog', arguments: '{}' } }] }, usage: { total_tokens: 100 } },
      { message: { role: 'assistant', content: null, tool_calls: [{ function: { name: 'evaluate_design', arguments: '{"parts":{"camera":1,"solar-wing":1,"booster-side":1}}' } }] }, usage: { total_tokens: 120 } },
      { message: { role: 'assistant', content: null, tool_calls: [{ id: 'c3', function: { name: 'apply_design', arguments: '{"parts":{"camera":1,"solar-wing":1,"booster-side":1}}' } }, { id: 'c4', function: { name: 'launch', arguments: 'not json' } }] } },
      { message: { role: 'assistant', content: null, tool_calls: [{ id: 'c5', function: { name: 'launch', arguments: '{}' } }] } },
      { message: { role: 'assistant', content: '<think>done</think>Orbit reached at 114 km.' }, model: 'fake-model', usage: { total_tokens: 90 } }
    ];
    let i = 0; const seen = [];
    const llm = async messages => { seen.push(messages.length); return script[i++]; };
    const r = await A.runAgent({ brief: 'weather camera to orbit', llm, tools, emit: e => ev.push(e) });
    assert(r.ok && r.model === 'fake-model' && r.tokens === 310);
    // The kernel corrects unsupported orbital claims from the simulator record, then appends
    // research provenance so model prose cannot overstate either result.
    const fin = ev.filter(e => e.type === 'final')[0].text;
    assert(fin.includes('The simulator crossed the 100 km altitude milestone at ' + Math.round(tools.state.flight.apogee_km) + ' km; orbital insertion is not verified.'), 'unsupported orbit claim is replaced with the simulator result: ' + fin);
    assert(!/Orbit reached at 114 km/.test(fin), 'model-invented orbit wording is removed');
    assert(/Research provenance: Olostep returned no usable sources/.test(fin), 'no-source provenance note is attached: ' + fin);
    assert.strictEqual(ev.find(e => e.type === 'think').text, 'Checking the catalog.');
    const bad = ev.find(e => e.type === 'result' && e.id === 'c4');
    assert(/not valid JSON/.test(bad.result.error), 'bad JSON args are reported back, not thrown');
    const launch = ev.find(e => e.type === 'result' && e.id === 'c5');
    assert.strictEqual(launch.result.outcome, 'ORBIT');
    assert(seen[4] > seen[3], 'conversation grows with tool results');
  });

  await t('runAgent never accepts prose as a mission: three nudges, then an honest failure', async () => {
    const tools = A.makeTools(S, fakeIO([])), ev = []; let n = 0;
    const llm = async () => { n++; return { message: { role: 'assistant', content: 'I think it will work.' } }; };
    const r = await A.runAgent({ brief: 'x', llm, tools, emit: e => ev.push(e), maxSteps: 8 });
    assert(r.ok);
    assert.strictEqual(n, 4, 'nudged three times, then stopped instead of looping');
    const fin = ev.filter(e => e.type === 'final');
    assert.strictEqual(fin.length, 1);
    assert(/Mission not completed/.test(fin[0].text), fin[0].text);
    assert(!/I think it will work/.test(fin[0].text), 'prose is not a flight report');
    assert.strictEqual(r.launched, false);
  });

  await t('runAgent honours abort and the step cap', async () => {
    const tools = A.makeTools(S, fakeIO([])), ev = [];
    const ac = new AbortController();
    const llm = async () => { ac.abort(); return { message: { role: 'assistant', content: 'x', tool_calls: [{ id: 'a', function: { name: 'get_catalog', arguments: '{}' } }] } }; };
    const r = await A.runAgent({ brief: 'x', llm, tools, emit: e => ev.push(e), signal: ac.signal });
    assert(r.aborted);
    const loop = async () => ({ message: { role: 'assistant', content: null, tool_calls: [{ id: 'z' + Math.random(), function: { name: 'get_catalog', arguments: '{}' } }] } });
    const r2 = await A.runAgent({ brief: 'x', llm: loop, tools: A.makeTools(S, fakeIO([])), emit: () => {}, maxSteps: 3 });
    assert(r2.capped);
  });

  console.log('\n' + passed + ' checks passed' + (process.exitCode ? ', with failures' : ''));
})();
