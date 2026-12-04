# Nitro Gravity: Mission Control AI
Homingo Hack Days 2026 submission. Track: **Agents** (Olostep partner prize).

## Problem
Designing a rocket means juggling thrust, mass, power, structure and cost at once. Beginners fail without knowing why; even experts iterate slowly. Nitro Gravity already explains failures after the fact. Mission Control AI closes the loop: it does the engineering.

## What it does
1. You type a mission: *"Radar and spectrometer science mission to orbit, budget $1M"*.
2. **Mission Research Agent** (Olostep) searches authoritative sources (NASA, ESA, ISRO, JAXA, scientific publications) for mission science, target environment, payload requirements.
3. **Mission Planning Agent** (NVIDIA Nemotron) reads the brief + research, identifies payload, selects instruments, proposes rocket configuration within budget/constraints.
4. **Rocket Engineering Agent** (Physics Simulator) tests the design in the real physics engine (headless flight, every launch gate: thrust-to-weight >= 1.2, mass <= 5000 kg, net power > 0 kW, structure limit, apogee >= 100 km).
5. If it fails, it uses a physics-based search tool (`suggest_fixes`), checks candidates, and iterates until all gates pass.
6. It assembles the final rocket on the pad part by part in 3D (each change is one Undo step).
7. It launches, watches the real flight, and writes a flight report quoting tool results and citing Olostep sources.

The agent never "guesses" physics: every number comes from `evaluate_design` or `launch`. Research informs the plan; the simulator is the ground truth.

## Multi-Agent Architecture
```
User Brief
    │
    ▼
┌─────────────────────────────────────┐
│ Mission Control Agent (Orchestrator)│
│  • Coordinates all agents           │
│  • Tracks execution state           │
│  • Handles errors & fallbacks       │
│  • Produces final mission report    │
└────────────┬────────────────────────┘
             │
    ┌────────┴────────┐
    ▼                 ▼
┌──────────────┐ ┌────────────────────┐
│Research Agent│ │ Planning Agent     │
│(Olostep)     │ │(Nemotron 3 Ultra)  │
│              │ │                    │
│• Web search  │ │• Mission analysis  │
│• Authoritative│ │• Payload selection │
│  sources     │ │• Config proposal   │
│• Evidence    │ │• Budget/respect    │
│  extraction  │ │  constraints       │
└──────┬───────┘ └────────┬───────────┘
       │                  │
       └────────┬─────────┘
                ▼
         ┌──────────────┐
         │Engineering   │
         │Agent (Sim)   │
         │              │
         │• evaluate    │
         │  _design     │
         │• suggest_    │
         │  fixes       │
         │• Physics     │
         │  validation  │
         │• All gates   │
         └──────┬───────┘
                │
                ▼
         ┌──────────────┐
         │ Apply +      │
         │ Launch       │
         │ (3D + sim)   │
         └──────┬───────┘
                │
                ▼
         ┌──────────────┐
         │ Flight Report│
         │ • Sim numbers│
         │ • Research   │
         │   citations  │
         └──────────────┘
```

### Agent Responsibilities

| Agent | Technology | Responsibilities |
|-------|------------|------------------|
| Mission Research | Olostep Search API | Web research, source extraction, evidence collection, summarization |
| Mission Planning | NVIDIA Nemotron 3 Ultra | Mission analysis, payload selection, configuration proposal |
| Rocket Engineering | Physics Simulator (sim.js) | Design evaluation, failure identification, optimization, validation |
| Mission Control | Orchestrator (agent-core.js) | Coordination, state tracking, error handling, report generation |

## Olostep Integration
- **Endpoint:** `POST https://api.olostep.com/v1/searches` (server-side proxy at `/api/research`)
- **Authentication:** Bearer token (`OLOSTEP_API_KEY` in Vercel env, never exposed to browser)
- **Query:** Focused mission research query (8-500 chars)
- **Parameters:** `limit: 5`, `include_domains: [NASA, ESA, ISRO, JAXA, CNES, SpaceX, Blue Origin, arXiv, Nature, Science, ...]`, `scrape_options: {formats: ['markdown'], timeout: 25}`
- **Response:** Structured links with title, URL, description, markdown content (up to 5000 chars each)
- **Rate limiting:** 30 requests per 10 minutes per IP (server-side)
- **Timeout:** 35 seconds upstream, graceful error handling
- **Offline fallback:** Clear error message, agent continues with simulator-only, reports "no live research"

