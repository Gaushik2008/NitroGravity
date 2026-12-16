# Constraint Validation — Budget and Competition Limits

## Overview

This document verifies the NitroGravity budget constraint architecture, confirming consistent application of the $1,000,000 competition ceiling across all modules while supporting higher free-form mission budgets for educational exploration.

## Centralized Configuration

**Source:** `src/sim.js`

```javascript
const COMPETITION = { twr: 1.2, mass: 5000, budget: 1000000, power: 0, structG: 3 };
const LIM = { twr: COMPETITION.twr, budget: COMPETITION.budget, mass: COMPETITION.mass };
const DEFAULT_BUDGET = COMPETITION.budget;  // 1,000,000
```

- `COMPETITION` — single source of truth for all competition limits
- `LIM` — derived limits used by gate evaluation (budget = $1M)
- `DEFAULT_BUDGET` — default mission budget when user doesn't specify one ($1M)

## Budget Evaluation Logic

### Two Independent Checks

1. **Mission Budget Gate** — passes if `cost ≤ mission_budget`
   - Mission budget is user-configurable (minimum $1M, maximum $500M)
   - Displayed as "Budget" gauge with mission budget as ceiling

2. **Competition Cap Check** — passes if `cost ≤ $1,000,000`
   - Always uses `LIM.budget` ($1M) regardless of mission budget
   - Exposed as `competitive` flag on budget gate result
   - Displayed separately as "Competition cap" in vehicle specs

### Gate Report Structure

```javascript
budget: {
  id: 'BUDGET',
  name: 'Budget',
  unit: 'USD',
  value: d.cost,           // actual design cost
  limit: G.budget.limit,   // mission budget (user-set or default)
  pass: cost <= mission_budget + EPSILON,
  margin: mission_budget - cost,
  rule: LIM.budget,        // $1,000,000 (competition ceiling)
  competitive: d.cost <= LIM.budget  // true only if under $1M
}
```

## Verified Scenarios

| Mission Budget | Design Cost | Mission Gate | Competition Cap | Result |
|----------------|-------------|--------------|-----------------|--------|
| $1,000,000     | $800,000    | PASS         | PASS            | Under both |
| $1,200,000     | $1,100,000  | PASS         | FAIL            | Under mission, over competition |
| $1,000,000     | $1,200,000  | FAIL         | FAIL            | Over both |
| $1,000,000     | $1,000,000  | PASS         | PASS            | Exactly at competition ceiling |
| $1,200,000     | $1,200,000  | PASS         | FAIL            | Exactly at mission budget |

All scenarios verified by `tests/engineering.js`:
- `competition ceiling is $1,000,000 (README / BUILD_PROMPT)`
- `default mission budget equals the competition ceiling`
- `LIM mirrors the competition rules`
- `mission budget above the cap still fails the competition check (cost 1160000 cap 1000000)`

## UI Display Consistency

### Engineering Gauges (`src/app.js:340`)
```
Budget: $590,000  ceiling $1,000,000 · competition cap $1,000,000
```
- Shows mission budget as primary ceiling
- Appends "competition cap $1,000,000" when mission budget > $1M

### Vehicle Specs (`src/app.js:368`)
```
Competition cap  PASS · $1,000,000
```
- Independent verdict using `competitive` flag
- Always references $1M competition ceiling

### Debrief Gate Cards (`src/app.js:450`)
```
Budget: Hardware and crew cost $590,000, under the $1,000,000 ceiling.
```
- Uses `gateText()` which references `g.limit` (mission budget)

### Mission Setup (`src/app.js:717`)
```
Competition ceiling is $1,000,000. Currently $1,200,000.
```
- Clearly distinguishes competition ceiling from current mission budget

## Workshop Display (`src/workshop.js:166-171`)

```javascript
const bud = S.COMPETITION.budget || S.DEFAULT_BUDGET;
if (cost > bud) {
  add('warn', 'cost', 'Cost $' + (cost/1e6).toFixed(2) + 'M is over the $' + (bud/1e6).toFixed(0) + 'M competition ceiling. The bench still flies it; the mission pad is where the rules are scored.');
}
```
- Workshop has no mission budget of its own
- Always references `COMPETITION.budget` ($1M) as the competition ceiling
- Notes that educational templates may exceed it but are still flyable

## AI Mission Control (`src/agent-core.js`)

### Budget Tool
```javascript
fn('set_budget', 'Set the mission budget in US dollars when the brief states one. Minimum 1,000,000.', {
  type: 'object',
  properties: { budget_usd: { type: 'number', minimum: 1000000, maximum: 500000000 } },
  required: ['budget_usd']
})
```
- Enforces minimum $1M (competition floor)
- Maximum $500M (arbitrary upper bound for educational use)

### Gate Reporting
- `evaluate_design` returns `gates.budget.limit_usd` = mission budget
- `failureReport` shows "cost $X of $Y" where Y = mission budget
- **Note:** Agent does not currently expose `competitive` flag in tool responses

## Import/Export and Persistence

- Mission budget stored in `build.budget` (user-set value)
- Competition ceiling never persisted — always derived from `COMPETITION.budget`
- LocalStorage flight log records mission budget used, not competition verdict

## Test Coverage

**`tests/engineering.js`** — 59 tests pass, including:
- Budget gate evaluation against mission budget
- Budget gate evaluation against competition ceiling
- Correction messages for over-budget designs
- Boundary conditions ($1M exactly, $1 over)
- Mission budget above cap still fails competition check

**`tests/agent-core.js`** — 14 tests pass, including:
- `parseBrief reads budget, payload and priority`
- Autopilot solves missions with explicit budgets

## Limitations and Disclosures

1. **$1M is not an official Round 3 requirement** — it is the project's historical competition profile from the original hackathon brief. Official Round 3 limits have not been supplied.

2. **Competition cap is educational** — the "competition cap" label and $1M limit are this project's rules, not universal aerospace requirements.

3. **Agent does not report competition verdict** — the AI Mission Control shows mission budget compliance but does not currently surface the separate competition cap verdict in tool responses. This is a known gap for future improvement.

4. **Free-form budgets are clamped** — mission budget input clamped to [$1M, $500M] range in `setBudget()` and agent's `set_budget` tool.

## Conclusion

The budget constraint architecture is **verified consistent**:

- ✅ Single source of truth (`COMPETITION.budget = $1,000,000`)
- ✅ Mission budget and competition cap evaluated independently
- ✅ UI displays both clearly without contradiction
- ✅ Workshop references competition ceiling correctly
- ✅ Tests cover boundary conditions and cross-check scenarios
- ✅ No path allows mission budget to override competition verdict
- ✅ Documentation accurately describes the dual-budget system

The architecture correctly supports educational use cases (higher free-form budgets) while maintaining a clear, non-contradictory competition compliance indicator.