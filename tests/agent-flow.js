/* Run: node tests/agent-flow.js
   Regression tests for the mission stage machine, launch gating, flight verification, the
   kernel fallback when a model's budget runs out, token instrumentation and single-brief
   isolation. Every model and provider here is mocked: no network, no credits. */
const assert = require('assert');
const S = require('../src/sim.js');
const A = require('../src/agent-core.js');

let passed = 0;
const t = async (name, fn) => {
  try { await fn(); passed++; console.log('ok   ' + name); }
  catch (e) { console.error('FAIL ' + name + '\n     ' + (e.stack || e)); process.exitCode = 1; }
};

const CAMERA = { parts: { camera: 1, 'solar-wing': 1, 'booster-side': 1 } };
const FAILING = { parts: { radar: 1, spectrometer: 1, 'solar-wing': 1 } };

function fakeIO(opts) {
  opts = opts || {};
  let budget = S.DEFAULT_BUDGET, built = null;
  const queries = [], log = [];
  return {
    log, queries,
    getBudget: () => budget,
    setBudget: v => { budget = v; log.push('budget'); },
    applyDesign: async b => { built = { counts: Object.assign({}, b.counts), mat: b.mat, crew: b.crew }; log.push('apply'); },
    launch: async () => {
      log.push('launch');
      if (opts.launch) return opts.launch(built);
      const f = S.runHeadless(Object.assign({}, built, { budget }));
      return { outcome: f.outcome, apogee_km: f.maxY / 1000, flight_time_s: f.t, max_q_kpa: f.maxQ / 1000, events: [] };
    },
    researchMission: opts.research === false ? null : async query => {
      queries.push(query);
      return {
        ok: true, provider: 'Olostep', search_id: 'srch_test',
        links: opts.links || [
          { title: 'NASA weather satellite payloads', url: 'https://science.nasa.gov/weather', description: 'Camera and power budget for a weather imager', excerpt: 'A weather imager needs 0.8 kW and 40 kg.', content: 'x'.repeat(4000) },
          { title: 'ESA radar mapper mass', url: 'https://esa.int/radar', description: 'Radar mapper mass and power', excerpt: 'A radar mapper draws 1.2 kW.', content: 'y'.repeat(4000) }
        ]
      };
    }
  };
}

const reply = (content, calls) => ({
  message: { role: 'assistant', content: content == null ? null : content, tool_calls: calls },
  model: 'fake-nemotron', usage: { prompt_tokens: 100, completion_tokens: 20, total_tokens: 120 }
});
const call = (name, args) => [{
  id: 'c_' + name + '_' + Math.random().toString(36).slice(2, 8), type: 'function',
  function: { name, arguments: JSON.stringify(args || {}) }
}];

/* A scripted model that answers the kernel's report request on its own. */
function scripted(steps, seen) {
  let i = 0;
  return async messages => {
    if (seen) seen.push(JSON.parse(JSON.stringify(messages)));
    const last = messages[messages.length - 1];
    if (last && last.role === 'user' && /flight director report/i.test(String(last.content))) {
      return reply('Flight report: the simulator numbers above and the flight outcome are the only claims.');
    }
    const s = steps[Math.min(i, steps.length - 1)];
    i++;
    return typeof s === 'function' ? s(messages) : s;
  };
}

