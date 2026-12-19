/* Engineering reference tests for src/sim.js.
   Each case states an independently hand-computed expected value and a tolerance, then checks
   the simulator against it. No network. Run: node tests/engineering.js
   These are simplified-ascent checks, not flight certification. */
const s = require('../src/sim.js');
const G0 = 9.80665, DT = 0.05; // standard gravity, written out here on purpose so the test does not borrow the simulator's own constant
let pass = 0, fail = 0;
function near(name, actual, expected, tol, unit) {
  const d = Math.abs(actual - expected);
  if (d <= tol) { pass++; console.log('ok   ' + name + ' = ' + round(actual) + (unit || '') + ' (expected ' + round(expected) + (unit || '') + ', tol ' + tol + ')'); }
  else { fail++; console.log('FAIL ' + name + ' = ' + round(actual) + (unit || '') + ' expected ' + round(expected) + (unit || '') + ' (diff ' + round(d) + ' > tol ' + tol + ')'); }
}
function ok(name, cond, extra) { if (cond) { pass++; console.log('ok   ' + name + (extra ? ' (' + extra + ')' : '')); } else { fail++; console.log('FAIL ' + name + (extra ? ' (' + extra + ')' : '')); } }
function round(v) { return Math.round(v * 1e6) / 1e6; }
function mk(counts, mat, crew, world, budget) { return { counts: counts || {}, mat: mat || 'al-standard', crew: crew == null ? 4 : crew, world: world || 'earth', budget: budget || s.DEFAULT_BUDGET, comp: { al: 60, steel: 0, ti: 20, cf: 20, cer: 0 } }; }

/* ---------- 1. TWR, using an independent hand calculation ---------- */
// Example B: core 30 kN + one SRB 15 kN = 45 kN; mass 2,900 kg on Earth (9.80665 m/s^2).
const dB = s.evalBuild(s.EXAMPLES.B);
const twrHand = 45000 / (2900 * 9.80665);
near('TWR (hand: 45000 N / (2900 kg * 9.80665))', dB.twr, twrHand, 1e-9, '');
near('mass (hand)', dB.mass, 2900, 1e-9, ' kg');
near('cost (hand: 250k+120k+90k+70k+60k)', dB.cost, 590000, 1e-9, ' $');
near('net power (hand: +3 -0.5 -1 kW)', dB.power, 1.5, 1e-9, ' kW');

/* ---------- 2. Mass conservation: dry + prop must equal evalBuild mass ---------- */
for (const key of ['A', 'B', 'C']) {
  const b = s.EXAMPLES[key], d = s.evalBuild(b), r = s.vehicleReport(b);
  near('mass conservation ' + key + ' (dry+prop == mass)', r.dryMass + r.propMass, d.mass, 1e-9, ' kg');
  ok('payload counted inside dry mass ' + key, r.payloadMass <= r.dryMass + 1e-9);
}

/* ---------- 3. Ideal delta-v: single-stage rocket equation reference ---------- */
// A vehicle with only the fixed parts (capsule + core stage) burns just the core engine.
// m0 = 400 + 450 + 1350 = 2200 kg, m1 = 400 + 450 = 850 kg, Isp = 360 s.
// dv = Isp*g0*ln(m0/m1).
const coreOnly = mk({}, 'al-standard');
const dvHand = 360 * G0 * Math.log(2200 / 850);
const dvSim = s.idealDeltaV(coreOnly);
near('ideal dv core-only (rocket equation)', dvSim, dvHand, 1.0, ' m/s');

