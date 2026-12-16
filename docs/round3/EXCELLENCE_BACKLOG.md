# Excellence Backlog — NitroGravity 10/10 Program

**Created**: 2026-12-15  
**Status**: Active  
**Current Score**: 8.5/10 (baseline from Phase 13)

---

## Priority Scoring

Each item scored on: Criticality × User Value × Judging Impact ÷ (Effort × Regression Risk)

| Priority | Meaning |
|----------|---------|
| P0 | Critical — blocks 10/10, high impact, low risk |
| P1 | High — significant quality gap, feasible fix |
| P2 | Medium — noticeable improvement, moderate effort |
| P3 | Low — polish, nice-to-have |

---

## Backlog Items

### AI Intelligence & Reliability (Target: 10/10, Current: ~6/10)

| ID | Dimension | Title | Priority | Status |
|----|-----------|-------|----------|--------|
| AI-01 | AI Intelligence | Agent panel shows "Local solver" even when LLM key configured but unreachable — no clear provider failure indication | P0 | ✅ Done |
| AI-02 | AI Intelligence | Agent thinks aloud but user can't distinguish LLM reasoning from tool results — no visual separation | P0 | ✅ Done |
| AI-03 | AI Explainability | Research evidence panel shows links but no excerpt preview — user must click to verify | P1 | 🔴 Open |
| AI-04 | AI Explainability | No visible tool execution status (pending/running/complete/failed) — user doesn't know what's happening | P1 | 🔴 Open |
| AI-05 | AI Reliability | Agent can get stuck in loops when LLM returns malformed tool calls — no recovery UI | P1 | 🔴 Open |
| AI-06 | AI Explainability | Final report doesn't clearly separate "simulator says" vs "LLM says" vs "research says" | P1 | 🔴 Open |
| AI-07 | AI Intelligence | Offline mode indicator is a checkbox — should be a clear status banner with explanation | P2 | 🔴 Open |
| AI-08 | AI Intelligence | Example briefs are hardcoded — should adapt to current mission configuration | P2 | 🔴 Open |

### Visual Design & UX (Target: 10/10, Current: ~7/10)

| ID | Dimension | Title | Priority | Status |
|----|-----------|-------|----------|--------|
| UX-01 | Visual Design | Hero stat strip shows generic values (not current build) — misleading first impression | P0 | ✅ Done |
| UX-02 | Visual Design | No loading state when switching views (Mission/Build/Flight/Debrief/Workshop/Agent) | P0 | ✅ Done |
| UX-03 | Visual Design | Sidebar collapsed state (rail) shows only icons — no tooltips for icon meanings | P1 | ✅ Done |
| UX-04 | UX | Validation dialog opens but doesn't auto-scroll to failed gates | P1 | ✅ Done |
| UX-05 | UX | Debrief charts have no axis labels or units visible — hard to interpret | P1 | ✅ Done |
| UX-06 | UX | Flight telemetry HUD uses abbreviations without legend (maxQ, T/W, etc.) | P1 | ✅ Done |
| UX-07 | Visual Design | Color contrast not formally validated — some muted text may fail WCAG AA | P1 | 🔴 Open |
| UX-08 | UX | Workshop canvas has no empty-state guidance when no parts placed | P1 | 🔴 Open |
| UX-09 | Visual Design | Mission setup wizard steps lack progress indication (4 steps but no stepper) | P2 | 🔴 Open |
| UX-10 | UX | No keyboard shortcut legend — power users can't discover shortcuts | P2 | 🔴 Open |
| UX-11 | Visual Design | Agent panel trace list grows indefinitely — no virtualization or collapse | P2 | 🔴 Open |
| UX-12 | UX | Flight pause button exists but no visual feedback when pressed | P2 | 🔴 Open |

### 3D Workshop Experience (Target: 10/10, Current: ~6/10)

| ID | Dimension | Title | Priority | Status |
|----|-----------|-------|----------|--------|
| WS-01 | Workshop | Inspector panel shows raw numbers — no unit labels, no validation feedback | P0 | ✅ Done |
| WS-02 | Workshop | No visual indication when part placement is invalid (overlap, out of bounds) | P0 | ✅ Done |
| WS-03 | Workshop | Camera controls not documented — user discovers by accident | P1 | 🔴 Open |
| WS-04 | Workshop | Template preview shows wireframe only — no rendered preview | P1 | 🔴 Open |
| WS-05 | Workshop | Undo/redo has no visual feedback (no toast, no highlight) | P1 | 🔴 Open |
| WS-06 | Workshop | Import/export JSON has no success/error confirmation | P1 | 🔴 Open |
| WS-07 | Workshop | Part palette categories not visually grouped — long flat list | P2 | 🔴 Open |

### Simulation Presentation (Target: 10/10, Current: ~7/10)

| ID | Dimension | Title | Priority | Status |
|----|-----------|-------|----------|--------|
| SIM-01 | Simulation | Flight outcome "ORBIT" still shown in trace/log — contradicts terminology fix | P0 | ✅ Done |
| SIM-02 | Simulation | No visual distinction between simulation phases (ascent, staging, coast, apogee) | P1 | 🔴 Open |
| SIM-03 | Simulation | Debrief doesn't show staging events visually (just text list) | P1 | 🔴 Open |
| SIM-04 | Simulation | Monte Carlo results shown as raw numbers — no histogram or confidence intervals | P2 | 🔴 Open |

### Educational Experience (Target: 10/10, Current: ~6/10)

