<div align="center">

# NITROGRAVITY

### Design. Validate. Assemble. Launch.

**An interactive 3D rocket-design and mission-simulation experience.**

[![Build](https://img.shields.io/badge/build-node%20build.js-ff6a2b?style=for-the-badge)](#build--run)
[![Engine](https://img.shields.io/badge/3D-Three.js-74d9ff?style=for-the-badge)](https://threejs.org/)
[![Platform](https://img.shields.io/badge/platform-web-9aa4b2?style=for-the-badge)](https://nitrogravity.vercel.app/)

[Launch application](https://nitrogravity.vercel.app/) · [Source code](https://github.com/Gaushik2008/NitroGravity) · [Hackathon notes](docs/HACKATHON.md) · [Pitch deck (PDF)](docs/NitroGravity_Hackathon_Pitch.pdf) · [Pitch deck (live)](https://canva.link/7gsan75es8b780c)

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

The browser does not need direct access to the Olostep key. Research searches are followed by page extraction for at most two selected public HTTPS results. Each result labels extracted text separately from a search snippet; a discovered URL or snippet is not full source evidence.

### Data and key protection

Provider keys belong in Vercel environment variables. Billable routes also require shared Upstash Redis REST credentials so rate limits apply across serverless instances. If the shared store is missing or unavailable, paid requests fail closed. Keys must never be placed in browser code, committed to the repository, or printed in client-visible diagnostics.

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

### Requirements and local run

- Node.js 22 and npm.
- A modern browser. Three.js r128 is bundled into the generated page, so the educational simulation and 3D views do not need a CDN connection.
- Provider-backed AI and research need internet access and their optional server-side keys; the local solver does not.

```bash
git clone https://github.com/Gaushik2008/NitroGravity.git
cd NitroGravity
npm ci
npm run build
npm run serve
```

Open `http://127.0.0.1:3000`. The committed `index.html` is generated from `src/` and the pinned Three.js package by `build.js`; after changing source, run `npm run build`. The hero's **Try the 100 km demo** button starts a deterministic local example flight.

### Verification commands

Run from the repository root. `test:unit`, `test:heavy`, `test:agent`, `test:lifecycle`, and `test:proxy` are deterministic Node/JSDOM or mocked-proxy checks; `test:e2e` launches real Chromium, mobile Chromium, and mobile WebKit browsers against the local app.

```bash
npm test                 # standard unit checks (JSDOM is not a real browser)
npm run test:heavy       # Monte Carlo, trade, reliability, optimizer
npm run test:agent       # agent core and flow; no provider calls
npm run test:lifecycle   # JSDOM UI and flight lifecycle
npm run test:proxy       # mocked HTTP provider proxies
npm run test:e2e         # real-browser E2E; builds first and owns its server
npm run test:release     # every required suite, including real browsers
```

`npm run test:release` is the complete release gate and stops on the first failed suite. The proxy tests use mocked providers by default; do not set `LIVE=1` unless live provider calls are explicitly intended.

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
4. Add provider keys and Upstash Redis REST credentials under **Project Settings → Environment Variables**.
5. Deploy using your preferred Vercel deployment workflow.

| Variable | Required | Purpose |
|---|---|---|
| `NVIDIA_API_KEY` | Optional | Enables the Nemotron agent |
| `OLOSTEP_API_KEY` | Optional | Enables live Olostep research |
| `UPSTASH_REDIS_REST_URL` | Required for paid routes | Shared atomic rate-limit store |
| `UPSTASH_REDIS_REST_TOKEN` | Required for paid routes | Authenticates the rate-limit store |
| `NG_LLM_MODEL` | Optional | Overrides the default Nemotron model |

Without provider keys, the deterministic local solver remains available. Do not expose secrets in client-side environment variables.

## Current status and roadmap

**Round 3 feature implementation complete; release verification pending.** The previous full browser CI run had 12 failures out of 75 scenarios and a preview build failure. See the [branch consolidation audit](docs/round3/BRANCH_CONSOLIDATION.md) for scope and release gates. The evidence below records earlier phase results, not a new all-green release run.

### Prior phase evidence (Phases 0–13)

| Phase | Area | Key Evidence |
|-------|------|--------------|
| 0 | Baseline audit | `docs/round3/BASELINE_AUDIT.md` |
| 1 | Engineering correctness | 59/59 + 59/59 reference tests pass |
| 2 | Terminology | "100 km altitude milestone" (not "orbit") — commit `2fd233e` |
| 3 | Budget/constraint consistency | Dual-budget architecture in `docs/round3/CONSTRAINT_VALIDATION.md` |
| 4 | Reference validation | Apollo 11 S-IC case with NASA SP-4029 data, error table |
| 5 | Olostep research | 42/42 proxy tests; credential isolation; billable-call discipline |
| 6 | 3D Workshop | 70/70 tests; mesh invariants; template round-trips |
| 7 | Product polish | Full a11y, responsive, reduced motion, safe areas |
| 8 | Security | Server-side keys only; XSS/injection protection; `npm audit` clean |
| 9 | Performance | Baselines in `docs/round3/PERFORMANCE_REPORT.md` |
| 10 | Comprehensive testing | 139/139 unit; 13/14 E2E core; CI pipeline |
| 11 | Demo scenarios | Golden A/B/C recorded in `docs/round3/SIMULATION_VALIDATION.md` |
| 12 | Documentation | `JUDGE_QA.md`, `COMPETITION_READINESS.md` |
| 13 | Final verification | Risk register documented; full release CI must be rerun |

### Known Limitations

| Area | Gap | Mitigation |
|------|-----|------------|
| Workshop E2E | Prior full browser run has failures | Retest across desktop and mobile projects before release |
| Pause button test | Slow in software rendering | Retained in full browser test suite |
| Live provider tests | Require credentials (not in CI) | Offline solver works; `LIVE=1` for local |
| CSP header | Not in `vercel.json` | Static hosting; no injection vectors |
| Global rate limit | Per-instance only (serverless) | Demo scale < 10 concurrent users |
| Automated a11y | No axe-core/Lighthouse CI | Manual devtools verification |

### Honest Disclaimers

- **Not a flight-certified engineering tool** — educational simulation with disclosed assumptions
- **$1M/5000kg/TWR≥1.2** — historical competition profile for internal consistency, not official Round 3 requirement
- **100 km ≠ orbit** — terminology corrected; reaching 100 km is an altitude milestone, not orbital insertion
- **Model limitations explicit** — 8 documented assumptions shown in Validation dialog (constant Cd·A, no Earth rotation, ideal Δv, etc.)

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