(async () => {
  await t('failed Olostep research advances the stage and cannot be retried with a rewritten query', async () => {
    const io = fakeIO();
    let providerCalls = 0;
    io.researchMission = async () => { providerCalls++; return { error: 'olostep_timeout' }; };
    const tools = A.makeTools(S, io);
    const first = await tools.run('research_mission', { query: 'weather satellite camera payload' });
    assert.strictEqual(first.error, 'olostep_timeout');
    assert.strictEqual(tools.phase(), 'plan', 'a failed attempt must not trap the stage machine in research');
    const second = await tools.run('research_mission', { query: 'weather satellite camera payload mass' });
    assert.strictEqual(second.error, 'research_attempt_limit');
    assert.strictEqual(providerCalls, 1, 'one mission gets one bounded proxy request, not repeated model retries');
    assert.strictEqual(tools.state.researchRequests, 1);
    assert.deepStrictEqual(tools.researchUrls(), []);
  });

  await t('successful Olostep evidence is cached only for the same query', async () => {
    const io = fakeIO();
    let providerCalls = 0;
    const original = io.researchMission;
    io.researchMission = async q => { providerCalls++; return original(q); };
    const tools = A.makeTools(S, io);
    const query = 'weather satellite camera payload';
    const first = await tools.run('research_mission', { query });
    const second = await tools.run('research_mission', { query });
    assert.strictEqual(first.links.length, 2);
    assert.strictEqual(second.cached, true);
    assert.strictEqual(providerCalls, 1);
    assert.strictEqual(tools.researchUrls().length, 2);
  });

  await t('LLM report citations are restricted to retrieved Olostep URLs', async () => {
    const tools = A.makeTools(S, fakeIO());
    await tools.run('research_mission', { query: 'weather satellite camera payload' });
    const report = A.enforceResearchProvenance(
      'NASA source https://science.nasa.gov/weather. Fake source https://example.com/fake.',
      tools
    );
    assert(report.includes('https://science.nasa.gov/weather'));
    assert(report.includes('[unverified link removed]'));
    assert(report.includes('Research provenance: live Olostep retrieval.'));
    const emptyTools = A.makeTools(S, fakeIO({ research: false }));
    const offline = A.enforceResearchProvenance('Claim https://example.com/fake', emptyTools);
    assert(!offline.includes('https://example.com/fake'));
    assert(offline.includes('no usable sources'));
  });

  await t('apply_design is not mission completion: the stage machine stays at launch', async () => {
    const tools = A.makeTools(S, fakeIO({ research: false }));
    await tools.run('evaluate_design', CAMERA);
    assert.strictEqual(tools.phase(), 'apply');
    const a = await tools.run('apply_design', CAMERA);
    assert.strictEqual(a.applied, true);
    assert.strictEqual(a.passes_all, true);
    assert.strictEqual(tools.phase(), 'launch', 'a passing pad is not a flown mission');
    assert(/NOT complete/.test(a.note));
    assert.strictEqual(a.next, 'launch');
    assert(tools.schema.some(x => x.function.name === 'launch'), 'launch must stay in the tool list');
  });

  await t('launch is refused for a design that fails a gate', async () => {
    const io = fakeIO({ research: false });
    const tools = A.makeTools(S, io);
    const a = await tools.run('apply_design', FAILING);
    assert.strictEqual(a.passes_all, false);
    const l = await tools.run('launch', {});
    assert(/Launch refused/.test(l.error), l.error);
    assert(/thrust to weight/.test(l.error), 'the refusal names the failing gate: ' + l.error);
    assert.strictEqual(tools.state.launched, false);
    assert.strictEqual(io.log.filter(x => x === 'launch').length, 0, 'no flight was started');
    assert.notStrictEqual(tools.phase(), 'report');
  });

  await t('a model that stops after apply_design is nudged until launch happens', async () => {
    const tools = A.makeTools(S, fakeIO({ research: false })), ev = [], seen = [];
    const llm = scripted([
      reply(null, call('evaluate_design', CAMERA)),
      reply('All checks pass, the design is applied. Done.', call('apply_design', CAMERA)),
      reply('All done.') // prose instead of a launch: must not be accepted
    ], seen);
    const r = await A.runAgent({ brief: 'weather camera to orbit', llm, tools, emit: e => ev.push(e) });
    assert.strictEqual(r.launched, true, 'the mission reached launch');
    assert.strictEqual(r.verified, true, 'the flight completed');
    assert.notStrictEqual(r.report, 'All done.', 'prose before launch must not become the final report');
    assert(/Flight report/.test(r.report), 'the final text came from the report request');
    const nudges = seen.flat().filter((m, i, all) => m.role === 'user' && /Not finished/.test(String(m.content)));
    assert(nudges.length >= 1, 'the model was told which stage was still open');
    assert(/stage LAUNCH/.test(nudges[0].content), 'the nudge names launch: ' + nudges[0].content);
    const launchCall = ev.find(e => e.type === 'result' && e.name === 'launch');
    assert.strictEqual(launchCall.result.outcome, 'ORBIT');
  });

  await t('a model that never applies or launches cannot end the run: the kernel flies it', async () => {
    const tools = A.makeTools(S, fakeIO({ research: false })), ev = [];
    const llm = scripted([
      reply(null, call('evaluate_design', CAMERA)),
      reply('Looks good to me.')
    ]);
    const r = await A.runAgent({ brief: 'weather camera to orbit', llm, tools, emit: e => ev.push(e), maxSteps: 7 });
    assert.strictEqual(r.launched, true);
    assert.strictEqual(r.verified, true);
    const kernels = ev.filter(e => e.type === 'call' && e.kernel).map(e => e.name);
    assert(kernels.indexOf('apply_design') >= 0 && kernels.indexOf('launch') >= 0, 'kernel applied and launched: ' + kernels.join(','));
    assert.strictEqual(r.stats.stage, 'report');
    assert(/Flight report/.test(r.report));
  });

  await t('the request budget is reserved for launch and flight verification', async () => {
    const tools = A.makeTools(S, fakeIO({ research: false })), ev = [];
    /* A model that only ever re-evaluates: every planning request is spent, and the kernel
       still has to end with a verified flight and an honest report. */
    let n = 0;
    const llm = async messages => {
      const last = messages[messages.length - 1];
      if (last && last.role === 'user' && /flight director report/i.test(String(last.content))) return reply('Report written after the flight.');
      n++;
      return reply(null, call('evaluate_design', CAMERA));
    };
    const r = await A.runAgent({ brief: 'weather camera to orbit', llm, tools, emit: e => ev.push(e), maxSteps: 5 });
    assert.strictEqual(n, 5, 'five planning requests');
    assert.strictEqual(r.stats.requests, 6, 'plus exactly one report request');
    assert.strictEqual(r.launched, true);
    assert.strictEqual(r.verified, true);
    assert.strictEqual(r.capped, false);
    assert(r.report.indexOf('Report written after the flight.') >= 0);
    assert(r.stats.tool_calls >= 7, 'five evaluations plus the kernel apply and launch: ' + r.stats.tool_calls);
    assert.strictEqual(r.stats.evals, 5);
  });

  await t('a failed flight is reported as the real failure, not as success', async () => {
    const io = fakeIO({ research: false, launch: () => ({ outcome: 'BREAKUP', apogee_km: 4.4, flight_time_s: 38, max_q_kpa: 61.2 }) });
    const tools = A.makeTools(S, io);
    const llm = scripted([
      reply(null, call('evaluate_design', CAMERA)),
      reply(null, call('apply_design', CAMERA)),
      reply(null, call('launch')),
      reply('The vehicle broke up at T+38 s under 61.2 kPa of dynamic pressure. No orbit was reached.')
    ]);
    const r = await A.runAgent({ brief: 'weather camera to orbit', llm, tools, emit: () => {} });
    assert.strictEqual(r.launched, true);
    assert.strictEqual(r.verified, true, 'the simulation did complete');
    const res = tools.state.flight;
    assert.strictEqual(res.outcome, 'BREAKUP');
    assert(/broke up/i.test(r.report));
    assert(/broke up/i.test(A.CAUSE.BREAKUP.replace(/^It /, 'It ')));
    assert.strictEqual(r.stats.stage, 'report');
  });

  await t('a flight that never completes is never reported as a success', async () => {
    const io = fakeIO({ research: false, launch: () => ({ outcome: 'TIMEOUT' }) });
    const tools = A.makeTools(S, io);
    const llm = scripted([
      reply(null, call('evaluate_design', CAMERA)),
      reply(null, call('apply_design', CAMERA)),
      reply(null, call('launch')),
      reply('Orbit achieved!') // must not be accepted: nothing was verified
    ]);
    const r = await A.runAgent({ brief: 'weather camera to orbit', llm, tools, emit: () => {}, maxSteps: 7 });
    assert.strictEqual(r.launched, true);
    assert.strictEqual(r.verified, false);
    assert(/Mission not completed/.test(r.report), r.report);
    assert(/no flight result is claimed/.test(r.report), r.report);
    assert(!/Orbit achieved/.test(r.report), 'unverified prose must not become the report');
    assert.strictEqual(r.capped, true);
  });

  await t('offline mode has no research stage and makes no research request', async () => {
    const io = fakeIO({ research: false });
    const tools = A.makeTools(S, io);
    assert.strictEqual(tools.phase(), 'plan', 'starts at planning, not research');
    const r = await tools.run('research_mission', { query: 'weather camera orbit payload power' });
    assert(/unavailable/i.test(r.error), r.error);
    assert.strictEqual(tools.state.researchRequests, 0);
    assert.strictEqual(io.queries.length, 0);
  });

  await t('each run is one brief: no text from another mission reaches the model', async () => {
    const seenA = [], seenB = [];
    const ioA = fakeIO(), ioB = fakeIO();
    await A.runAgent({ brief: 'Radar mapper to orbit, budget $1.2M, fastest build', llm: scripted([reply('done')], seenA), tools: A.makeTools(S, ioA), emit: () => {}, maxSteps: 4 });
    await A.runAgent({ brief: 'Put a weather camera in orbit as cheaply as possible', llm: scripted([reply('done')], seenB), tools: A.makeTools(S, ioB), emit: () => {}, maxSteps: 4 });
    const ua = seenA[0][1].content, ub = seenB[0][1].content;
    assert(/Radar mapper/.test(ua) && !/weather camera/i.test(ua), ua);
    assert(/weather camera/i.test(ub) && !/Radar mapper/i.test(ub), ub);
    assert.strictEqual(seenA[0].length, 2, 'a run starts from system + one brief');
    /* The local solver researches each brief separately, never the concatenation. */
    const pa = A.parseBrief('Radar mapper to orbit, budget $1.2M, fastest build');
    const pb = A.parseBrief('Put a weather camera in orbit as cheaply as possible');
    assert.deepStrictEqual(pa.instruments, ['radar']);
    assert.deepStrictEqual(pb.instruments, ['camera']);
    assert.strictEqual(pa.budget, 1200000);
    assert.strictEqual(pb.budget, null);
    assert.strictEqual(pa.priority, 'time');
    assert.strictEqual(pb.priority, 'cost');
  });

  await t('model-facing research evidence is short, and repeats are not paid for twice', async () => {
    const io = fakeIO();
    const tools = A.makeTools(S, io);
    const res = await tools.run('research_mission', { query: 'weather imager orbit payload power' });
    const sent = A.forModel('research_mission', res);
    const s = JSON.stringify(sent);
    assert.strictEqual(sent.sources.length, 2);
    assert(sent.sources[0].content.length <= 1400, 'page extracts sent to the model are capped');
    assert.strictEqual(sent.sources[0].content_source, 'search_snippet', 'snippet provenance is explicit');
    assert(sent.sources[0].excerpt.length <= 260);
    assert(s.length < 2600, 'evidence payload is compact, ' + s.length + ' chars');
    assert(s.length < JSON.stringify(res).length, 'much smaller than the tool result');
    const again = await tools.run('research_mission', { query: 'weather imager orbit payload power' });
    assert.strictEqual(again.cached, true, 'duplicate query served from the run cache');
    assert.strictEqual(tools.state.researchRequests, 1, 'Olostep was called once');
    assert.strictEqual(io.queries.length, 1);
  });

  await t('old tool payloads are compacted and usage is measured, not invented', async () => {
    const tools = A.makeTools(S, fakeIO({ research: false })), ev = [], sizes = [];
    let last = null;
    const llm = async messages => {
      const tail = messages[messages.length - 1];
      if (tail && tail.role === 'user' && /flight director report/i.test(String(tail.content))) return reply('Report.');
      last = JSON.parse(JSON.stringify(messages));
      sizes.push(JSON.stringify(messages).length);
      return reply(null, call('evaluate_design', CAMERA));
    };
    const r = await A.runAgent({ brief: 'weather camera to orbit', llm, tools, emit: e => ev.push(e), maxSteps: 8 });
    const toolMsgs = last.filter(m => m.role === 'tool');
    assert(toolMsgs.length >= 7, 'tool history kept: ' + toolMsgs.length);
    const old = toolMsgs.slice(0, toolMsgs.length - 4);
    assert(old.length >= 3, 'there is old history to compact');
    assert(old.every(m => m.content.length < 400), 'old results become one-line digests');
    assert(/^evaluate_design: PASSES/.test(old[0].content), old[0].content);
    const earlyStep = sizes[3] - sizes[2];
    const lateStep = sizes[sizes.length - 1] - sizes[sizes.length - 2];
    assert(lateStep < earlyStep * 0.7, 'compacted growth is much smaller than full-payload growth: ' + sizes.join(','));
    assert(sizes[sizes.length - 1] < 8000, 'eight planning turns stay small: ' + sizes.join(','));
    /* Instrumentation: 8 planning requests + 1 report request, each 100 in / 20 out. */
    assert.strictEqual(r.stats.requests, 9);
    assert.strictEqual(r.stats.prompt_tokens, 900);
    assert.strictEqual(r.stats.completion_tokens, 180);
    assert.strictEqual(r.stats.total_tokens, 1080);
    assert(r.stats.duration_ms >= 0);
    assert.strictEqual(r.stats.research_requests, 0);
    assert.strictEqual(r.stats.verified, true);
    assert(!/estimated|price|usd_cost|cost_estimate/i.test(JSON.stringify(r.stats)), 'no invented cost figures');
    assert.strictEqual(r.model, 'fake-nemotron');
    assert(ev.some(e => e.type === 'stats'), 'stats are emitted for the panel');
    assert(ev.some(e => e.type === 'phase' && e.phase === 'launch'), 'stage transitions are emitted');
  });

  await t('suggest_fixes leads with a passing joint-search candidate when one change is not enough', async () => {
    const tools = A.makeTools(S, fakeIO({ research: false }));
    await tools.run('set_budget', { budget_usd: 1000000 });
    const s = await tools.run('suggest_fixes', FAILING);
    assert(s.candidates.length > 0);
    assert.strictEqual(s.candidates[0].passes_all, true, 'a radar + spectrometer design at $1M is feasible, so the search must find it');
    assert.strictEqual(s.candidates[0].joint, true);
    assert.strictEqual(s.candidates[0].design.parts.radar, 1);
    assert.strictEqual(s.candidates[0].design.parts.spectrometer, 1);
    assert(s.searched > 100, 'the joint search is reported: ' + s.searched);
  });

  await t('with no passing design the kernel searches the catalog and still flies the mission', async () => {
    const tools = A.makeTools(S, fakeIO({ research: false })), ev = [];
    await tools.run('set_budget', { budget_usd: 1000000 });
    const llm = async messages => {
      const tail = messages[messages.length - 1];
      if (tail && tail.role === 'user' && /flight director report/i.test(String(tail.content))) return reply('Kernel search report.');
      return reply(null, call('evaluate_design', FAILING));
    };
    const r = await A.runAgent({ brief: 'radar and spectrometer science mission, budget $1M', llm, tools, emit: e => ev.push(e), maxSteps: 4 });
    assert.strictEqual(r.launched, true, 'the flight happened');
    assert.strictEqual(r.verified, true);
    assert(ev.some(e => e.type === 'kernel' && /searched \d+ catalog variants/.test(e.text)), 'the kernel says what it did');
    assert(ev.some(e => e.type === 'call' && e.kernel && e.name === 'launch'), 'the launch is in the trace');
    const applied = tools.state.applied.design;
    assert.strictEqual(applied.parts.radar, 1, 'the payload the brief needs is kept');
    assert.strictEqual(applied.parts.spectrometer, 1);
    assert(tools.state.appliedCheck.passes_all);
    assert(tools.state.appliedCheck.cost_usd <= 1000000, 'inside the brief budget');
    assert.strictEqual(r.capped, false);
    assert.strictEqual(r.stats.stage, 'report');
  });

  await t('stage hints cover every state the kernel can be in', async () => {
    const tools = A.makeTools(S, fakeIO({ research: false }));
    const seen = [];
    const llm = async messages => { seen.push(messages[messages.length - 1].content); return reply('x'); };
    await A.runAgent({ brief: 'weather camera', llm, tools, emit: () => {}, maxSteps: 5 });
    const hint = seen.find(x => /Not finished/.test(String(x)));
    assert(hint && /stage PLAN/.test(hint), 'first open stage is PLAN: ' + hint);
    assert(/get_catalog/.test(hint), 'the hint names the missing tool');
  });

  console.log('\n' + passed + ' checks passed' + (process.exitCode ? ', with failures' : ''));
})();
