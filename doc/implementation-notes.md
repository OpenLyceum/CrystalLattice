# Implementation Notes — Crystal Lattice

Developer-facing notes on this sim's architecture. The educator-facing companion is
[model.md](./model.md).

## Architecture overview

The sim's organising decision is that **all the physics and geometry lives in Scenery-free modules
under `src/common/model/`**, and every screen is a thin layer of reactive Properties on top of them.
Those modules are pure functions over plain data — no DOM, no `Node`, no `Property` — which is why the
test suite can exercise the real crystallography without a browser.

```
src/main.ts
  ├─ src/lattices-2d/        Lattices2DScreen — 2D Bravais lattices, Wigner–Seitz, coordination
  ├─ src/cubic-systems/      CubicSystemsScreen — SC / BCC / FCC, atom sharing, APF, density
  ├─ src/close-packing/      ClosePackingScreen — ABAB vs ABCABC, c/a, stacking faults
  ├─ src/miller-indices/     MillerIndicesScreen — (hkl) and [uvw], the four-stage derivation
  └─ src/aperiodic-order/    AperiodicOrderScreen — Penrose, the hat, and their diffraction

src/preferences/             simulation preferences and startup query parameters
  ├─ CrystalLatticePreferencesModel.ts     showAdvancedReadoutsProperty (shared across screens)
  ├─ CrystalLatticePreferencesNode.ts      Preferences → Simulation controls
  └─ crystalLatticeQueryParameters.ts      ?showAdvancedReadouts (boolean, default false)

src/common/                  shared panel, icon, button-option, and hotkey helpers
  ├─ CrystalLatticeButtonOptions.ts, CrystalLatticeHotkeyData.ts
  ├─ CrystalLatticePanel.ts, CrystalLatticeScreenIcons.ts
  ├─ utils/defined.ts
  ├─ model/                  pure — no Scenery imports, fully unit-tested
  │   ├─ Projection3D.ts         orthographic yaw/pitch camera + depth sorting
  │   ├─ Lattice2D.ts            2D lattice generation, Bravais classification, Wigner–Seitz
  │   ├─ CubicCell.ts            cubic cell contents, sharing fractions, APF, density
  │   ├─ ReferenceElements.ts    typed access to elements.json
  │   ├─ ClosePacking.ts         layer stacking, Jagodzinski symbols, c/a dependence
  │   ├─ MillerIndices.ts        exact rational intercept → index pipeline, families, planar density
  │   ├─ Affine2D.ts             flat 2D affine transforms for the tiling generators
  │   ├─ PenroseTiling.ts        Robinson-triangle inflation + derived vertex atlas
  │   ├─ EinsteinTiling.ts       hat metatile substitution (ported), spectre outline
  │   └─ DiffractionPattern.ts   direct-sum DFT, peak finding, symmetry measurement
  └─ view/                   shared Scenery components
      ├─ AtomNode.ts             shaded sphere + the sharing-fraction wedge
      ├─ Projected3DNode.ts      base class: owns a camera, drag-to-orbit, rebuild hook
      ├─ ControlFactory.ts       themed sliders / check boxes / combo boxes / buttons
      ├─ DerivedQuantitiesPanel.ts  the live label/value readout every screen carries
      ├─ CrystalLatticeKeyboardHelpSections.ts  shared 3D-orbit and Miller keyboard-help builders
      └─ replaceChildren.ts      replaces rebuilt children via disposeSubtree
```

Data flows model → view through AXON Properties. The view never computes crystallography; the model
never imports Scenery.

## Key design decisions

- **Pure crystallography layer (`src/common/model/`).** Unlike the one-model-per-screen layout,
  `src/common/model/` holds DOM- and Axon-free functions over plain records while each screen's
  Property-holding coordinator lives under `src/<screen>/model/`. Every formula is therefore unit-
  testable without a browser, and screen views cannot drift into computing physics.
- **Unclamped atomic radius.** The radius slider (`0.02–0.30 nm`) is deliberately not clamped at
  sphere contact: `packingFactor` follows the current radius past `1` and `spheresOverlap` flags
  the unphysical interpenetration, which is how students discover why hard-sphere contact sets the
  upper bound.
- **Icons drawn from the real geometry modules.** `CrystalLatticeScreenIcons.ts` renders home and
  navigation-bar icons through the same projection and tiling modules as the screens, so camera or
  plane bugs surface in the icons too.
- **Preset sequences rather than free text.** Close-Packing offers curated mixed
  sequences instead of free keyboard text entry, avoiding fragile string input on touch devices
  while covering the instructive cases.

### Pseudo-3D in a 2D scene graph

SceneryStack has no 3D renderer, so Screens 2, 3 and 4 project a `Vector3` model through
`Projection3D` — an immutable orthographic camera holding a yaw, a pitch and a model→view scale.

Two consequences shape the view code:

- **Occlusion comes from child order**, and child order depends on the camera. `Projected3DNode`
  therefore *rebuilds* its children on every camera change rather than repositioning them. Cell
  contents top out at a few hundred spheres, comfortably inside the budget for that.
