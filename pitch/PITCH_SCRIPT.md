# NitroGravity pitch script

Every claim below is backed by the repository or by the evidence listed in `EVIDENCE_APPENDIX.md`. Chapter numbers match `index.html`.

## Short pitches

**30-second opening**
Designing a rocket means balancing thrust, mass, power, structure and cost at the same time, and most tools tell you only that you failed. NitroGravity is a browser tool where you design a rocket, see every engineering gate it has to pass, fly it, and get the reason when it fails. An AI agent can do the same loop from a typed mission, but the physics engine, not the AI, decides the result.

**2-minute product explanation**
NitroGravity has three ways in. First, a part-based builder: pick a core, boosters, payload instruments and a structural material. The pre-flight gauges show thrust-to-weight, mass, cost, net power and estimated apogee for exactly that build, each against its limit. Second, a 3D Workshop where every part is a real 3D shape you size by dragging handles or typing values; mass, propellant, thrust, stability and tank strength come from the geometry. Third, Mission Control AI: you type a mission, it researches, proposes a design, tests it in the same physics engine, fixes what fails, builds it and flies it. Whatever the route, the same simulator flies the rocket and writes the debrief. If you have no API keys, an offline solver runs the same loop.

**3-minute technical explanation**
The core is `src/sim.js`: parts and materials with multipliers for mass, cost, strength and heat, a vehicle evaluation that sums mass, cost, thrust and power, and five gates: thrust-to-weight at least 1.2, launch mass at most 5,000 kilograms, cost at most one million dollars, net power above zero, and a three-g liftoff load that plain aluminium survives. Flight is a fixed-step vertical integrator: thrust minus drag minus gravity, with exponential atmosphere, altitude-dependent gravity, stage burnout and booster jettison. Ideal delta-v uses the rocket equation, Isp times g-zero times the log of the mass ratio. In the Workshop, shell mass is area times wall times density, propellant is density times tank volume, thrust is chamber pressure times throat area times a thrust coefficient reduced by ambient pressure, and stability compares the centre of gravity with a Barrowman centre of pressure after every stage drop. We disclose the limits: drag area is constant in the main simulator, ascent is vertical, and "orbit" means reaching 100 kilometres altitude, not orbital insertion. The agent calls the engine through tools, its report separates simulator metrics from web sources, and links the research call did not return are removed.

**1-minute innovation and impact**
Many tools simulate; fewer explain. NitroGravity ties one engine to the builder, the hand-modelled 3D Workshop, and an AI agent that cannot declare success without the engine agreeing. That makes it useful for learning why a design fails, for competition-style challenges, and for checking a mission idea before deeper analysis. We claim no flight readiness. We claim a transparent loop from idea to verdict.

**30-second closing**
We did not build a rocket. We built the place where a rocket idea meets its constraints and learns why it works or does not. Next we will replace the constant drag with shape-dependent drag, add real orbital insertion and validate against published launch data. Make mission design understandable first, then make it precise.

## 8-minute presentation script (about 1,150 words)

**[0:00, Chapter 01]** Designing a rocket should explain itself. NitroGravity is a browser tool for designing, checking and flying a rocket, and for learning why a design fails.

**[0:25, Chapter 02]** A rocket fails for five reasons at once: thrust, mass, power, structure and cost. Change one and another breaks. Beginners see "it crashed" without a reason, and calculations live in separate spreadsheets. We make no market claim; the problem is giving a designer fast, explained feedback across every constraint.

**[1:05, Chapter 03]** Our loop is mission brief, vehicle configuration, engineering gates, flight simulation, debrief. The AI sits inside the loop and calls the same engine. Our rule: the simulator, not the language model, decides whether the vehicle passes.

**[1:40, Live demo, steps 1 and 2]** Here is the real app. Starting build: thrust-to-weight 1.58, 2,900 kilograms, net power plus 1.5 kilowatts, apogee 114 kilometres, all green. Now I remove the side booster. Thrust-to-weight drops to about 1.1, turns red, and the launch stays on the pad. It does not say "crashed"; it says 1.1 against a minimum of 1.2.

**[3:00, Live demo, steps 3 and 4]** This is the 3D Workshop. I load the two-stage template. Every part is a real shape. I drag the tank length: mass, delta-v and stability change because the geometry changed. The wireframe is the mesh these numbers come from. I launch at three times speed. Stage one burns out, separates and falls away, the upper stage ignites, and the debrief gives apogee, max-Q and peak load.

**[4:40, Chapter 05]** Under the hood: delta-v is Isp times g-zero times the log of mass ratio. Workshop thrust is chamber pressure times throat area times a thrust coefficient, minus ambient pressure times exit area at sea level. Stability compares centre of gravity with the centre of pressure; below zero calibers, it tumbles. Tank walls are checked for axial buckling. What we simplify, and say so: constant drag area in the main simulator, vertical ascent only, and "orbit" meaning 100 kilometres altitude.

**[5:45, Chapter 07, live demo step 5]** Mission Control AI. I type "put a weather camera in orbit as cheaply as possible". It researches, plans, calls evaluate_design in the physics engine, fixes failures, assembles the rocket and flies it. The report is green for orbit and red otherwise. Offline mode runs the same loop with a local solver; that run built a camera, a booster and a solar wing and reached orbit at 114 kilometres.

**[6:45, Chapter 08, 09]** Architecture: browser UI, three.js scene, the physics engine, the agent, two server proxies that keep API keys off the client, and a test suite. Verified on this branch: 59 engineering checks, 70 workshop checks, 14 agent-core, 17 agent-flow and 42 proxy checks, and golden flights crash, orbit and power failure. Not re-verified here: UI end-to-end tests, and live calls to the language model and research service.

**[7:30, Chapter 10]** Next: shape-dependent drag, real orbital insertion and validation against published launch data. We did not build a rocket; we built the place where a rocket idea meets its constraints. Thank you.
