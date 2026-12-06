<div align="center">

# NITROGRAVITY

### Design. Validate. Assemble. Launch.

**An interactive 3D rocket-design and mission-simulation experience.**

[![Branch](https://img.shields.io/badge/branch-freebuff-74d9ff?style=for-the-badge)](https://github.com/Gaushik2008/NitroGravity/tree/freebuff)
[![Build](https://img.shields.io/badge/build-node%20build.js-ff6a2b?style=for-the-badge)](#build--run)
[![Engine](https://img.shields.io/badge/3D-Three.js-74d9ff?style=for-the-badge)](https://threejs.org/)
[![Platform](https://img.shields.io/badge/platform-web-9aa4b2?style=for-the-badge)](https://nitrogravity.vercel.app/)

[Launch application](https://nitrogravity.vercel.app/) · [Source code](https://github.com/Gaushik2008/NitroGravity) · [Hackathon notes](docs/HACKATHON.md)

</div>

---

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
flowchart LR
    A["Mission brief"] --> B["Configure vehicle"]
    B --> C["Engineering checks"]
    C --> D{"Launch gates pass?"}
    D -- "No" --> E["Review margins & fix design"]
    E --> B
    D -- "Yes" --> F["Assemble on 3D pad"]
    F --> G["Run flight simulation"]
    G --> H["Telemetry & debrief"]
```

## Mission Control AI pipeline

The optional agent workflow uses tools that connect planning to the actual simulator. The agent is not allowed to declare mission success merely because it generated a plausible answer.

```mermaid
flowchart TD
    A["Natural-language mission brief"] --> B["Research mission"]
    B --> C["Olostep evidence"]
    C --> D["Nemotron planning"]
    D --> E["Engineering tools"]
    E --> F{"All launch gates pass?"}
    F -- "No" --> G["Suggest fixes / revise design"]
    G --> E
    F -- "Yes" --> H["Apply design to 3D pad"]
    H --> I["Launch in simulator"]
    I --> J["Verify completed flight"]
    J --> K["Flight report + source links"]
    L["No LLM configured"] -.-> M["Deterministic local solver"]
    M --> E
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

The repository currently contains a known configuration/documentation inconsistency: the competition rule is $1,000,000, while the mission-setup default has been reported as $10,000,000. Do not assume the displayed default is the competition limit. Verify the selected mission budget and the active validation path before relying on a budget PASS result. This README intentionally records the discrepancy rather than claiming it has been fixed.

### Physics scope and limitations

NitroGravity is an educational, simplified simulation—not a certified launch-vehicle design system. Results depend on the model and assumptions implemented in the repository. In particular, drag and local-gravity assumptions have known simplifications that should be considered when interpreting cross-destination results. Do not treat ideal delta-v as a complete mission delta-v budget or the simulation as a substitute for professional aerospace analysis.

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
git switch freebuff
node build.js
```

Open `index.html` in a browser. The committed `index.html` is generated output; after changing files under `src/`, rebuild it with `node build.js` (or `python3 build.py`).

### Run tests

Run the relevant test scripts from the repository root:

```bash
node tests/engineering.js
node tests/sim-golden.js
node tests/agent-core.js
node tests/agent-flow.js
node tests/proxy-http.js
node tests/user-material.js
node tests/workshop.js
```

Some tests may require optional development dependencies or environment flags. For example, `tests/ui-e2e.js` requires `jsdom`; `SKIP_SLOW=1` skips the two real abort waits in the proxy test. Read each test's setup before interpreting a skip as a pass.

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
| Flight lifecycle | **7 passed / 2 pre-existing failures** |
| UI E2E | A jsdom assertion remained unresolved |
| Local Chromium | Panel rendered; offline ORBIT agent run completed with 2,969 frames and a report |

The two flight-lifecycle failures were reproduced on the then-current base commit and attributed to the test harness's synthetic click behaviour. They were not removed or weakened. The deployed preview was behind Vercel Deployment Protection, so the deployed page itself was not independently inspected in that verification; browser rendering was checked against the matching local build.

## Deploy to Vercel

1. Import the repository into Vercel.
2. Keep the project root at the repository root.
3. The repository's `vercel.json` configures the build and serverless API routes.
4. Add provider keys under **Project Settings → Environment Variables**.
5. Deploy a Preview from the feature branch before promoting anything to production.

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

[Repository](https://github.com/Gaushik2008/NitroGravity) · [Preview branch](https://github.com/Gaushik2008/NitroGravity/tree/freebuff) · [Production site](https://nitrogravity.vercel.app/)

</div>
