# Engineering evidence and limitations

Audit performed on branch `claude/pitch-experience` (from `origin/main`). Classification follows the brief: A verified, B implemented but not fully verified, C planned or absent.

## Feature inventory

| Feature | Class | Basis |
|---|---|---|
| Part-based builder, materials, custom material form | A | `tests/engineering.js` (59 pass), `tests/user-material.js` |
| Gate evaluation: T/W, mass, cost, power, 3 g structure | A | `COMPETITION` in `src/sim.js`; golden examples |
| Flight simulation and outcomes (crash, orbit, power) | A | `tests/sim-golden.js`: A PAD_CRASH, B ORBIT 114 km, C POWER |
| Material fit verdicts (Good / Maybe / Poor) | B | Implemented and unit-exercised; no dedicated regression test |
| 3D Workshop physics: mass, thrust, stability, buckling, templates, failure modes | A | `tests/workshop.js` 70/70 |
| Workshop viewer, undo/redo, versions, image import | B | Exercised in browser captures; `tests/rocketimg.js` covers import logic |
| Stage separation debris and solar wing unfolding in the 3D launch pad | B | Code read; Three.js scene not renderable where checked |
| Mission Control agent loop and offline solver | A | `tests/agent-core.js` (14), `tests/agent-flow.js` (17); offline run: ORBIT 114 km |
| Research provenance enforcement | A | `tests/agent-flow.js` |
| Server proxies with mocked upstream | A | `tests/proxy-http.js` 42/42 |
| Live Nemotron and Olostep calls | B | Not exercised without network and keys |
| UI end-to-end, flight lifecycle (jsdom) | B | README records earlier passes; not re-run (jsdom unavailable) |
| Shape-dependent drag, orbital insertion, validation vs real data | C | Not implemented |

## Recorded simulator outputs (headless run of `src/sim.js`)

| Example | T/W | Mass | Cost | Net power | Outcome | Max altitude |
|---|---|---|---|---|---|---|
| A · Underpowered | 1.10 | 2,770 kg | $720k | -1.5 kW | PAD_CRASH | 0 |
| B · Clean orbit | 1.58 | 2,900 kg | $590k | +1.5 kW | ORBIT | 114.1 km |
| C · Heavy hauler | 1.92 | 4,570 kg | $1.16M | -0.5 kW | POWER | 107.4 km |

Offline agent run (brief "Put a weather camera in orbit as cheaply as possible"): camera, side booster, solar wing, reclaimed structure; T/W 1.58, 2,900 kg, $337k, +1.5 kW; flight ORBIT, apogee 114 km; "no frames drawn" because the 3D pad could not render in the capture environment.

## Limitations to state openly

- Main simulator drag: constant Cd·A = 1.0 m².
- Vertical, one-dimensional ascent. "Orbit" = 100 km altitude, not orbital velocity.
- Simplified exponential atmosphere and point-mass gravity.
- Not a high-fidelity aerospace simulator; not certified for any real use.
- README's recorded counts (for example engineering 47) are from earlier runs; this branch measured 59.