| ID | Dimension | Title | Priority | Status |
|----|-----------|-------|----------|--------|
| EDU-01 | Education | No contextual help/tooltips for engineering terms (TWR, delta-v, max-Q, specific impulse) | P0 | ✅ Done |
| EDU-02 | Education | Validation dialog assumptions list is technical — no plain-language explanations | P0 | 🔴 Open |
| EDU-03 | Education | No guided tutorial/walkthrough for first-time users | P1 | 🔴 Open |
| EDU-04 | Education | Reference flight comparison table lacks plain-language interpretation | P1 | 🔴 Open |

### Architecture & Code Quality (Target: 10/10, Current: ~7/10)

| ID | Dimension | Title | Priority | Status |
|----|-----------|-------|----------|--------|
| ARCH-01 | Architecture | index.html is 434 KB monolith — no code splitting, all JS in one file | P1 | 🔴 Open |
| ARCH-02 | Architecture | No TypeScript — no compile-time safety for simulator/agent contracts | P2 | 🔴 Open |
| ARCH-03 | Architecture | CSS custom properties not organized as design tokens — hard to maintain | P2 | 🔴 Open |

### Performance & Responsiveness (Target: 10/10, Current: ~6/10)

| ID | Dimension | Title | Priority | Status |
|----|-----------|-------|----------|--------|
| PERF-01 | Performance | Trade study (20s) and optimizer (11s) block main thread — no Web Worker | P1 | 🔴 Open |
| PERF-02 | Performance | Workshop mesh generation on main thread — jank on complex rockets | P1 | 🔴 Open |
| PERF-03 | Performance | Three.js scene renders continuously even on hidden views | P2 | 🔴 Open |

### Security & Resilience (Target: 10/10, Current: ~7/10)

| ID | Dimension | Title | Priority | Status |
|----|-----------|-------|----------|--------|
| SEC-01 | Security | No CSP header — XSS risk if any injection vector missed | P1 | 🔴 Open |
| SEC-02 | Resilience | No error boundary — JS error crashes entire app | P1 | 🔴 Open |
| SEC-03 | Resilience | localStorage quota exceeded not handled — silent data loss | P2 | 🔴 Open |

### Testing & Reproducibility (Target: 10/10, Current: ~8/10)

| ID | Dimension | Title | Priority | Status |
|----|-----------|-------|----------|--------|
| TEST-01 | Testing | Playwright E2E flaky — server startup race conditions | P1 | 🔴 Open |
| TEST-02 | Testing | Workshop E2E selectors all failing — no coverage for core workshop flows | P1 | 🔴 Open |
| TEST-03 | Testing | No visual regression testing | P2 | 🔴 Open |

### Demonstration & Judging Impact (Target: 10/10, Current: ~7/10)

| ID | Dimension | Title | Priority | Status |
|----|-----------|-------|----------|--------|
| DEMO-01 | Demo | No "one-click demo" mode — judge must manually navigate | P0 | 🔴 Open |
| DEMO-02 | Demo | No offline-first demo fallback documented for judge without internet | P1 | 🔴 Open |
| DEMO-03 | Demo | Apollo 11 reference case not highlighted in UI — judge must dig | P1 | 🔴 Open |

---

## Completed Items

| ID | Title | Completed | Evidence |
|----|-------|-----------|----------|
| — | Terminology fix: "100 km altitude milestone" not "orbit" | 2026-12-15 | Commit 2fd233e |
| — | Dual-budget architecture documented | 2026-12-15 | CONSTRAINT_VALIDATION.md |
| — | Apollo 11 reference case with error table | 2026-12-15 | Validation dialog |
| — | 139/139 unit tests passing | 2026-12-15 | npm test |
| — | Security audit: credential isolation, XSS protection | 2026-12-15 | proxy-http.js 42/42 |
| — | Accessibility: ARIA, reduced motion, safe areas | 2026-12-15 | Manual + E2E |
| UX-01 | Hero stat strip shows actual current build values | 2026-12-16 | index.html renderHero() |
| UX-02 | Loading states for view transitions | 2026-12-16 | index.html setView() + CSS |
| EDU-01 | Contextual tooltips for engineering terms | 2026-12-16 | .tip[data-tip] system |
| SIM-01 | Remove "ORBIT" from flight trace/log | 2026-12-16 | OUTCOME_TEXT, CAUSE, headings |
| WS-01 | Inspector panel with unit labels and validation | 2026-12-16 | .f input.bad, .ferr, .fhint |
| WS-02 | Visual indication for invalid part placement | 2026-12-16 | Overlap/OOB checks, 3D highlight, list badges |
| UX-03 | Sidebar collapsed state tooltips for icon meanings | 2026-12-16 | #app.bay-closed .sb-nav button[data-tooltip] |
| UX-04 | Validation dialog auto-scroll to failed gates | 2026-12-16 | openValidation() tracks firstFailRow, scrollIntoView |
| UX-05 | Debrief charts axis labels and units | 2026-12-16 | chart() adds yTicks, xTicks, yTitle, xTitle |
| UX-06 | Flight telemetry HUD legend for abbreviations | 2026-12-16 | updHUD() adds .tip[data-tip] to all labels |

---

## Next Actions (Priority Order)

1. **AI-01**: Clear provider failure indication in agent panel
2. **AI-02**: Visual separation of LLM reasoning vs tool results
3. **DEMO-01**: One-click demo mode
4. **SEC-01**: Add CSP header
5. **PERF-01**: Move trade study/optimizer to Web Workers