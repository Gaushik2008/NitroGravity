# Simulation Validation

## Verified model behavior

`src/sim.js` advances a deterministic ascent in fixed 0.05 s steps. It supports vertical flight and pitch-program 2-D flight, staging, atmosphere/drag approximations, max-Q, load screens, event logging, and terminal outcomes. The outcome identifier `ORBIT` remains for compatibility and means the simulation crossed its 100 km threshold; it does not mean orbital insertion. User-facing labels and agent explanations now call this the 100 km ascent milestone. Orbital insertion calculations are a distinct analysis using cutoff state and have separate limitations.

Tests verify repeatability, monotonic time samples, finite telemetry, terminal outcomes, no negative propellant, staging, and 2-D state. Browser lifecycle behavior could not be verified because `jsdom` is absent.

## Limits

The primary ascent is simplified and often vertical; it does not propagate a validated trajectory or establish stable orbit from reaching 100 km. Atmosphere, drag, structural failure, wind and injected reliability distributions are approximations. No operational flight use is supported.

## Scenario status

`tests/sim-golden.js` and `tests/engineering.js` define the actual current examples. Re-running `tests/sim-golden.js` produced: A 2,770 kg, $720,000, T/W 1.10, power -1.5 kW, `PAD_CRASH`; B 2,900 kg, $590,000, T/W 1.58, power +1.5 kW, `ORBIT` compatibility outcome at 106.5 km; C 4,420 kg, $1,327,500, T/W 1.98, power -0.5 kW, `POWER` at 107.4 km. Here `ORBIT` for B means only the 100 km ascent milestone. The workshop's separate presets produce different outcomes: current `tests/workshop.js` reported apogees around 848.5 km (starter), 1667.4 km (two-stage), and 792.3 km (strap). These results are simulated and not orbital insertion claims.