- **Sorting whole spheres back-to-front is exact** for non-intersecting spheres of equal size, which
  is the hard-sphere case these screens model. Once the radius slider is driven past touching the
  spheres interpenetrate and the sort is no longer exact — but that state is already flagged as
  unphysical, so a slightly wrong occlusion there is the least of its problems.

`CubicCellNode` splits the cube's twelve wireframe edges into two passes, behind and in front of the
atoms, at the cube's centre depth. Without that, the cell reads as a box drawn *over* the spheres
rather than one containing them.

Subclasses guard the top of `rebuild()` with `if (this.model === undefined) return;` — the base class
calls it once from its own constructor, before subclass fields are assigned.

## Exact arithmetic for Miller indices

`MillerIndices.ts` works in a small `Rational` type rather than floats. The intercepts → reciprocals →
clear pipeline is arithmetic on exact fractions, so `(200)` stays `(200)` and never drifts
into `(100)` through rounding. A dragged handle becomes a rational via a bounded-denominator search
(`Rational.fromNumber`), which is also what gives the intercept handles their snap feel.

The four stages are all exposed on `PlaneDerivation`, because the screen shows the work rather than
just the answer.

Direction-tip input uses `nearestDirectionIndices`: enumerate the primitive integer triples
within the index bound and maximize the cosine with the requested vector, preferring the shortest
triple on angular ties. The view retains an unsnapped keyboard target so repeated small keys cross
snap boundaries. It restarts that target after pointer edits, a different model triple, a camera
change or a return from plane mode. Plane-only quantities and notes follow the mode explicitly.

## Lattice classification and snap actions

`classifyLattice` always reduces the basis before classification, including an uncentred cell.
The snap controls are buttons rather than stored selection state, so a repeated activation and
an activation after Reset All have identical behavior. The screen model uniformly scales both
canonical vectors to fit their range, keeping the ratio that determines the Bravais type.

## Aperiodic tilings

**Penrose** uses the Robinson-triangle substitution: each triangle is subdivided into smaller copies
of the same two shapes, scaled by φ. Whole rhombi are recovered by pairing triangles that share a
base edge, and the pairing is what makes the tile counts meaningful — the thick:thin ratio converging
to φ is a direct consequence of the substitution matrix.

The **matching rules** for hand placement are *derived*, not hard-coded. Undecorated Penrose rhombi
tile periodically, so "do the shapes fit?" is not the rule worth enforcing; the vertex atlas is. That
atlas is read off inflated tilings — every complete vertex of a large patch contributes its cyclic
sequence of corner angles, and the observed set *is* the atlas. It is computed lazily and cached, and
`tests/AperiodicTiling.test.ts` checks that every star sums to a full turn.

**Hand placement** builds on that atlas. `candidatePlacements` walks the patch boundary and offers
both tile shapes on both sides of every open edge, dropping only the ones that would physically
overlap; `isPatchPlacementLegal` then labels each survivor. Candidates are *labelled* rather than
filtered, because the illegal ones are the lesson: they fit flush and are refused anyway, which is
the whole content of "matching rules". Getting stuck is a reachable state and is reported as such —
it is why nobody grows large Penrose tilings this way, and the `Inflate` button next door is the
answer to it.

All candidates stay cached in `candidatesProperty`; the cheap `selectedCandidatesProperty` filters
them by the armed palette shape. It drives the board, legal-slot count and forbidden-slot summary.
The model also rejects activation with the wrong shape, so keyboard slots and pointer drops agree.
The feedback distinguishes a selected shape without a legal slot from a dead end for both shapes.

`isVertexCompletable` lays each atlas star around the vertex at each of its ten orientations and asks
whether one of them contains every occupied wedge. All the corners are matched against the same star,
gaps included, because separate groups of tiles can each fit a star while no single star holds both.

The strongest correctness check available is that a tiling the inflation guarantees is correct must
accept each of its own interior tiles back into the rest of itself; the tests run it over every
interior tile of a four-step patch.

**The hat** has no local matching rules at all. `EinsteinTiling.ts` is a TypeScript port of Craig
Kaplan's `hatviz`: the hat outline on the kite grid, the H/T/P/F metatile geometry, the 29-rule patch
assembly, and the supertile extraction that cuts the next level's metatiles out of that patch. See
[CREDITS.md](../CREDITS.md) for the BSD 3-Clause notice.

Two invariants make a broken port loud rather than silent, and both are asserted in the tests: every
hat in a patch has the same area (they are congruent copies of one 13-gon), and the
unreflected:reflected ratio approaches φ⁴, a number that falls out of the metatile system and nowhere
else.

## Diffraction

`computeDiffraction` evaluates I(**k**) = |Σⱼ exp(i**k**·**r**ⱼ)|² directly on a k-space grid. This is
not a slow substitute for an FFT — an FFT assumes uniformly sampled input, which a Penrose vertex set
by construction is not, so the direct sum is the correct tool.

Three details matter for the pattern to read correctly:

- **The forward peak is excluded** from both the normalization and the peak search. Every scatterer is
  in phase at **k** = 0, so I(0) = N² swamps everything else; normalizing against it would make the
  pattern look empty. Real diffraction experiments use a beam stop for the same reason.