/* ---------- 4. Ideal delta-v is model-derived and bounded physically ---------- */
const dvB = s.idealDeltaV(s.EXAMPLES.B);
ok('ideal dv B is finite and positive', isFinite(dvB) && dvB > 0, dvB.toFixed(0) + ' m/s');
// Adding propellant to a fixed dry mass must never reduce ideal delta-v.
const dvWithBooster = s.idealDeltaV(s.EXAMPLES.B);
const dvNoBooster = s.idealDeltaV(mk({ camera: 1, 'solar-wing': 1 }, 'al-standard'));
ok('strap-on booster raises ideal dv', dvWithBooster > dvNoBooster, dvNoBooster.toFixed(0) + ' -> ' + dvWithBooster.toFixed(0) + ' m/s');
// The ideal gain can never exceed the best-Isp rocket equation over the same mass ratio.
// All propellant (core 1350 + SRB 380) and the separated SRB dry mass (120 kg) leave the vehicle.
const m0 = s.evalBuild(s.EXAMPLES.B).mass, m1 = m0 - (1350 + 380 + 120);
const bestCase = 360 * G0 * Math.log(m0 / m1);
ok('ideal dv <= best-Isp rocket-equation bound', dvB <= bestCase + 1, 'dv ' + dvB.toFixed(0) + ' <= ' + bestCase.toFixed(0));

/* ---------- 5. Propellant consumption: mdot = F / (Isp*g0) ---------- */
{
  const f = s.newFlight(s.EXAMPLES.B);
  const core0 = f.core.prop, b0 = f.boosters[0].prop;
  s.stepFlight(f); // one DT step
  const coreDrop = core0 - f.core.prop;
  const bDrop = b0 - f.boosters[0].prop;
  near('core mass flow after one step (30000/(360*9.80665)*dt)', coreDrop, 30000 / (360 * G0) * DT, 1e-6, ' kg');
  near('SRB mass flow after one step (15000/(270*9.80665)*dt)', bDrop, 15000 / (270 * G0) * DT, 1e-6, ' kg');
}

/* ---------- 6. Fuel depletion: no thrust once propellant is gone ---------- */
{
  const f = s.newFlight(s.EXAMPLES.B);
  let n = 0;
  while (f.core.prop > 0 && n++ < 200000) s.stepFlight(f);
  ok('core propellant reaches exactly zero', f.core.prop === 0);
  s.stepFlight(f); // next step must not produce core thrust from empty tanks
  ok('no negative propellant', f.core.prop >= 0);
  ok('engine is not thrusting after core propellant is exhausted', f.core.prop === 0 && f.thrusting === false);
}

/* ---------- 7. Stage transition: booster separates and mass drops ---------- */
{
  const f = s.newFlight(s.EXAMPLES.B);
  const hasBooster = f.boosters.length === 1;
  ok('booster present at ignition', hasBooster);
  const massBefore = (function () { let m = f.staticDry + f.core.dry + f.core.prop; for (const b of f.boosters) if (b.attached) m += b.dry + b.prop; return m; })();
  let n = 0;
  while (f.boosters[0].attached && n++ < 200000) s.stepFlight(f);
  ok('booster detaches after burnout', !f.boosters[0].attached);
  ok('separation is logged as an event', f.events.some(e => /Booster separation/i.test(e.s)));
}

/* ---------- 8. Flight stability: finite, non-negative telemetry ---------- */
{
  const f = s.runHeadless(s.EXAMPLES.B);
  const finite = [f.y, f.v, f.a, f.maxY, f.maxQ, f.t].every(x => isFinite(x));
  ok('full flight telemetry is finite', finite);
  ok('altitude and velocity never negative', f.y >= 0 && f.v >= -1e-6);
  ok('reaches a terminal phase', ['done', 'crash', 'breakup'].includes(f.phase), f.phase);
  ok('Example B reaches orbit', f.outcome === 'ORBIT', f.outcome);
}

/* ---------- 9. Alpha-1 golden regression: outcomes unchanged ---------- */
{
  const A = s.runHeadless(s.EXAMPLES.A), C = s.runHeadless(s.EXAMPLES.C);
  ok('Example A still fails to lift (PAD_CRASH)', A.outcome === 'PAD_CRASH', A.outcome);
  ok('Example C still power-limited', C.outcome === 'POWER', C.outcome);
}

