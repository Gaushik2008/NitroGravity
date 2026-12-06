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

### Agent pipeline
One Mission Control controller (a Nemotron 3 Ultra tool-calling loop in `agent-core.js`) runs a staged pipeline. Each stage is a distinct tool or tool group, so the on-screen trace shows exactly which stage produced each fact:

1. **Research** — `research_mission` calls the server-side Olostep proxy, restricted to authoritative domains (NASA, ESA, ISRO, JAXA, arXiv, Nature, ...), with each page scraped to markdown. Returns titles, URLs, descriptions and extracts.
2. **Planning** (Nemotron) — reads the brief plus that evidence and picks instruments, crew, structure and budget.
3. **Engineering** — `get_catalog`, `evaluate_design` and `suggest_fixes` are deterministic tools over the real simulator: exact part numbers, every launch gate, and a physics-based fix search.
4. **Assembly and flight** — `apply_design` builds the rocket on the 3D pad one part at a time, then `launch` flies it in the live engine.
5. **Report** — the controller writes the final report from tool results and cites the Olostep URLs it used.

The kernel enforces the stage order instead of trusting the model to stop at the right place: `apply_design` never completes a mission, `launch` is refused while the design on the pad fails a gate, and a final answer is only accepted once `launch` has returned a completed flight. If a model's request budget runs out, the kernel applies and launches the best passing design it has actually seen and reports the real outcome. Model-facing tool results are compacted as the run goes on (full payloads for the newest few turns, one-line digests before that), duplicate Olostep sources are dropped and the rest ranked for relevance, and each run is built from exactly one mission brief.

```
User brief → Research (Olostep) → evidence
         → Planning (Nemotron) → payload + budget
         → Engineering (sim.js) → all launch gates
         → Apply to 3D pad → Launch → Flight report with citations
```
Without an LLM key the same stages run under the deterministic local solver (`runAutopilot`), which labels its report "(no live research)" when Olostep returned no sources. Research never overrides physics: only simulator results decide whether a rocket flies.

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
- `node tests/agent-flow.js` stage-machine regression tests: launch gating, flight verification, kernel completion when the budget runs out, brief isolation, transcript compaction and usage counters (all providers mocked)
- `node tests/proxy-http.js` HTTP contract tests for `api/agent.js` and `api/research.js` with a mocked upstream (add `LIVE=1` to also probe both providers with invalid credentials); `SKIP_SLOW=1` skips the two real abort waits
- `node tests/sim-golden.js` prints the three golden builds (A crashes, B reaches orbit, C fails power and budget)

## v3 UI refresh
Cinematic landing (serif and heavy-sans headline, glass stat bar, two entry buttons), floating glass nav, framed engineering bay and live viewport, segmented part tabs, refreshed gauges, debrief and mission-setup drawer. All features, element IDs and keyboard shortcuts are unchanged. Small UX fixes: inline validation in Mission planner (no blocking dialog) and the debrief opens at the top. Fonts: see v4 below.

## v4 layout and type
- Claude-style layout: a persistent left sidebar flush to the screen edge (logo and collapse toggle, icon nav for Mission, Setup and Build & launch, the engineering bay as scrolling sections, team footer) beside a flush main area with a slim top bar. The toggle collapses the sidebar to an icon rail. Mission setup opens as its own column between the sidebar and the viewport, so nothing is covered; on screens under 1280px the sidebar collapses to the rail while setup is open and comes back when it closes. On phones the sidebar content stays stacked under the viewport, the top nav is unchanged and setup is a bottom sheet.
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
Import this repo at vercel.com/new. `vercel.json` runs `node build.js` and serves `.`; `api/agent.js` and `api/research.js` deploy as serverless functions. Add both keys under Settings > Environment Variables:

| Variable | Required | Purpose |
|---|---|---|
| `NVIDIA_API_KEY` | for the LLM agent | Nemotron 3 Ultra via `integrate.api.nvidia.com/v1` |
| `OLOSTEP_API_KEY` | for live research | Olostep Search API via `/api/research` |
| `NG_LLM_MODEL` | optional | Model override; defaults to `nvidia/nemotron-3-ultra-550b-a55b` |

Both keys stay server-side; the browser only ever calls `/api/agent` and `/api/research`. Without them the panel still runs the local solver and says that no live research was performed.

## Mission setup (side peek)
"Plan mission" opens a side panel (bottom sheet on phones): destination and objective, budget (default $10M), materials with composition, a suits / maybe / poor-fit verdict against the current design, a custom blend mixer, and a what-to-use-where guide. Launch checks use the chosen budget.

## Staging
Boosters separate, the engine section drops after core cutoff, the fairing splits at 70 km and the solar array deploys in orbit.

## 3D Workshop

Open **3D Workshop** in the sidebar to build a whole rocket by hand. Every part is a real 3D shape you size yourself, by dragging its orange handles in the view or typing exact values: nose cone (ogive, cone, parabolic, blunt), payload, avionics, decoupler, propellant tank, engine bell, strap-on boosters and fins.

- Mass comes from shell area x wall thickness x material density, propellant from tank volume, thrust from F = Cf x Pc x At.
- Stability uses the Barrowman centre of pressure against the centre of gravity, checked at liftoff and after every stage drop.
- Tank walls are checked for axial buckling under the stage load. Checks list what to fix; you can still fly a failing rocket and see why it fails (tumble, breakup, pad crash, fell short).
- Templates, undo and redo, autosave, JSON export and import. Own canvas renderer, so it needs no WebGL.
- Logic: `src/workshop.js` (tested by `node tests/workshop.js`), view: `src/wsview.js`.