## Security
- API keys (`NVIDIA_API_KEY`, `OLOSTEP_API_KEY`) stay server-side in Vercel environment variables
- Browser never receives keys — all LLM/Olostep calls go through serverless proxies
- Request validation: query length, JSON schema, rate limiting per IP
- Upstream timeouts: 35s (Olostep), 50s (NVIDIA)
- Input sanitization: markup stripping, XSS prevention in displayed content
- No `.env` files committed; `.env.example` provided

## Verified Tests
- `tests/agent-core.js` — 14 checks: tools, validation, autopilot on 4 briefs, LLM loop with scripted model, abort/cap
- `tests/sim-golden.js` — 3 golden builds (A: PAD_CRASH, B: ORBIT, C: POWER)
- `tests/user-material.js` — 22 checks: validation, derived multipliers, simulator acceptance
- `tests/ui-e2e.js` — Real page in jsdom: full agent run to ORBIT through panel

## Setup
Deploy on Vercel. Set `NVIDIA_API_KEY` and `OLOSTEP_API_KEY` in Vercel Environment Variables. Optional `NG_LLM_MODEL` to change the model. The Olostep proxy returns a clear configuration error if its key is missing; the simulator/local solver remains usable.

## Demo Script (2–3 minutes)

### 1. Opening (15s)
- Open the site. Click **Ask Mission Control AI** in the nav or the CTA button.
- Explain: "This is Mission Control AI — an agent that designs, validates, and flies rockets using real physics simulation and live web research via Olostep."

### 2. Research Demo (45s)
- Enter: *"Mars orbiter with spectrometer to study atmospheric composition, budget $1.5M"*
- Click **Run agent** (leave "local solver only" unchecked if keys configured).
- **Narrate the trace:**
  - First call: `research_mission` — "Agent queries Olostep for Mars atmospheric science, spectrometer requirements, orbital constraints."
  - **Show evidence panel:** Source titles, URLs, extracted snippets from NASA/ESA pages.
  - Next: `get_catalog`, `set_budget`, `evaluate_design` (red chips = failures).
  - `suggest_fixes` → re-evaluate (green chips = all gates pass).
  - Rocket assembles in 3D on the pad (each part animated).

### 3. Launch & Report (45s)
- `launch` called → watch 6x speed flight to apogee.
- Read the **Flight Director Report**: quotes simulator numbers (T/W, mass, power, apogee) and cites Olostep sources.
- Press **Undo** in the engineering bay to show every agent change is reversible.

### 4. Offline Fallback (30s)
- Tick **Use the local solver only**.
- Run the same brief again.
- Shows: "Local solver report (no live research)." Same tools, same physics, same result — works without any API keys.
- Demonstrates graceful degradation: the demo never dead-ends.

### 5. Stress Test (30s)
- Try an impossible brief: *"Heavy radar + spectrometer + camera to Mars orbit, budget $500k"*
- Agent honestly reports which constraint blocks it (mass/budget/delta-v).
- Shows the agent doesn't hallucinate — it uses the physics engine to prove impossibility.

## Why Olostep is Essential
- **Authoritative sources:** Prioritizes NASA, ESA, ISRO, JAXA, scientific publications over generic web results
- **Structured evidence:** Returns title, URL, description, and full markdown content — ready for citation
- **Server-side security:** API key never leaves Vercel; browser only sees sanitized results
- **Reliability:** Rate limiting, timeouts, and clear error handling built into the proxy
- **Offline honesty:** When unavailable, the agent explicitly reports "no live research" rather than fabricating citations

## Limits (Honest)
- The agent designs within this simulator's parts catalog; it is not a real-world engineering tool.
- The rate limit is per serverless instance (best effort). Use a spend cap on the API key.
- Model behaviour varies; the loop recovers from malformed calls but a weak model may need more steps.
- Research is advisory only — the physics simulator is the ground truth for all launch decisions.
