# Security Audit

## Reviewed controls

- `.env.example` contains empty placeholders for `NVIDIA_API_KEY` and `OLOSTEP_API_KEY`; no real credential is included.
- Provider keys are read by server-side API handlers. `api/agent.js` does not return the key, clamps prompt/message/tool counts and content sizes, applies a timeout, and uses an atomic shared Upstash limiter. Billable routes fail closed if shared limiter credentials are absent or unavailable.
- `api/research.js` bounds query length, time, attempts and result count; source URLs are restricted to safe HTTP(S) links and deduplicated.
- Mission report HTML escapes user-controlled text. Browser research/AI rendering and import paths still require full browser-context review.

## Risks and limitations

- The shared per-IP quota is an abuse-control layer, not user authentication. A visitor can still spend credits up to the configured IP quota. Configure and monitor Upstash credentials and provider budgets before enabling billable routes.
- The agent proxy accepts caller-provided function schemas after basic filtering; deterministic browser-side tool allowlists remain important.
- Multiple legacy provider-key environment aliases broaden configuration surface.
- No dependency manifest means a standard dependency vulnerability scan is not available. No security scanner was run in this baseline.
- No browser automation dependency is available to verify DOM injection, CSP behavior, accessibility, or import/export attacks end to end.

No automated scan proves complete security. No secrets were accessed, committed, or exposed. Production was not modified.
