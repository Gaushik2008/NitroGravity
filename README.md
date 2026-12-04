# NITRO GRAVITY

3D space mission design game for the NASA Space Apps Challenge (Team Nitro Gravity, Chennai).
Assemble a rocket from parts and structure materials, launch it, and read a debrief that names the exact cause of success or failure.

**Rules:** thrust-to-weight >= 1.2, budget <= $1.0M, mass <= 5,000 kg, net power > 0 kW. Liftoff load above 3 g breaks plain aluminium (stronger materials hold more).

## Run
Open `index.html` in a browser (Three.js r128 loads from cdnjs). No build step needed.

## Develop
- `src/sim.js` physics, parts, materials, advisor (pure, no DOM)
- `src/app.js` Three.js scene, UI, debrief
- `src/head.html` markup and styles
- `python3 build.py` rebuilds `index.html`
- `node tests/sim-golden.js` prints the three golden builds (A crashes, B reaches orbit, C fails power and budget)

## v3 UI refresh
Cinematic landing (serif and heavy-sans headline, glass stat bar, two entry buttons), floating glass nav, framed engineering bay and live viewport, segmented part tabs, refreshed gauges, debrief and mission-setup drawer. All features, element IDs and keyboard shortcuts are unchanged. Small UX fixes: inline validation in Mission planner (no blocking dialog) and the debrief opens at the top. Fonts: see v4 below.

## v4 layout and type
- Claude-style layout: a persistent left sidebar flush to the screen edge (logo and collapse toggle, icon nav for Mission, Setup and Build & launch, the engineering bay as scrolling sections, team footer) beside a flush main area with a slim top bar. The toggle collapses the sidebar to an icon rail. Mission setup opens as its own column between the sidebar and the viewport, so nothing is covered; on screens under 1280px the sidebar collapses to the rail while setup is open and comes back when it closes. On phones the sidebar content stays stacked under the viewport, the top nav is unchanged and setup is a bottom sheet.
- Type: Claude-style pairing. Newsreader (serif) for headings and Inter for all UI text and numbers, with `Anthropic Serif` / `Anthropic Sans` first in the stack so they win wherever installed. Colour scheme unchanged.

## Your own material (Mission setup, step 3)
"Add your own material" asks for: name, density (g/cm3), yield strength (MPa), melting range, thermal conductivity (W/m.K), composition, where it is used, and the rocket attachment it goes on (plus an optional relative cost). Entries are validated with an inline message under the field. Density, yield strength and melting point are mapped to the mass, load-limit and heat multipliers the simulator already uses (Al 2219 = x1.00), so the material is scored and can be launched like the built-in ones. Conductivity, composition, use and attachment are recorded and shown on its card. Text is stripped of markup characters. `node tests/user-material.js` covers validation and the mapping.

## Roadmap
Agency flag creator, grid VAB, docking, landing, re-entry. Full spec in `docs/BUILD_PROMPT.md`.

Ascent physics is simplified for learning. Not affiliated with NASA.

## v2 changes
- Inter typography and a cinematic landing page with Earth, Moon and Mars destinations (per-world gravity, air density and sky).
- Upgraded 3D models: ogive nose, bell engines, grid fins, panel lines, decal, segmented solar wings, lattice launch tower, floodlights, exhaust light, image-based reflections.

## Deploy to Vercel
Import this repo at vercel.com/new. It is a static site: no build command, output directory `.` (already set in `vercel.json`).

## Mission setup (side peek)
"Plan mission" opens a side panel (bottom sheet on phones): destination and objective, budget (default $10M), materials with composition, a suits / maybe / poor-fit verdict against the current design, a custom blend mixer, and a what-to-use-where guide. Launch checks use the chosen budget.

## Staging
Boosters separate, the engine section drops after core cutoff, the fairing splits at 70 km and the solar array deploys in orbit.
