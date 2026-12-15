# Engineering Validation

NitroGravity is an educational screening model. Its constraints are game/competition profile checks, not certification criteria.

## Implemented calculations

The deterministic engine in `src/sim.js` calculates mass, thrust-to-weight, ideal delta-v, power balance, cost and constraint margins from the configured build. It models mass flow and propulsion consistently enough for internal simulation; tests check mass conservation, finite outputs, repeated-run determinism, zero-g comparison to the rocket equation, and rejection/sanitization of malformed counts. Engineering test results from this run: `engineering.js` 59/59; `engineering-ref.js` passed.

The unit convention is SI (kg, m, s, N, Pa, W) internally, with display conversions such as km, kPa and kW. The existing tests verify representative conversions and calculations, not every UI rendering path.

## Environment and model assumptions

- Earth uses layered US Standard Atmosphere values to 86 km with an assumed exponential tail, gravity decreasing with altitude, and assumed Mach-shaped drag.
- Moon is modelled as airless (`rho = 0`) with Moon surface gravity; Mars has its own surface gravity and a simple exponential atmosphere. Tests assert the Moon vacuum and lower-gravity behavior. These are conceptual inputs, not validated environmental simulations.
- Aerodynamic drag area, Mach curve, winds, structural load limits, tank buckling screens, and reliability scatter are simplified assumptions. They do not resolve vehicle-specific CFD, material allowables, coupled loads, or manufacturing variation.
- Delta-v is an idealized model output; it is not a complete mission budget or validated prediction.
- `$1,000,000` is the source's historical competition profile, verified in tests. Official Round 3 limits were not provided and must be confirmed before presenting it as a current rule.

## Findings and remaining validation

The simulator has deterministic numerical regression coverage and reports assumptions in the app. The workshop has separate simplified mass/stability/structure screens; its calculations should not be described as the same certified model as `src/sim.js`. No new high-fidelity behavior was added. Full visual unit-label consistency and edge cases in every displayed indicator remain to be checked in a browser test environment.
