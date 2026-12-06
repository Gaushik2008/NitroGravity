<div align="center">

# NITROGRAVITY

### Design. Validate. Assemble. Launch.

**An interactive 3D rocket-design and mission-simulation experience.**

[![Build](https://img.shields.io/badge/build-node%20build.js-ff6a2b?style=for-the-badge)](#build--run)
[![Engine](https://img.shields.io/badge/3D-Three.js-74d9ff?style=for-the-badge)](https://threejs.org/)
[![Platform](https://img.shields.io/badge/platform-web-9aa4b2?style=for-the-badge)](https://nitrogravity.vercel.app/)

[Launch application](https://nitrogravity.vercel.app/) · [Source code](https://github.com/Gaushik2008/NitroGravity) · [Hackathon notes](docs/HACKATHON.md)

</div>

---

## 3D rocket model

<div align="center">
  <img src="docs/assets/rocket-solid.jpg" alt="NitroGravity assembled 3D rocket model" width="48%" />
  &nbsp;&nbsp;
  <img src="docs/assets/rocket-wireframe.jpg" alt="NitroGravity 3D rocket wireframe model" width="48%" />
  <br />
  <sub>Solid rocket model · Wireframe engineering view</sub>
</div>

## Mission overview

NitroGravity is a browser-based rocket engineering and space-mission design game. Build a vehicle from components and materials, inspect its design, evaluate launch constraints, run a flight, and review a debrief that explains the simulated outcome.

The project combines a 3D engineering interface, a deterministic physics engine, a hands-on workshop, and an optional AI-assisted Mission Control workflow.

> **Design principle:** research and AI can recommend a design, but the simulator—not the language model—decides whether the vehicle passes its engineering gates and what happens during flight.

## At a glance

| Area | What it does |
|---|---|
| Mission design | Configure destination, objective, budget and materials |
| Vehicle engineering | Calculate vehicle mass, propulsion performance and launch gates from the assembled build |
| 3D experience | Inspect the rocket and assemble a vehicle from configurable components |
| Simulation | Run a flight and inspect the resulting trajectory and outcome |
| Mission Control AI | Convert a natural-language brief into a staged design, validation, assembly and flight workflow |
| Research | Retrieve aerospace sources through the server-side Olostep integration when configured |
| Offline operation | Run the deterministic local solver without an LLM key |

## Visual workflow

```mermaid
flowchart TB
    A["01 · Define mission"] --> B["02 · Build rocket"]
    B --> C["03 · Validate engineering"]
    C --> D{"Gates passed?"}
    D -- "Not yet" --> E["Adjust the design"]
    E --> B
    D -- "Ready" --> F["04 · Assemble & launch"]
    F --> G["05 · Review flight data"]

    classDef step fill:#111923,stroke:#74d9ff,color:#f4f7fb,stroke-width:1px
    classDef decision fill:#24170f,stroke:#ff6a2b,color:#fff,stroke-width:1px
    class A,B,C,F,G step
    class D decision
```

## Mission Control AI pipeline

The optional agent workflow uses tools that connect planning to the actual simulator. The agent is not allowed to declare mission success merely because it generated a plausible answer.

```mermaid
flowchart TB
    A["MISSION INPUT"] --> B["RESEARCH"]
    B --> C["PLAN"]
    C --> D["ENGINEERING VALIDATION"]
    D --> E{"Gates pass?"}
    E -- "No" --> F["Revise design"]
    F --> D
    E -- "Yes" --> G["APPLY TO WORKSHOP"]
    G --> H["SIMULATE FLIGHT"]
    H --> I["VERIFY RESULT"]
    I --> J["DEBRIEF & SOURCES"]

    K["Offline fallback"] -.-> D

    classDef stage fill:#111923,stroke:#74d9ff,color:#f4f7fb,stroke-width:1px
    classDef gate fill:#24170f,stroke:#ff6a2b,color:#fff,stroke-width:1px
    class A,B,C,D,G,H,I,J,K stage
    class E gate
```

The agent kernel enforces stage order. Design application is separate from launch; launch is gated by the simulator; and a final mission report is accepted only after a completed flight result is returned. When live research is unavailable, the report must identify that limitation.

## Engineering constraints

The competition-style launch gates documented by the project are:

| Gate | Target |
|---|---:|
| Liftoff thrust-to-weight ratio | **≥ 1.2** |
| Vehicle mass | **≤ 5,000 kg** |
| Mission budget | **≤ $1,000,000** |
| Net electrical power | **> 0 kW** |

The application reports calculated values and constraint status from the current build. The engineering report includes mass, propulsion, power, cost and ideal delta-v information derived from the assembled vehicle.

### Important budget note

The competition ceiling is $1,000,000 and lives in one place: `COMPETITION` in `src/sim.js`, from which `LIM` and `DEFAULT_BUDGET` are derived. The $10,000,000 mission-setup default reported here previously was the same discrepancy; it is resolved, and the setup panel now states the ceiling it is measured against.

A mission's own budget can still be raised above the ceiling for free-form work, and the budget gate uses that mission budget. To stop a raised budget laundering an over-cap rocket, every vehicle is also checked against the competition cap: the budget gauge shows `competition cap $1.00M` whenever the mission budget is higher, and the vehicle specification panel carries a separate **Competition cap** row. The workshop names the same ceiling and warns instead of blocking, because its bench templates model real launchers that cost millions and the bench is not a scored mission.

### Physics scope and limitations

NitroGravity is an educational, simplified simulation—not a certified launch-vehicle design system. Results depend on the model and assumptions implemented in the repository. Do not treat ideal delta-v as a complete mission delta-v budget or the simulation as a substitute for professional aerospace analysis.

The assumptions the simulator actually makes, and states in the UI next to the numbers they affect:

| Assumption | Implemented value |
|---|---|
| Drag area | Constant `Cd*A = 1.0 m^2` (`DRAG_CDA` in `src/sim.js`) whatever the vehicle's shape |
| Atmosphere | Exponential: Earth 1.225 kg/m³ and 8.5 km scale height, Mars 0.020 kg/m³, Moon vacuum |
| Airless worlds | `rho = 0`, so no drag and no dynamic pressure at all — the old Earth atmosphere is never applied to the Moon |
| Gravity | Falls with altitude, `g0 * (R/(R+h))^2`, per launch body |
| Thrust-to-weight | Local gravity of the launch body; liftoff load is quoted in standard g, the way structural limits are |
| Ideal delta-v | Loss-free velocity gain of the assembled vehicle, integrated from the same thrust and mass-flow model the flight uses |

## 3D Workshop

Open **3D Workshop** from the application sidebar to create and configure a rocket manually.

The documented component set includes:

- Nose cones: ogive, cone, parabolic and blunt.
- Payload and avionics sections.
- Decouplers.
- Propellant tanks.
- Engine bells.
- Strap-on boosters.
- Fins.

### Workshop capabilities

- Resize parts using on-canvas handles or numerical inputs.
- Configure the vehicle's component arrangement.
- Use templates.
- Undo and redo edits.
- Autosave the design.
- Export and import a design as JSON.
- Inspect engineering checks and design warnings.

The workshop's own canvas renderer does not require WebGL. The main application also includes a Three.js rocket presentation.

### Engineering model

The workshop documentation describes the following relationships:

- Structural mass is derived from shell area, wall thickness and material density.
- Propellant capacity is derived from tank volume.
- Engine thrust is modelled using the implemented thrust coefficient, chamber pressure and throat area relationship.
- Stability checks compare centre of pressure and centre of gravity.
- Tank-wall checks evaluate axial buckling under stage load.

These are simplified engineering models. Refer to the source and tests for the exact implemented assumptions.

## Materials

Mission setup supports custom material entries with fields including:

- Name and density.
- Yield strength.
- Melting range.
- Thermal conductivity.
- Composition.
- Intended use.
- Rocket attachment.
- Optional relative cost.

Material inputs are validated and mapped to the simulator's existing material multipliers. The custom-material test suite covers validation and mapping behaviour.

## Flight simulation and debrief

A flight uses the configured vehicle and simulation engine. The debrief is intended to explain the simulated outcome, including the cause of a failure where applicable.

The existing simulator's golden scenarios are:

| Scenario | Expected outcome |
|---|---|
| Example A | Pad crash |
| Example B | Orbit |
| Example C | Power / budget failure |

These are regression scenarios, not guarantees that every arbitrary design will achieve the same result.

## AI and research integrations

### NVIDIA Nemotron

When configured, Mission Control can use Nemotron through the server-side `/api/agent` endpoint. The documented default model is:

`nvidia/nemotron-3-ultra-550b-a55b`

The optional `NG_LLM_MODEL` environment variable overrides the default.

The local solver remains available when the LLM is not configured or cannot be reached. Provider failures and rate limits should not be represented as successful AI execution.

### Olostep

The server-side `/api/research` endpoint connects the agent's `research_mission` tool to Olostep. The documented research flow prioritizes authoritative aerospace sources and returns source metadata and extracts when retrieval succeeds.

The browser does not need direct access to the Olostep key. Research availability depends on provider configuration and successful upstream requests. A discovered URL must not be described as fully read evidence unless page extraction actually succeeded.

### Data and key protection

Both provider keys belong in Vercel environment variables. They must never be placed in browser code, committed to the repository, or printed in client-visible diagnostics.

## Architecture

```mermaid
flowchart TB
    subgraph Browser["Browser application"]
      UI["UI · Mission setup · Workshop"]
      VIEW["Three.js scene / workshop canvas"]
      SIM["sim.js · deterministic physics"]
      AGENT["agent-core.js · tools & local solver"]
      AGENTUI["agent-ui.js · Mission Control panel"]
    end

    subgraph Server["Vercel server functions"]
      APIA["/api/agent"]
      APIR["/api/research"]
    end

    subgraph Providers["External providers (optional)"]
      N["NVIDIA Nemotron"]
      O["Olostep"]
    end

    UI --> VIEW
    UI --> SIM
    AGENTUI --> AGENT
    AGENT --> SIM
    AGENT --> APIA
    AGENT --> APIR
    APIA --> N
    APIR --> O
```

### Source map

| Path | Responsibility |
|---|---|
| `src/sim.js` | Physics, parts, materials, vehicle calculations and engineering gates |
| `src/app.js` | Main application, Three.js scene, UI and debrief |
| `src/head.html` | Application markup and styles |
| `src/workshop.js` | Workshop design and engineering logic |
| `src/wsview.js` | Workshop rendering and interaction |
| `src/agent-core.js` | Agent tools, model loop and deterministic offline solver |
| `src/bridge.js` | Connects agent actions to the live application build and launch |
| `src/agent-ui.js` / `src/agent.html` / `src/agent.css` | Mission Control interface |
| `api/agent.js` | Server-side LLM proxy |
| `api/research.js` | Server-side Olostep research proxy |
| `build.js` | Generates the committed `index.html` from source files |
| `tests/` | Engineering, simulation, agent, proxy and UI regression tests |

## Build & run

### Requirements

- Node.js.
- A modern browser.
- Internet access for the externally hosted Three.js r128 dependency and optional provider integrations.

### Run locally

```bash
git clone https://github.com/Gaushik2008/NitroGravity.git
cd NitroGravity
node build.js
```

Open `index.html` in a browser. The committed `index.html` is generated output; after changing files under `src/`, rebuild it with `node build.js` (or `python3 build.py`).

### Run tests

Run the relevant test scripts from the repository root:

```bash
node tests/engineering.js     # physics, constraints, competition ceiling (59 checks)
node tests/workshop.js        # workshop model, stability and mesh (70 checks)
node tests/rocketimg.js       # reads a rocket drawing back into a design
node tests/agent-core.js      # agent tools and kernel, no network
node tests/agent-flow.js      # stage machine, launch gating, flight verification
node tests/proxy-http.js      # both proxies against a mocked upstream
node tests/user-material.js   # user-defined material validation and mapping
node tests/sim-golden.js      # prints the three reference builds
node tests/ui-e2e.js          # the real page in jsdom
node tests/flight-lifecycle.js # flight lifecycle, debrief and agent panel in jsdom
```

Both jsdom suites need `jsdom` (`npm i jsdom`) and a `node build.js` first. `SKIP_SLOW=1` skips the two real abort waits in the proxy test; `LIVE=1` also probes both providers with invalid credentials. Read each test's setup before interpreting a skip as a pass.

If the jsdom suites fail with clicks that never reach any listener, check which jsdom is installed: the Debian-packaged jsdom 19 delivers an event to only the first listener on a target, which is reproducible with two plain `addEventListener('click')` calls and no application code. Installing the upstream package into `node_modules` fixes it; `jsdom` is therefore a local development install, not a committed dependency.

### Last recorded verification

The following results were recorded during the engineering update associated with commit `fa1dbb3`. They are historical results, not a claim that every test has been rerun against every later change.

| Check | Recorded result |
|---|---|
| Engineering | **47 / 47 passed** |
| Simulation golden scenarios | **Passed** — A pad crash, B orbit, C power failure |
| Agent core | **14 checks passed** |
| Agent flow | **17 checks passed** |
| Proxy HTTP | **41 checks passed** with `SKIP_SLOW=1`, mocked upstream |
| User materials | **Passed** |
| Build | **Passed** — generated `index.html` |
| Flight lifecycle | **9 passed / 0 failed** |
| UI E2E | **Passed** |
| Local Chromium | Panel rendered; offline ORBIT agent run completed with 2,969 frames and a report |

The earlier flight-lifecycle and ui-e2e failures were neither application defects nor weak assertions. The jsdom installed on the development machine invokes only the first listener per target, which could be reproduced with two plain listeners and no page code, so no click in the page could ever be handled. Running the suites against the upstream jsdom package fixed ui-e2e outright; the last flight-lifecycle failure was a stale exact-equality check that ignored the research-provenance note the kernel deliberately appends, and it now asserts both the model's answer and the cited sources.

The deployed preview is behind Vercel Deployment Protection, so the deployed page itself was not independently inspected; browser rendering was checked against the matching local build.

## Deploy to Vercel

1. Import this repository into Vercel.
2. Keep the project root at the repository root.
3. The repository's `vercel.json` configures the build and serverless API routes.
4. Add provider keys under **Project Settings → Environment Variables**.
5. Deploy using your preferred Vercel deployment workflow.

| Variable | Required | Purpose |
|---|---|---|
| `NVIDIA_API_KEY` | Optional | Enables the Nemotron agent |
| `OLOSTEP_API_KEY` | Optional | Enables live Olostep research |
| `NG_LLM_MODEL` | Optional | Overrides the default Nemotron model |

Without provider keys, the deterministic local solver remains available. Do not expose secrets in client-side environment variables.

## Current status and roadmap

The project has a working mission-design experience, assembled-vehicle reporting, transparent constraint reporting, a 3D workshop, and an optional agent workflow. The following areas still require further verification or refinement; they should not be mistaken for completed features:

- Resolve the $10M mission-setup default versus the $1M competition budget discrepancy.
- Resolve the remaining flight-lifecycle and UI jsdom test-harness failures.
- Improve and clearly label destination-specific gravity and aerodynamic assumptions.
- Complete a deeper workshop geometry and engineering consistency audit.
- Further verify Nemotron structured-output validation and provider rate-limit behaviour.
- Verify live Olostep extraction and evidence provenance against the configured provider.
- Continue validating telemetry and debrief values against simulation state.
- Profile rendering and simulation performance on lower-powered devices.

## Project notes

- Built for a space-mission design / hackathon context.
- Educational simulation; not affiliated with NASA.
- Not a flight-certified engineering tool.
- See [`docs/HACKATHON.md`](docs/HACKATHON.md) for the project write-up, architecture notes and demo script.
- See [`docs/BUILD_PROMPT.md`](docs/BUILD_PROMPT.md) for the broader build specification.

---

<div align="center">

**NITROGRAVITY**  
*Build with evidence. Fly with physics.*

[Repository](https://github.com/Gaushik2008/NitroGravity) · [Production site](https://nitrogravity.vercel.app/)

</div>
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
