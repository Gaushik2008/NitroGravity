# Nitro Gravity: Mission Control AI
Homingo Hack Days 2026 submission. Track: **Agents**.

## Problem
Designing a rocket means juggling thrust, mass, power, structure and cost at once. Beginners fail without knowing why; even experts iterate slowly. Nitro Gravity already explains failures after the fact. Mission Control AI closes the loop: it does the engineering.

## What it does
1. You type a mission: *"Radar and spectrometer science mission to orbit, budget $1M"*.
2. The agent reads the brief, sets the budget, and pulls the exact parts and materials catalog.
3. It proposes a design and **tests it in the real physics engine** (headless flight, every launch gate).
4. If it fails, it uses a physics-based search tool, checks the candidates, and iterates.
5. It assembles the final rocket on the pad part by part in 3D (each change is one Undo step).
6. It launches, watches the real flight, and writes a short report that only quotes tool results.

The agent never "guesses" physics: every number comes from `evaluate_design` or `launch`.

## Architecture
```
Brief -> agent loop (src/agent-core.js) <-> /api/agent (Vercel fn) <-> Nemotron 3 Ultra
        |\n        +-- research_mission -> /api/research (Vercel fn, key stays server-side) -> Olostep Search API
              |
              +-- tools: get_catalog, set_budget, evaluate_design, suggest_fixes, apply_design, launch
                    |                                   |
              sim.js (pure physics)             bridge.js -> live app: setBuild, 3D rocket, launch, debrief
```
- **Olostep research:** `research_mission` uses Olostep Search with Markdown scrape options to gather mission science, destination context and payload references. The agent returns source URLs; web content is treated as untrusted evidence and never overrides simulator checks.
- **Tool use, not prompting tricks:** OpenAI-style function calling, 7 tools with JSON schemas, validated inputs (unknown parts, booster slots, crew range all rejected or clamped with a message the model can read).
- **Grounded:** results come from the same simulator the player uses (`runHeadless`), so the agent and the game can never disagree.
- **Reliable:** step cap, abort button, bad-JSON recovery, one nudge if the model skips tools, think-tag stripping, launch allowed once.
- **Graceful degradation:** with no key or a failing API, the **local solver** runs the same tools and the same trace (greedy fixes, then a wider sweep of boosters x power x materials). The demo never dead-ends.
- **Safe proxy:** `api/agent.js` fixes the model and upstream URL, validates roles and tool schemas, caps sizes and tokens, rate-limits per IP, and never returns the key.
- **Verified:** `tests/agent-core.js` (tools, solver on 4 briefs, loop with a scripted model, abort and cap) and `tests/ui-e2e.js` (real page in jsdom flies to ORBIT through the panel).

## Setup
Deploy on Vercel (see README). Set `NVIDIA_API_KEY` and `OLOSTEP_API_KEY` in Vercel Environment Variables. Optional `NG_LLM_MODEL` to change the model. The Olostep proxy returns a clear configuration error if its key is missing; the simulator/local solver remains usable.

## Demo script (about 90 seconds)
1. Open the site, click **Ask Mission Control AI**.
2. Pick *"Radar and spectrometer science mission to orbit, budget $1M"* (a tight case: only a narrow set of designs passes).
3. Narrate the trace: catalog, evaluate (red chips), fixes, re-evaluate (green), rocket assembles in 3D.
4. Watch the launch at 6x, then read the report. Press **Undo** to show every agent change is reversible.
5. Tick *local solver only* and run again to show it works offline.

## Limits (honest)
- The agent designs within this simulator's parts catalog; it is not a real-world engineering tool.
- The rate limit is per serverless instance (best effort). Use a spend cap on the API key.
- Model behaviour varies; the loop recovers from malformed calls but a weak model may need more steps.
