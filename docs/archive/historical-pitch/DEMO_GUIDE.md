# Live demonstration guide

Duration: about 4 minutes. Open https://nitrogravity.vercel.app/ (or `node build.js` then open `index.html`). Rehearse once; every number below comes from the current code.

| # | Presenter does | Judge sees | Concept | Say | Evidence |
|---|---|---|---|---|---|
| 1 | Show the starting build gauges | T/W 1.58, 2,900 kg, net power +1.5 kW, apogee 114 km, all green | Constraints evaluated together | "Every gauge is computed from this exact build." | Example B in `tests/sim-golden.js` |
| 2 | Remove the side booster, launch | T/W about 1.1, red, pad crash | Failure with a cause | "It says 1.1 against a 1.2 minimum, not just 'crashed'." | Example A: PAD_CRASH |
| 3 | Open 3D Workshop, load Two stage, select tank, drag length handle, toggle Wireframe | Mass, delta-v, stability and checks update live | Geometry drives mass, thrust and stability | "These numbers come from the shape I just changed." | `tests/workshop.js` |
| 4 | Launch test at 3x | Stage 1 burnout, separation, stage 2 ignition, debrief | Staging and flight events | "Stage one is jettisoned and falls away." | Debrief apogee, max-Q |
| 5 | Open Agent Build, enter "Put a weather camera in orbit as cheaply as possible", Run agent | Trace, then report: green border on orbit, red otherwise | AI inside a verified loop | "The model plans; the engine signs off." | Recorded offline run: ORBIT 114 km |

## Fallback plan

- **Live LLM or research slow or failing:** tick "Offline mode" in Agent Build. Say aloud that it is the same engine with a local solver and no language model.
- **No network at all:** open `pitch/index.html` chapter 04, which holds screenshots of the real application. Say they are saved screenshots, not a live run.
- **WebGL or three.js unavailable:** the pre-flight gauges and the 3D Workshop still work (the Workshop uses its own canvas renderer). The 3D launch pad will not draw.
- **Never** present a fallback image as a live result.