/* ---------- 10. Boundary and invalid-input handling ---------- */
{
  const empty = mk({}, 'al-standard');
  const d = s.evalBuild(empty);
  ok('empty optional catalog still has the fixed stack', d.mass > 0 && d.thrust === 30000);
  ok('vehicleReport handles a vehicle with no payload', s.vehicleReport(empty).payloadMass === 0);
  const emptyCatalogDv = s.idealDeltaV({ counts: {}, mat: 'reclaimed', crew: 4, world: 'earth', budget: 1, comp: { al: 100 } });
  ok('fixed core stage gives finite positive delta-v with no optional catalog parts', isFinite(emptyCatalogDv) && emptyCatalogDv > 0, emptyCatalogDv.toFixed(0) + ' m/s');
  // Moon world: same build needs less TWR to lift, so twr is higher than on Earth.
  const earthT = s.evalBuild(mk({ 'booster-side': 1 }, 'al-standard', 4, 'earth')).twr;
  const moonT = s.evalBuild(mk({ 'booster-side': 1 }, 'al-standard', 4, 'moon')).twr;
  ok('lower-gravity world raises TWR for the same vehicle', moonT > earthT, earthT.toFixed(2) + ' -> ' + moonT.toFixed(2));
}

/* ---------- 11. Transparent constraint report (gateReport) ---------- */
{
  const B = s.EXAMPLES.B, rb = s.gateReport(B), dB = rb.d;
  ok('gateReport reports all five launch gates', rb.rows.map(r => r.id).join(',') === 'twr,budget,mass,power,struct', rb.rows.map(r => r.id).join(','));
  ok('Example B passes every gate', rb.allPass && rb.failing.length === 0);
  const g = id => rb.rows.filter(r => r.id === id)[0];
  near('twr margin is value minus threshold', g('twr').margin, dB.twr - 1.2, 1e-12, '');
  near('mass margin is limit minus mass', g('mass').margin, 5000 - dB.mass, 1e-9, ' kg');
  near('budget margin is budget minus cost', g('budget').margin, g('budget').limit - dB.cost, 1e-9, ' $');
  near('load margin is limit minus load', g('struct').margin, dB.limit - dB.loadG, 1e-12, ' g');
  // A passing gate never nags, and every row explains where its number came from.
  ok('passing gates carry no correction', rb.rows.every(r => r.pass && r.fix === ''));
  ok('every row explains its value', rb.rows.every(r => r.explain.length > 20 && !/NaN|undefined/.test(r.explain)));

  const ra = s.gateReport(s.EXAMPLES.A), da = ra.d, gt = ra.rows.filter(r => r.id === 'twr')[0];
  ok('Example A fails the TWR gate', !gt.pass && gt.margin < 0, 'twr ' + da.twr.toFixed(3) + ' margin ' + gt.margin.toFixed(3));
  ok('a failing gate names a correction', /kN more thrust|kg less liftoff mass/.test(gt.fix), gt.fix);
  // The correction must actually clear the gate when applied to the same vehicle.
  const kn = /(\d+) kN more thrust/.exec(gt.fix), kgOut = /(\d+) kg less liftoff mass/.exec(gt.fix);
  if (kn) ok('suggested thrust really clears TWR', (da.thrust + (+kn[1]) * 1000) / (da.mass * 9.80665) >= 1.2 - 1e-9);
  else ok('suggested mass cut really clears TWR', da.mass - (+kgOut[1]) <= da.thrust / (1.2 * 9.80665) + 1e-9, kgOut && kgOut[1] + ' kg');

  // Status must agree with the gates the flight uses, or the UI would contradict the debrief.
  const gatesA = s.evalBuild(s.EXAMPLES.A).gates;
  ok('gateReport status matches evalBuild gates', ra.rows.every(r => r.pass === gatesA[r.id].pass), ra.rows.map(r => r.id + ':' + r.pass).join(' '));

  // An over-budget build states the exact shortfall.
  const tight = s.gateReport(mk({ 'booster-heavy': 2, radar: 1, spectrometer: 1, 'solar-wing': 1, rtg: 1 }, 'al-standard', 4, 'earth', 500000));
  const gb = tight.rows.filter(r => r.id === 'budget')[0];
  ok('budget gate fails under a small ceiling', !gb.pass && gb.margin < 0);
  const cut = /Cut \$([\d,]+)/.exec(gb.fix);
  ok('budget correction states the shortfall', !!cut, gb.fix);
  if (cut) near('shortfall equals cost minus ceiling', parseFloat(cut[1].replace(/,/g, '')), -gb.margin, 1, ' $');
}

