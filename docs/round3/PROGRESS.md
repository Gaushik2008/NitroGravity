# Round 3 Readiness Progress

## Phase 0 — Baseline discovery and architecture audit

- Status: In progress; source terminology correction implemented.
- Issues: 100 km outcome described as orbit in UI/agent copy; no package manifest/CI; browser tests blocked by absent `jsdom`.
- Root causes: legacy `ORBIT` internal enum was also used as presentation text; test dependencies are not recorded.
- Changes: Created `round3-readiness` from `main`; documented verified baseline and branch rationale in `BASELINE_AUDIT.md`.
- Files: `docs/round3/BASELINE_AUDIT.md`, `docs/round3/PROGRESS.md`.
- Tests: build passed; engineering 59/59; workshop 70/70; engineering-ref passed; agent-flow 17 passed; model-api 10 passed; lifecycle blocked by missing `jsdom`; proxy run incomplete.
- Limits/blockers: Browser suite cannot run without dependency; no live provider credentials used.
- Commit: pending.
- Next: finish milestone correction and test baseline, then continue engineering, simulation, API, renderer and documentation review.

## Phase 2 — Simulation terminology (partial)

- Status: In progress.
- Issues: UI labels 100 km as orbit, including recent-launch examples and agent explanations.
- Root causes: outward copy directly reflected an internal outcome enum.
- Changes: Updated main status/debrief, workshop debrief, report outcome/verdict, engineering advice and agent explanations while keeping the enum for compatibility.
- Files: `src/app.js`, `src/sim.js`, `src/wsview.js`, `src/agent-core.js`, `tests/engineering-ref.js`, `tests/flight-lifecycle.js`.
- Tests: `engineering-ref.js` and `agent-core.js` passed after changes; all scanned `src/` copy no longer uses ascent success as orbit.
- Limits/blockers: internal outcome remains `ORBIT` for compatibility; historical docs/test names still include shorthand.
- Commit: pending.
- Next: complete all user-facing terminology and test/build verification.

## Phase 11 — Demonstration scenario verification (source scenarios)

- Status: Complete for current deterministic examples.
- Issues: Historical figures were not proof of current outputs.
- Root causes: Scenario inputs/results differ across main simulator and workshop.
- Changes: Reran `tests/sim-golden.js`; recorded A 2,770 kg/$720,000/TWR 1.10/-1.5 kW/pad failure; B 2,900 kg/$590,000/TWR 1.58/+1.5 kW/106.5 km; C 4,420 kg/$1,327,500/TWR 1.98/-0.5 kW/107.4 km power failure.
- Files: `docs/round3/SIMULATION_VALIDATION.md`, `docs/round3/PROGRESS.md`.
- Tests: `tests/sim-golden.js` completed and printed the above; values are not hardcoded.
- Limitations: Workshop templates are separate scenarios; no browser demo rehearsal available.
- Commit: pending.
- Next: full browser/security/performance coverage remains blocked or unavailable.
