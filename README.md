# Crystal Lattice

[![CI](../../actions/workflows/ci.yml/badge.svg)](../../actions/workflows/ci.yml)

**[Launch the simulation](https://openlyceum.github.io/CrystalLattice/)**

An interactive simulation of crystal structure, built with
[SceneryStack](https://scenerystack.org/), Vite 8, TypeScript 7, and Biome 2.

Students build 2D Bravais lattices and 3D cubic and close-packed structures, read off the
quantities that follow from them, learn to index planes and directions — and then, on the last
screen, meet the case where the repeating unit cell every earlier screen assumed turns out not to
be necessary at all.

## Features

| Screen | What it shows |
|---|---|
| **2D Lattices** | Drag two primitive vectors and find the five 2D Bravais lattices. Primitive cell, Wigner–Seitz construction, coordination shell, areal density. |
| **Cubic Systems** | Build SC, BCC and FCC cells. Count shared atoms, discover the touching condition by dragging into it, and compare the computed density against real cubic metals. |
| **Close-Packing** | Stack ABAB versus ABCABC and watch the packing fraction *not* move. Axial-ratio slider, real-metal c/a table, and h/c classification of any stacking sequence. |
| **Miller Indices** | Drag an intercept handle along each axis and watch the derivation follow: intercepts → reciprocals → clear fractions → indices, shown in full. Includes why (200) ≠ (100). |
| **Aperiodic Order** | Penrose tilings and the 2023 "hat" monotile, with a live diffraction pattern beside a periodic lattice's: both sharp, but only one with ten-fold symmetry. Lay Penrose rhombi by hand against the matching rules, and find the dead ends that make inflation the practical way to grow one. |

The physics is documented for educators in [`doc/model.md`](doc/model.md) and for developers in
[`doc/implementation-notes.md`](doc/implementation-notes.md).

### Under the hood

- Model/view separation, with all crystallography in Scenery-free modules under `src/common/model/`
- Unit tests covering the geometry, the tiling generators, the matching rules, and the diffraction transform
- Full Interactive Description support: live screen summaries, named controls, explicit PDOM order
- English, Spanish, and French localization via `StringManager`
- Default and projector color profiles
- Progressive Web App (installable, offline-capable)
- Git hooks for Biome pre-commit checks
- Shared GitHub Actions CI via `OpenLyceum/Baton`

## Quick Start

Requires **Node 26+** (run `nvm alias default 26` to select it locally). npm warns on
older Node, where scripts may fail. In Claude Code cloud sessions, `.claude/hooks/session-start.sh`
installs Node 26 and dependencies automatically.

```bash
npm install
npm run icons    # generate PNG icons from public/icons/icon.svg
npm start        # dev server → http://localhost:5173
```

## Scripts

| Command | Description |
|---|---|
| `npm start` / `npm run dev` | Start Vite dev server |
| `npm run build` | Type-check + production build → `dist/` |
| `npm run build:single` | Type-check + self-contained single-file HTML build |
| `npm run preview` | Preview the production build locally |
| `npm test` | Run Vitest unit tests (includes memory-leak suite) |
| `npm run test:watch` | Vitest in watch mode |
| `npm run test:browser` | Run the sim's Playwright specs in `tests/browser/` |
| `npm run test:fuzz` | Playwright fuzz smoke: pointer (`?fuzz`) + keyboard (`?fuzzBoard`), with `?ea`, 30s each |
| `npm run test:fuzz -- 90` | Same fuzz for 90 seconds (`--duration 90` or `FUZZ_DURATION=90` also work) |
| `npm run test:fuzz:quick` | Shorter fuzz smoke (10s) |
| `npm run test:fuzz:long` | Longer fuzz smoke (300s) |
| `npm run test:soak` | By-hand leak soaks: headless, then browser |
| `npm run test:soak:headless` | Headless soak only (`tests/soak/headless.soak.ts`) |
| `npm run test:soak:browser` | Browser soak only (`tests/soak/browser.spec.ts`) |
| `npm run test:architecture` | Node tests of the dependency-cruiser and Biome plugin rules |
| `npm run check` | TypeScript type check (sources, scripts and tests) |
| `npm run watch` | TypeScript type check in watch mode |
| `npm run lint` | Biome check (warnings fail too) |
| `npm run check:unused` / `npm run knip` | Report unused files, exports, and dependencies (also a required CI step) |
| `npm run check:architecture` | dependency-cruiser layer and cycle rules on `src/` (also in pre-push, release and CI) |
| `npm run format` | Auto-format all files |
| `npm run fix` | Lint + auto-fix |
| `npm run icons` | Regenerate PNG icons from `public/icons/icon.svg` |
| `npm run release` | `check && lint && check:architecture && build && test`, then version patch + push tags |
| `npm run clean` | Remove `dist/` |

The sim starts at `version: "0.0.0"` in `package.json`. Bump only when cutting a release (for example `npm version patch` and a matching git tag).

## Tech Stack

| Tool | Version | Purpose |
|---|---|---|
| [SceneryStack](https://scenerystack.org/) | ^3.0.0 | Simulation framework |
| [Vite](https://vitejs.dev/) | ^8 | Build tool + dev server |
| [TypeScript](https://www.typescriptlang.org/) | ^7 | Type-safe JavaScript |
| [Biome](https://biomejs.dev/) | ^2.5 | Linting + formatting |
| [vite-plugin-pwa](https://vite-pwa-org.netlify.app/) | ^2 | PWA + service worker |

## License

GNU Affero General Public License v3.0 or later — see [OpenLyceum org license](https://github.com/OpenLyceum/.github/blob/main/LICENSE).

`src/common/model/EinsteinTiling.ts` is a port of Craig S. Kaplan's `hatviz`, used under its
BSD 3-Clause licence; the full notice and the scientific sources are in [CREDITS.md](CREDITS.md).

## Contributing

See [OpenLyceum contributing guidelines](https://github.com/OpenLyceum/.github/blob/main/CONTRIBUTING.md).
Report bugs via GitHub Issues; use org issue templates.
