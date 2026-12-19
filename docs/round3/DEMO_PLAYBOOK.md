# Demo Playbook

Use a current browser with the hosted production app or run locally with `node build.js` and a static server. The hosted deployment was not changed as part of this work.

1. Start in the mission view and explain the workflow: configure, calculate, evaluate, simulate, learn.
2. Open the 3D Workshop, load a template, change a part, and inspect the design checks. Call workshop screens conceptual.
3. Open the deterministic engineering panel and show mass, thrust-to-weight, power, cost, budget profile, and assumptions.
4. Run an existing scenario. Describe the result as a simulated ascent and 100 km milestone; show constraint verdict separately from flight altitude.
5. Open the debrief and explain a failed gate or simulated failure using the current result.
6. Open Mission Control. If live AI is unavailable, use its offline solver and explicitly identify it as offline.
7. If research is configured, show returned source titles/URLs and explain that retrieval does not independently validate claims. If unavailable, say no live research result is available.

## Offline-safe path

Use the local deterministic simulator and offline agent fallback. Do not imply that an offline answer came from NVIDIA or that a research citation was retrieved. Avoid relying on live provider availability during judging.

## Known demo constraints

Browser E2E and a fresh-browser rehearsal were blocked in this engineering environment by missing `jsdom`/browser automation. Rehearse the hosted UI manually before a judged presentation. Never describe a 100 km crossing as orbital insertion.
