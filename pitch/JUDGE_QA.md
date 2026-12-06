# Judge Q&A preparation

Each answer: direct answer, technical explanation, evidence, limitation.

**1. Is the delta-v right?** *Answer:* It is ideal, loss-free delta-v. *Explanation:* Δv = Isp·g₀·ln(m₀/m₁) integrated from the same thrust and mass-flow model the flight uses (`README.md`, physics scope). *Evidence:* `tests/engineering.js`. *Limitation:* Gravity and drag losses are applied separately in the flight, not in this figure.

**2. How is drag modelled?** *Answer:* Simply. *Explanation:* Main simulator uses a constant Cd·A = 1.0 m² (`DRAG_CDA`) with exponential density. The Workshop uses a nose-shape coefficient plus fin and booster area. *Limitation:* No Mach dependence; main simulator ignores vehicle shape.

**3. Is "orbit" real orbit?** *Answer:* No, it is a 100 km altitude goal. *Explanation:* `TARGET_ALT = 100000` in `src/sim.js`; ascent is vertical with no horizontal velocity. *Limitation:* We state this on the slide; real insertion is future work.

**4. Gravity assumptions?** *Answer:* Point-mass, altitude-dependent. *Explanation:* g = g₀(R/(R+h))² per body (Earth, Moon, Mars). *Limitation:* No rotation or oblateness.

**5. Propulsion model?** *Answer:* Parts have fixed thrust and Isp; Workshop engines use F = Cf·Pc·At. *Explanation:* Cf = 1.45 + 0.15·ln(ε), sea-level thrust reduced by ambient pressure × exit area, mass flow F/(Isp·g₀). *Evidence:* `tests/workshop.js` (doubling throat radius roughly quadruples thrust). *Limitation:* Empirical simplifications, not chamber chemistry.

**6. Why should we trust a pass?** *Answer:* Gates are explicit and tested. *Explanation:* Thrust-to-weight ≥ 1.2, mass ≤ 5,000 kg, cost ≤ $1M, net power > 0, 3 g liftoff load. *Evidence:* golden examples A/B/C. *Limitation:* A pass means "meets this game's rules", not flight readiness.

**7. How accurate is the flight simulation?** *Answer:* Educational accuracy only. *Explanation:* Fixed 0.05 s step, vertical 1-D ascent. *Limitation:* Not a high-fidelity simulator; no guidance, heating or aerodynamic stability in the main flight.

**8. How is it validated?** *Answer:* By regression tests, not by real launch data. *Evidence:* 59 engineering, 70 workshop, 14 agent-core, 17 agent-flow and 42 proxy checks pass on this branch. *Limitation:* No comparison to published flights yet.

**9. Can the AI make things up?** *Answer:* It cannot pass a gate by assertion. *Explanation:* The agent must call `evaluate_design` and `launch`; the report quotes tool results. *Evidence:* `tests/agent-core.js`, `agent-flow.js`. *Limitation:* Plan quality and wording are model-dependent.

**10. Research provenance?** *Answer:* Unreturned links are stripped. *Explanation:* `enforceResearchProvenance` removes URLs the research tool did not return. *Evidence:* `tests/agent-flow.js`. *Limitation:* We verify provenance, not source correctness.

**11. Why these technologies?** *Answer:* Static, testable and keyless by default. *Explanation:* Plain JS generated into one `index.html`; Three.js for 3D; two serverless proxies keep keys server-side. *Limitation:* Large generated file.

**12. Scalability?** *Answer:* Simulation is client-side. *Explanation:* Server cost scales only with agent calls. *Limitation:* No accounts or cloud saves.

**13. Known limitations?** *Answer:* Constant drag, vertical ascent, 100 km as orbit, no validation data, UI e2e not re-run for this deck, live LLM and research not exercised in the build environment.

**14. What next?** *Answer:* Shape-dependent drag, pitch-over and real orbital insertion, validation against published launches, richer telemetry, more mission environments.
