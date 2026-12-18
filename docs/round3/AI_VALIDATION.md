# AI Validation

The browser agent kernel in `src/agent-core.js` owns the allowlisted tool flow and obtains deterministic engineering/flight results from the simulator. Provider text is explanatory; tests cover launch gating, forced completion/verification, offline mode, bounded agent step behavior, abort behavior, and returned research URL restriction.

## Evidence

- `tests/agent-core.js`: 14 checks passed on rerun after retaining the legacy internal outcome field.
- `tests/agent-flow.js`: 17 checks passed.
- `tests/model-api.js`: 10 mocked/API validation checks passed.
- `tests/proxy-http.js`: 42 checks passed, 0 failed, including mocked provider failures/timeouts and offline integration contract.
- No live NVIDIA request was performed. No credentials were read or printed.

## Limits and follow-up

The server API config uses `NG_LLM_MODEL` with a code default and bounds tokens/time. Browser tests are blocked by missing `jsdom`. Current validation does not establish resistance to every prompt injection, provider behavior under live rate limits, or full schema safety for every model-generated tool argument. AI remains advisory; deterministic verdicts should be shown independently.
