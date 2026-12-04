# NITRO GRAVITY

3D space mission design game for the NASA Space Apps Challenge (Team Nitro Gravity, Chennai).
Assemble a rocket from parts and structure materials, launch it, and read a debrief that names the exact cause of success or failure.

**Rules:** thrust-to-weight >= 1.2, budget <= $1.0M, mass <= 5,000 kg, net power > 0 kW. Liftoff load above 3 g breaks plain aluminium (stronger materials hold more).

## Run
Open `index.html` in a browser (Three.js r128 loads from cdnjs). The committed `index.html` is generated: run `node build.js` (or `python3 build.py`) after editing anything in `src/`.

## Mission Control AI (Homingo Hack Days, Agents track)
Type a mission in plain English. A tool-calling agent designs the rocket, checks it in the physics engine, assembles it on the pad in 3D, flies it, and writes a flight report. See [docs/HACKATHON.md](docs/HACKATHON.md) for the write-up, architecture and demo script.
- No key needed: without an LLM the **local solver** runs the same tools and the same trace.
- With keys: set `NVIDIA_API_KEY` and `OLOSTEP_API_KEY` on Vercel. Optional `NG_LLM_MODEL` selects the model. Olostep powers the `research_mission` agent tool through a server-side proxy; the browser never receives either key. The local solver remains available if the LLM is unavailable, and reports when live research is not configured.

### Multi-Agent Architecture
The Mission Control AI implements a clean multi-agent workflow:

1. **Mission Research Agent** (Olostep) — Web research on mission science, target environment, payload requirements. Queries authoritative sources (NASA, ESA, ISRO, JAXA, scientific publications). Returns structured evidence with source titles, URLs, and extracted content.

2. **Mission Planning Agent** (NVIDIA Nemotron) — Understands mission objectives, identifies payload requirements, selects instruments, recommends rocket configuration within budget/constraints.

3. **Rocket Engineering Agent** (Physics Simulator) — Retrieves component catalog, configures rocket, evaluates designs against physics (thrust-to-weight, mass, power, structure, delta-v), identifies failures, optimizes configurations.

4. **Mission Control Agent** (Orchestrator) — Coordinates all agents, tracks execution, handles errors, presents results, produces final mission report.

### Research → Plan → Engineer → Simulate → Launch → Report Workflow
```
User brief → Research Agent (Olostep) → Scientific evidence
         → Planning Agent (Nemotron) → Mission config + payload
         → Engineering Agent (Simulator) → Design validation
         → Physics validation (all gates) → Apply to 3D pad
         → Launch simulation → Flight report with citations
```
Research never bypasses physics validation — the simulator is the ground truth.

## Develop
- `src/sim.js` physics, parts, materials, advisor (pure, no DOM)
- `src/app.js` Three.js scene, UI, debrief
- `src/head.html` markup and styles
- `src/agent-core.js` agent tools, LLM loop and offline solver (pure, no DOM)
- `src/bridge.js` spliced into the app.js closure at build time; lets the agent drive the live build and launch
- `src/agent-ui.js`, `src/agent.html`, `src/agent.css` the Mission Control AI panel
- `api/agent.js` Vercel function: locked-down proxy to the LLM, keeps the key server-side
- `api/research.js` Vercel function: rate-limited Olostep search proxy, keeps `OLOSTEP_API_KEY` server-side, prioritizes authoritative domains
- `node build.js` (or `python3 build.py`) rebuilds `index.html`
- `node tests/agent-core.js` agent tests, no network (`node tests/ui-e2e.js` runs the real page in jsdom; needs `npm i jsdom`)
- `node tests/sim-golden.js` prints the three golden builds (A crashes, B reaches orbit, C fails power and budget)

## v3 UI refresh
Cinematic landing (serif and heavy-sans headline, glass stat bar, two entry buttons), floating glass nav, framed engineering bay and live viewport, segmented part tabs, refreshed gauges, debrief and mission-setup drawer. All features, element IDs and keyboard shortcuts are unchanged. Small UX fixes: inline validation in Mission planner (no blocking dialog) and the debrief opens at the top. Fonts: see v4 below.

## v4 layout and type
- Side-panel layout like Claude: the 3D viewport is the main area and the engineering bay is a collapsible left-hand panel with its own header and close button (toggle in the nav, desktop only). Mission setup docks in the same left slot without a dark scrim, so the viewport stays visible. On phones the bay stays stacked under the viewport and setup is a bottom sheet.
- Type: Claude-style pairing. Newsreader (serif) for headings and Inter for all UI text and numbers, with `Anthropic Serif` / `Anthropic Sans` first in the stack so they win wherever installed. Colour scheme unchanged.

## Your own material (Mission setup, step 3)
"Add your own material" asks for: name, density (g/cm3), yield strength (MPa), melting range, thermal conductivity (W/m.K), composition, where it is used, and the rocket attachment it goes on (plus an optional relative cost). Entries are validated with an inline message under the field. Density, yield strength and melting point are mapped to the mass, load-limit and heat multipliers the simulator already uses (Al 2219 = x1.00), so the material is scored and can be launched like the built-in ones. Conductivity, composition, use and attachment are recorded and shown on its card. Text is stripped of markup characters. `node tests/user-material.js` covers validation and the mapping.

## Roadmap
Agency flag creator, grid VAB, docking, landing, re-entry. Full spec in `docs/BUILD_PROMPT.md`.

Ascent physics is simplified for learning. Not affiliated with NASA.

## v2 changes
- Inter typography and a cinematic landing page with Earth, Moon and Mars destinations (per-world gravity, air density and sky).
- Upgraded 3D models: ogive nose, bell engines, grid fins, panel lines, decal, segmented solar wings, lattice launch tower, floodlights, exhaust light, image-based reflections.

## Deploy to Vercel
Import this repo at vercel.com/new. `vercel.json` runs `node build.js` and serves `.`; `api/agent.js` deploys as a serverless function. Add `NVIDIA_API_KEY` under Settings > Environment Variables to enable the LLM agent. Everything else works without it.

## Mission setup (side peek)
"Plan mission" opens a side panel (bottom sheet on phones): destination and objective, budget (default $10M), materials with composition, a suits / maybe / poor-fit verdict against the current design, a custom blend mixer, and a what-to-use-where guide. Launch checks use the chosen budget.

## Staging
Boosters separate, the engine section drops after core cutoff, the fairing splits at 70 km and the solar array deploys in orbit.