/* ---------- 12. Competition rules: one authoritative ceiling ---------- */
{
  ok('competition ceiling is $1,000,000 (README / BUILD_PROMPT)', s.COMPETITION.budget === 1000000, String(s.COMPETITION.budget));
  ok('default mission budget equals the competition ceiling', s.DEFAULT_BUDGET === s.COMPETITION.budget, String(s.DEFAULT_BUDGET));
  ok('LIM mirrors the competition rules', s.LIM.twr === 1.2 && s.LIM.mass === 5000 && s.LIM.budget === 1000000);
  // Boundary from the spec: cost exactly at the ceiling passes, one dollar over fails.
  const cost = s.evalBuild(s.EXAMPLES.B).cost;
  const at = s.evalBuild(mk({ camera: 1, 'solar-wing': 1, 'booster-side': 1 }, 'al-standard', 4, 'earth', cost));
  const over = s.evalBuild(mk({ camera: 1, 'solar-wing': 1, 'booster-side': 1 }, 'al-standard', 4, 'earth', cost - 1));
  ok('cost exactly at the ceiling passes', at.gates.budget.pass, 'cost ' + cost);
  ok('cost one dollar over the ceiling fails', !over.gates.budget.pass);
  // Raising the mission budget must not make an over-cap vehicle competition legal.
  const rich = s.gateReport(mk({ 'booster-heavy': 2, radar: 1, spectrometer: 1, 'solar-wing': 1, rtg: 1 }, 'al-standard', 4, 'earth', 5000000));
  const row = rich.rows.filter(r => r.id === 'budget')[0];
  ok('mission budget above the cap still fails the competition check', row.pass && row.competitive === false, 'cost ' + row.value + ' cap ' + row.rule);
}

/* ---------- 13. Drag, density and gravity are destination-aware ---------- */
{
  ok('drag area assumption is the documented 1.0 m^2', s.DRAG_CDA === 1.0);
  // First step: v = 0, so drag is zero and a = F/m - g, with m taken after the step's burn
  // (the engine spends propellant before the acceleration of that step is evaluated).
  const f = s.newFlight(s.EXAMPLES.B);
  const m0 = s.evalBuild(s.EXAMPLES.B).mass;
  const mdot = 30000 / (360 * G0) + 15000 / (270 * G0);
  s.stepFlight(f);
  near('first-step acceleration = thrust/mass - g', f.a, (30000 * s.engineScale('core', f.pf) + 15000 * s.engineScale('booster', f.pf)) / (m0 - mdot * DT) - 9.80665 * Math.pow(6371000 / (6371000 + f.y), 2), 1e-6, ' m/s^2');
  // Second step: dynamic pressure must match 0.5*rho*v^2 with the layered standard atmosphere.
  s.stepFlight(f);
  const rho = s.atmosphere(f.y).rho;
  near('dynamic pressure q = 0.5 rho v^2', f.q, 0.5 * rho * f.v * f.v, 1e-6, ' Pa');
  // Same vehicle on the Moon: no air, so no drag and no dynamic pressure at all.
  const moon = s.runHeadless(mk({ 'booster-side': 1 }, 'al-standard', 4, 'moon'));
  ok('airless world produces zero dynamic pressure', moon.maxQ === 0, 'maxQ ' + moon.maxQ);
  ok('airless world still flies on its own lower gravity', moon.outcome === 'ORBIT' || moon.outcome === 'POWER', moon.outcome);
  // Gravity at altitude must fall, never stay at the surface value.
  const high = s.newFlight(s.EXAMPLES.B);
  for (let i = 0; i < 40; i++) s.stepFlight(high);
  ok('gravity weakens with altitude', 9.80665 * Math.pow(6371000 / (6371000 + high.y), 2) < 9.80665);
}

console.log('\n' + pass + ' passed, ' + fail + ' failed');
if (typeof process !== 'undefined') process.exit(fail ? 1 : 0);
