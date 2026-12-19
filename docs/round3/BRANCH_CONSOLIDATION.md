# Round 3 branch consolidation

This integration candidate starts at the exact uploaded ZIP and remote `round3-readiness` revision (`0f2114e`). The fetched GitHub `main` at `ef48fbd` is its ancestor. No force push, deletion, or replacement of remote branch history is needed.

| Remote branch | Resolution |
|---|---|
| `round3-readiness` | Retained as the active release baseline. |
| `engineering-foundation`, `test/engineering-foundation-4d58dd2` | Same historical commit `4d58dd2`. The vehicle report, ideal delta-v, staging and hand-calculated tests are present in the newer simulator; newer standard gravity, per-stage budgets and constraint tests are retained. |
| `design-refresh` | Historical six-commit UI experiment ending at `2dfd7f3`; its five changed files conflict with the newer Round 3 UI/simulator. Do not restore the obsolete intro, mission rail, or old orbit labels. Retain Round 3 design and source, and keep the historical commits reachable. |
| `claude/pitch-experience` | Preserve the original presentation and evidence in [a clearly labelled historical archive](../archive/historical-pitch/README.md), not as current Round 3 judging evidence. Its ORBIT terminology, screenshots, and counts are from an earlier revision. |
| Other remote branches | Already ancestors of the Round 3 baseline. |

Current judge evidence: [competition readiness](COMPETITION_READINESS.md), [demo playbook](DEMO_PLAYBOOK.md), [engineering validation](ENGINEERING_VALIDATION.md), and [test report](TEST_REPORT.md). The 100 km altitude milestone does not establish orbital insertion.

## Release candidate fixes

The preceding PR CI recorded 12 failures across 75 browser scenarios, and the preview build failed because dependencies had not been installed. This candidate corrects the unsupported Playwright viewport assertion, populates actual launch telemetry at countdown start, avoids rendering the hidden launchpad while the workshop is shown, and makes precomputed workshop playback advance by real elapsed time rather than slowing down on low-frame-rate devices. It installs locked dependencies before building the preview and runs each of the three existing browser projects independently in CI (no removed cases). The generated entrypoint is rebuilt from source.

Treat this candidate as pending release verification until the complete CI suite is green and the owner explicitly approves the main-branch update (which may initiate production deployment). Historical branches are reconciled by preserving their ancestry with the documented current-tree/archival decisions above.
