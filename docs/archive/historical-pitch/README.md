> **Historical snapshot — not current judging evidence.** This deck predates Round 3. Its ORBIT labels denote the 100 km altitude milestone, not orbital insertion. Numerical outputs, screenshots, and test counts belong to its original revision. See [current Round 3 evidence](../../round3/COMPETITION_READINESS.md).

# NitroGravity: The Mission Experience

A standalone interactive pitch for NitroGravity. It does not change the application.

## Run it

Open `pitch/index.html` in a browser (no build step, no dependencies, works offline; fonts fall back to system fonts if Newsreader/Inter are not installed). Or serve the folder: `python3 -m http.server -d pitch 8080`.

## Controls

Arrow keys / Page Up / Page Down: previous or next chapter. `G` or `O`: chapter overview. `N`: presenter notes. `F`: full screen. `Esc`: close overview. The header has matching buttons.

## Contents

| File | Purpose |
|---|---|
| `index.html` | The 12-part experience: 10 story chapters, live demonstration, judge Q&A and evidence |
| `assets/` | Screenshots captured from the running app, plus the repository's own rocket renders |
| `PITCH_SCRIPT.md` | 30 s, 2 min, 3 min, 1 min, 30 s pitches and the 8-minute script |
| `DEMO_GUIDE.md` | Repeatable live demo with fallbacks |
| `JUDGE_QA.md` | Hard questions with answers and limitations |
| `EVIDENCE_APPENDIX.md` | Feature inventory (A/B/C) and recorded outputs |
| `VERIFICATION_REPORT.md` | What was tested and what is incomplete |

Screenshots were captured with a headless browser against the generated `index.html`. They are not mock-ups.