- **The patch is trimmed to a disc** before transforming. A finite patch's *outline* shows up in its
  transform, and an untrimmed decagonal patch would imprint its own shape on the pattern.
- **The display is gamma-compressed** (`DISPLAY_GAMMA` in `DiffractionNode`). Bragg peaks are orders of
  magnitude brighter than the background; displayed linearly, only a handful are visible.

`measureSymmetryOrder` reports the largest n for which rotating the bright peaks by every multiple of
2π/n lands on at least 0.6 of their intensity. It evaluates those intensities from the scatterers, so
neither the window edge nor the grid spacing matters. It returns null if only two-fold symmetry shows.

`diffractionInputProperty` bundles the scatterers with their k window, one per source, so a change of
structure runs the transform once; `reset()` defers it until every Property has settled.

Cost is O(points × resolution²). At the screen's 96 × 96 grid, a few hundred scatterers is tens of
milliseconds; the inflation controls are capped (`MAX_INFLATION_STEPS`, `MAX_HAT_STEPS`) so the
transform stays interactive, and the Inflate button disables at the cap rather than letting the frame
rate quietly collapse.

## Accessibility

Every screen ships the three required layers:

- a `*ScreenSummaryContent` with a **live** `currentDetailsContent` derived from model Properties, so
  re-reading the summary reports the current state — including the answers the screen exists to
  produce (the Bravais type, the packing fraction, the measured symmetry order);
- an `accessibleName` on every interactive node, sourced from the `a11y` string group. The
  `ControlFactory` helpers take it as a *required* argument, so the compiler catches an omission;
- an explicit `pdomOrder` on a wrapper Node, with Reset All last.

Draggable plain Nodes (the 2D vector handles, the rotatable cells) also spread
`AccessibleInteractiveOptions`, which makes them focusable and gives them a role and an `aria-label`.
The Miller intercept handles use the slider role, with value text such as "1/2". On the two pure-3D screens
(`CubicSystemsKeyboardHelpContent` and `ClosePackingKeyboardHelpContent`), keyboard help documents
only arrow-key orbit (`CrystalLatticeHotkeyData.ROTATE_VIEW` via `CrystalLatticeKeyboardHelpSections.ts`)
plus standard slider, combo-box, and basic actions — nothing on those screens is 2D-draggable by
keyboard and WASD is unbound. In `PlacementNode`, tile dragging is pointer-only while the focusable
slot buttons provide the keyboard placement path.

## Object lifetime

Screen models and screen views are created once and live as long as the sim, so their links and
`DerivedProperty`s are never unlinked. Nodes rebuilt at runtime are released with `replaceChildren`
(which calls `disposeSubtree`), and the view nodes with a `dispose()` (`AtomNode`,
`Projected3DNode` and its subclasses `CubicCellNode`, `LayerStackNode`, and `MillerCellNode`, plus
`Lattice2DNode`, `PlacementNode`, `DiffractionNode`, and `TilingNode`) unlink everything they
attached to longer-lived Properties and dispose their input listeners and rebuilt/handle subtrees.
`tests/memory-leak.test.ts` checks all five screen models plus all of those view nodes against
shared models, including `expectNoListenerGrowth` assertions on their string, accessible-name,
hotkey, manually linked color, and model Properties so a missed unlink fails the test.

## Testing

- Pure-model unit suites under `tests/`: `Projection3D.test.ts` (orthographic projection and depth
  order), `Lattice2D.test.ts` (reduced-basis Bravais classification, coordination, Wigner–Seitz
  areas), `CubicCell.test.ts` (atom sharing, APF, theoretical density against reference elements),
  `ClosePacking.test.ts` (Jagodzinski stacking symbols, HCP/FCC packing equality, `c/a`
  dependence), `MillerIndices.test.ts` (exact rational pipeline, the `(200)` common factor, planar
  density), `AperiodicTiling.test.ts` (Penrose ratio → `φ`, vertex atlas and joint corner matching,
  interior-tile re-insertion, hat area congruence and `φ⁴` reflection ratio) and
  `DiffractionPattern.test.ts` (4-, 6- and 10-fold peak symmetry).
- Screen-model suites: `Lattices2DModel.test.ts` (snap actions and ratio-preserving scaling at
  slider bounds), `MillerDirectionModel.test.ts` (bounded primitive direction snapping and reset)
  and `PlacementModel.test.ts` (armed-shape filtering, legal/dead-end feedback and reset).
- `CubicSystemsModel.test.ts` (element comparison), `MillerInterceptModel.test.ts` (every intercept
  stop) and `AperiodicOrderModel.test.ts` (symmetry order per mode, one transform per change, refusals).
- `tests/memory-leak.test.ts` — WeakRef/GC checks on all five screen models and disposable view
  nodes, plus `expectNoListenerGrowth` assertions on shared string, accessible-name, hotkey and
  color Properties.
- `tests/browser/review-regressions.spec.ts` (`npm run test:browser`) — Playwright checks on snap
  buttons, drag handles, tile palette/slots, direction mode, plane-only rows and locale switching.
