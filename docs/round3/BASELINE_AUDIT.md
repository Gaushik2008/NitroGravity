# Baseline Audit

## Repository state

- Checkout: `https://github.com/Gaushik2008/NitroGravity`
- Audited branch: `main`, commit `795e61ef110b2dd4920e178eeee7392de4bda198`.
- Development branch: `round3-readiness`, based on `main`.
- `freebuff` resolves to `46064414f048c761cdf120745011be8e28b9f73e`, the merge base/ancestor of `main`; `main` contains later engineering commits.
- Initial checkout was clean. No `AGENTS.md`, npm manifest, or GitHub Actions workflow was found.
- The committed `index.html` is generated from `src/` by `node build.js`; Vercel runs that build command. Provider functions live under `api/`.

## Architecture

```mermaid
flowchart LR
  Browser[Generated index.html and browser UI] --> Sim[src/sim.js deterministic model]
  Browser --> Workshop[src/workshop.js and src/wsview.js]
  Browser --> Agent[src/agent-core.js and agent-ui.js]
  Agent --> Proxy[api/agent.js]
  Agent --> Research[api/research.js]
  Proxy --> NVIDIA[NVIDIA compatible provider]
  Research --> Olostep[Olostep]
  Build[build.js] --> Browser
```

## Confirmed capabilities

The repository contains a browser-based engineering and flight experience, deterministic simulator, hand-modelled workshop, mission agent, server-side provider proxies, sourced research path, generated application page, and many Node test scripts. Budget constraints are defined in `src/sim.js`; its competition profile and default are $1,000,000. The README itself identifies that amount as a competition ceiling, not a universal rule.

## Confirmed findings

- **P1 — Misleading ascent terminology:** several interface and agent strings equated 100 km altitude with orbit, although mission reports and model limitations elsewhere say orbital insertion is not verified. Human-facing terminology is being corrected while retaining the internal `ORBIT` outcome for compatibility.
- **P1 — Browser lifecycle tests unavailable in this checkout:** `tests/flight-lifecycle.js` requires `jsdom`, which is not declared in a package manifest and is not installed. The same limitation affects `tests/ui-e2e.js`.
- **P2 — No automated CI workflow or dependency manifest:** tests are individually invoked with Node, but a clean reproducible installation/test command is not supplied.
- **P2 — No baseline browser profiling or screenshot evidence:** no browser automation dependency is available in the checkout.
- **P3 — Historical docs use “orbit” as shorthand:** presentation and test narratives conflate a vertical ascent milestone and orbital insertion. Internal enums/tests have compatibility use and require careful migration rather than blind replacement.

## Previously reported issues checked

- **Budget discrepancy:** current source uses centralized `COMPETITION`/`DEFAULT_BUDGET`; engineering tests confirm $1,000,000 and verify over-cap costs fail even with a higher mission budget. The UI/workshop refer to the same cap. Official Round 3 limits were not supplied.
- **Moon atmosphere / gravity:** engineering tests confirm the Moon uses zero atmospheric density and destination-specific gravity. Earth gravity is computed by altitude; current tests cover the Earth 100 km value.
- **Reported flight lifecycle failures:** no prior result was available to reproduce. This environment cannot run that suite until `jsdom` is provided.

## Baseline checks actually run

- `node build.js`: passed; generated `index.html` was reported as 433 KB.
- `node tests/engineering.js`: 59 passed, 0 failed.
- `node tests/workshop.js`: 70/70 passed.
- `node tests/engineering-ref.js`: passed during this run, including mass conservation, finite state, repeatability, input rejection, and report verdict assertions.
- `node tests/agent-core.js`: initially 14 checks passed before terminology changes; rerun required after the compatibility fix.
- `node tests/agent-flow.js`: 17 checks passed.
- `node tests/model-api.js`: 10 checks passed.
- `node tests/proxy-http.js`: 42 checks passed, 0 failed, 0 unhandled handler exceptions (completed after the initial baseline note).
- `node tests/flight-lifecycle.js`: blocked immediately: `Cannot find module 'jsdom'`.
- `node tests/ui-e2e.js`: not yet verified; expected same missing dependency, not counted as passed.

## Security snapshot

Provider calls are server-side and API keys are read from server environment variables. The API handlers bound input lengths, apply timeouts, and sanitize returned source URLs; research results are deduplicated and attributed. Risks needing review include in-memory per-instance rate limits, user-supplied tool schemas forwarded to the model proxy, broad compatibility aliases for provider keys, and downstream rendering of AI/research content. This is a source review, not a security certification or completed automated scan.

## Backlog

1. **P1:** Remove misleading orbit-success copy and lock the correct milestone wording with tests.
2. **P1:** Establish reproducible dependency/test setup for browser suites and report baseline failures.
3. **P2:** Add single-source competition profiles and document historical versus official constraints.
4. **P2:** Finish API, rendering lifecycle, accessibility, and import/export review with tests.
5. **P2:** Measure browser load/render behavior using repeatable automation.
6. **P3:** Refresh README, demo and judge materials from verified implementation evidence.
