# Verification report

Date: 2026-12-06. Branch `claude/pitch-experience`. No production deployment was made; `main` was not modified.

## Tests run on this branch

| Command | Result |
|---|---|
| `node tests/engineering.js` | 59 passed, 0 failed |
| `node tests/workshop.js` | 70 / 70 |
| `node tests/agent-core.js` | 14 checks passed |
| `node tests/agent-flow.js` | 17 checks passed |
| `node tests/proxy-http.js` | 42 passed, 0 failed |
| `node tests/sim-golden.js` | Passed (A crash, B orbit, C power) |
| `node tests/user-material.js`, `node tests/rocketimg.js` | Passed |

## Presentation checks (headless Chromium, 1366x768 and 390x800)

- 12 sections present; ArrowRight/ArrowLeft, Chapters overview jumps (chapters 9, 4, 12, 1, 7 verified), Notes toggle, full-screen button wired, rocket-equation calculator responds, architecture nodes show details.
- All images load; all in-page anchors resolve; no page errors; no horizontal overflow at 390 px after the table fix.

## Not done or incomplete

- `tests/ui-e2e.js` and `tests/flight-lifecycle.js` need jsdom, unavailable here. Not re-run.
- Live Nemotron and Olostep calls were not made.
- The Three.js launch pad could not load (CDN blocked), so no screenshot of the 3D pad is included; repository renders are used instead and labelled.
- Optional product-demo video not produced. Full-screen mode relies on the browser Fullscreen API and was not exercised in headless mode.
- No preview deployment was created.
