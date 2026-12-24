/**
 * PenroseTiling.ts
 *
 * Generates Penrose P3 (rhombus) tilings by inflation, for sub-mode A of the
 * Aperiodic Order screen.
 *
 * ── Why inflation and not matching rules ──────────────────────────────────────
 * Placing tiles by matching their edge markings is the *definition* of a
 * Penrose tiling, but generating a large one that way is a constraint-satisfaction
 * search that can dead-end. The substitution ("inflation") rule instead
 * subdivides every tile deterministically, so n steps always produce a correct
 * tiling of φ²ⁿ times the area. The screen uses matching rules for the
 * hand-placement mode and inflation for the "grow me a big one" button.
 *
 * ── The Robinson triangles ────────────────────────────────────────────────────
 * Each rhombus is cut along a diagonal into two mirror-image Robinson triangles,
 * and the substitution is stated on those halves:
 *
 *   ACUTE  (36°–72°–72°) — half of a THIN rhombus (36°/144°)
 *   OBTUSE (108°–36°–36°) — half of a THICK rhombus (72°/108°)
 *
 * Every triangle is isoceles with the apex listed first; the two legs run from
 * the apex to `b` and `c`, and `b`→`c` is the base along which two halves glue
 * back into a rhombus.
 *
 * ── Tile frequency ────────────────────────────────────────────────────────────
 * The substitution matrix is [[1, 1], [1, 2]] (an acute yields one of each; an
 * obtuse yields one acute and two obtuse), whose leading eigenvalue is φ² and
 * whose eigenvector ratio is φ. So thick:thin → φ = 1.618… as the tiling grows —
 * the quantitative payoff the screen reports.
 *
 * No Scenery imports — unit-testable without a DOM.
 */

import { roundSymmetric, Vector2 } from "scenerystack/dot";
import { defined } from "../utils/defined.js";

/** The golden ratio, φ = (1 + √5)/2. Both the inflation factor's root and the tile-count limit. */
export const GOLDEN_RATIO = (1 + Math.sqrt(5)) / 2;

/** The two Robinson triangles. */
export const RobinsonTriangleType = {
  /** 36°–72°–72°; two of these make a thin rhombus. */
  ACUTE: "acute",
  /** 108°–36°–36°; two of these make a thick rhombus. */
  OBTUSE: "obtuse",
} as const;

export type RobinsonTriangleType = (typeof RobinsonTriangleType)[keyof typeof RobinsonTriangleType];

/** The two Penrose rhombi. */
export const RhombusType = {
  /** 36°/144° — built from two acute Robinson triangles. */
  THIN: "thin",
  /** 72°/108° — built from two obtuse Robinson triangles. */
  THICK: "thick",
} as const;

export type RhombusType = (typeof RhombusType)[keyof typeof RhombusType];

/** Half a rhombus: the apex `a`, and the base running `b` → `c`. */
export type RobinsonTriangle = {
  readonly type: RobinsonTriangleType;
  readonly a: Vector2;
  readonly b: Vector2;
  readonly c: Vector2;
};

/** A whole rhombus, as its four vertices in order. */
export type PenroseRhombus = {
  readonly type: RhombusType;
  /** Vertices in cyclic order, starting at one of the two apexes. */
  readonly vertices: readonly [Vector2, Vector2, Vector2, Vector2];
};

/** The rhombus a Robinson triangle is half of. */
function rhombusTypeOf(triangleType: RobinsonTriangleType): RhombusType {
  return triangleType === RobinsonTriangleType.ACUTE ? RhombusType.THIN : RhombusType.THICK;
}

/**
 * The classic "sun" seed: ten acute triangles fanned around the origin, forming
 * a decagon of unit radius. Alternate triangles are mirrored so adjacent halves
 * glue into whole rhombi, giving a patch with exact 10-fold symmetry to start
 * from — the symmetry the diffraction pattern later makes quantitative.
 * @internal Exported for unit tests; not part of the application API.
 */
export function penroseSeed(radius = 1, type: RobinsonTriangleType = RobinsonTriangleType.ACUTE): RobinsonTriangle[] {
  const triangles: RobinsonTriangle[] = [];
  const origin = new Vector2(0, 0);

  for (let i = 0; i < 10; i++) {
    const angleB = ((2 * i - 1) * Math.PI) / 10;
    const angleC = ((2 * i + 1) * Math.PI) / 10;
    const first = Vector2.createPolar(radius, angleB);
    const second = Vector2.createPolar(radius, angleC);

    // Mirroring every other triangle keeps the winding consistent around the
    // wheel, so the substitution does not produce overlapping children.
    const [b, c] = i % 2 === 0 ? [second, first] : [first, second];
    triangles.push({ type, a: origin, b, c });
  }
  return triangles;
}

/**
 * One inflation step. Every triangle is replaced by smaller triangles of the
 * same two shapes, scaled down by φ; running this n times from the seed yields
 * a correct Penrose tiling with φ²ⁿ times as many tiles.
 *
 * The two rules, in terms of a triangle's apex `a` and base `b`→`c`:
 *
 *   ACUTE:  cut the leg a→b at p = a + (b − a)/φ, giving
 *           an acute (apex c, base p→b) and an obtuse (apex p, base c→a)
 *
 *   OBTUSE: cut the leg b→a at q = b + (a − b)/φ and the base b→c at
 *           r = b + (c − b)/φ, giving obtuse (apex r, base c→a),
 *           obtuse (apex q, base r→b) and acute (apex r, base q→a)
 * @internal Exported for unit tests; not part of the application API.
 */
export function inflate(triangles: readonly RobinsonTriangle[]): RobinsonTriangle[] {
  const result: RobinsonTriangle[] = [];

  for (const triangle of triangles) {
    const { type, a, b, c } = triangle;

    if (type === RobinsonTriangleType.ACUTE) {
      const p = a.plus(b.minus(a).timesScalar(1 / GOLDEN_RATIO));
      result.push({ type: RobinsonTriangleType.ACUTE, a: c, b: p, c: b });
      result.push({ type: RobinsonTriangleType.OBTUSE, a: p, b: c, c: a });
    } else {
      const q = b.plus(a.minus(b).timesScalar(1 / GOLDEN_RATIO));
      const r = b.plus(c.minus(b).timesScalar(1 / GOLDEN_RATIO));
      result.push({ type: RobinsonTriangleType.OBTUSE, a: r, b: c, c: a });
      result.push({ type: RobinsonTriangleType.OBTUSE, a: q, b: r, c: b });
      result.push({ type: RobinsonTriangleType.ACUTE, a: r, b: q, c: a });
    }
  }
  return result;
}

/** Runs `steps` inflation steps starting from a seed. */
export function generatePenroseTiling(
  steps: number,
  radius = 1,
  seedType: RobinsonTriangleType = RobinsonTriangleType.ACUTE,
): RobinsonTriangle[] {
  let triangles = penroseSeed(radius, seedType);
  for (let step = 0; step < steps; step++) {
    triangles = inflate(triangles);
  }
  return triangles;
}

/**
 * Glues Robinson triangles back into whole rhombi. Two triangles of the same
 * type sharing a base edge are the two halves of one rhombus; triangles left
 * unpaired sit on the patch boundary and are dropped, since half a rhombus is
 * not a tile.
 */
export function mergeIntoRhombi(triangles: readonly RobinsonTriangle[], tolerance = 1e-6): PenroseRhombus[] {
  const byEdge = new Map<string, RobinsonTriangle[]>();

  for (const triangle of triangles) {
    const key = `${triangle.type}|${edgeKey(triangle.b, triangle.c, tolerance)}`;
    const bucket = byEdge.get(key);
    if (bucket) {
      bucket.push(triangle);
    } else {
      byEdge.set(key, [triangle]);
    }
  }

  const rhombi: PenroseRhombus[] = [];
  for (const bucket of byEdge.values()) {
    // Pair them off; a well-formed interior always yields exactly two.
    for (let i = 0; i + 1 < bucket.length; i += 2) {
      const first = defined(bucket[i]);
      const second = defined(bucket[i + 1]);
      // Apex, base start, other apex, base end — a valid cyclic order. Force it
      // counter-clockwise so edge indices mean the same thing on every rhombus.
      rhombi.push({
        type: rhombusTypeOf(first.type),
        vertices: counterClockwise([first.a, first.b, second.a, first.c]),
      });
    }
  }
  return rhombi;
}

/** Reverses the vertex order when the quad winds clockwise. */
function counterClockwise(
  vertices: readonly [Vector2, Vector2, Vector2, Vector2],
): [Vector2, Vector2, Vector2, Vector2] {
  const [v0, v1, v2, v3] = vertices;
  const signedArea =
    (v1.x - v0.x) * (v1.y + v0.y) +
    (v2.x - v1.x) * (v2.y + v1.y) +
    (v3.x - v2.x) * (v3.y + v2.y) +
    (v0.x - v3.x) * (v0.y + v3.y);
  // The shoelace sum above is positive for clockwise winding in a y-up frame.
  return signedArea > 0 ? [v0, v3, v2, v1] : [v0, v1, v2, v3];
}

/** Order-independent key for an undirected edge, quantized to `tolerance`. */
function edgeKey(p: Vector2, q: Vector2, tolerance: number): string {
  const quantize = (value: number): number => roundSymmetric(value / tolerance);
  const a = `${quantize(p.x)},${quantize(p.y)}`;
  const b = `${quantize(q.x)},${quantize(q.y)}`;
  return a < b ? `${a}|${b}` : `${b}|${a}`;
}

/** How many rhombi of each type a tiling contains. */
export type TileCounts = {
  readonly thick: number;
  readonly thin: number;
  /**
   * thick / thin. Converges to φ = 1.618… as the tiling grows — a number the
   * screen shows creeping toward the golden ratio with each inflation.
   */
  readonly ratio: number;
};

/** Counts rhombi by type. Works on either triangles or merged rhombi. */
export function countTiles(tiles: readonly (RobinsonTriangle | PenroseRhombus)[]): TileCounts {
  let thick = 0;
  let thin = 0;

  for (const tile of tiles) {
    const type = tile.type;
    if (type === RhombusType.THICK || type === RobinsonTriangleType.OBTUSE) {
      thick++;
    } else {
      thin++;
    }
  }

  // Triangles come in pairs, so the counts halve — but the ratio is unchanged.
  return { thick, thin, ratio: thin > 0 ? thick / thin : Number.POSITIVE_INFINITY };
}

/**
 * The distinct vertex positions of a tiling — the "atom" positions fed to the
 * diffraction calculation. Deduplicated on a tolerance grid, since inflation
 * reaches the same vertex from several tiles.
 */
export function tilingVertices(tiles: readonly (RobinsonTriangle | PenroseRhombus)[], tolerance = 1e-6): Vector2[] {
  const seen = new Set<string>();
  const vertices: Vector2[] = [];

  const consider = (point: Vector2): void => {
    const key = `${roundSymmetric(point.x / tolerance)},${roundSymmetric(point.y / tolerance)}`;
    if (!seen.has(key)) {
      seen.add(key);
      vertices.push(point);
    }
  };

  for (const tile of tiles) {
    if ("vertices" in tile) {
      for (const vertex of tile.vertices) {
        consider(vertex);
      }
    } else {
      consider(tile.a);
      consider(tile.b);
      consider(tile.c);
    }
  }
  return vertices;
}

/**
 * The unit edge length of a tiling after `steps` inflations from a seed of the
 * given radius — each step divides every length by φ.
 * @internal Exported for unit tests; not part of the application API.
 */
export function edgeLengthAfter(steps: number, radius = 1): number {
  return radius / GOLDEN_RATIO ** steps;
}

// ── Matching rules for hand placement ────────────────────────────────────────
//
// Undecorated Penrose rhombi will happily tile the plane periodically, so
// "do the shapes fit?" is not the rule the screen wants to enforce. The rule
// that *does* forbid periodicity, and that a student can see, is the vertex
// atlas: only eight arrangements of corners around a vertex ever occur in a
// Penrose tiling, out of the many whose angles happen to sum to 360°.
//
// Rather than hard-coding those eight, they are read off a tiling the inflation
// already guarantees is correct — every interior vertex of a large inflated
// patch contributes its cyclic sequence of corner angles, and the set of
// sequences observed *is* the atlas.

// Corner angles in units of 36°, so every rhombus corner is an integer. The
// first entry is the angle at the two *apex* vertices (the even indices of
// `vertices`), the second the angle at the two base corners.
const THIN_CORNERS = [1, 4]; // apex 36°, base 144° — from acute Robinson halves
const THICK_CORNERS = [3, 2]; // apex 108°, base 72° — from obtuse Robinson halves

/** A full turn, in the same 36° units. */
const FULL_TURN_UNITS = 10;

/**
 * The corner angle (in 36° units) at vertex `index` of a rhombus.
 * @internal Exported for unit tests; not part of the application API.
 */
export function cornerAngleUnits(rhombus: PenroseRhombus, index: number): number {
  const corners = rhombus.type === RhombusType.THIN ? THIN_CORNERS : THICK_CORNERS;
  // Vertices alternate between the two apexes (even indices) and the two
  // base corners (odd), so the angle alternates with them.
  return (index % 2 === 0 ? corners[0] : corners[1]) ?? 0;
}

let atlasCache: ReadonlySet<string> | null = null;

/** Canonical key for a cyclic sequence: the lexicographically smallest rotation. */
function cyclicKey(sequence: readonly number[]): string {
  let best: string | null = null;
  for (let start = 0; start < sequence.length; start++) {
    const rotated = [...sequence.slice(start), ...sequence.slice(0, start)].join(",");
    if (best === null || rotated < best) {
      best = rotated;
    }
  }
  return best ?? "";
}

/**
 * The Penrose vertex atlas: the legal cyclic arrangements of corner angles
 * around a vertex, derived once from inflated tilings and cached.
 *
 * Both the "sun" seed (ten acute halves) and the "star" seed (ten obtuse
 * halves) are inflated and unioned, because a single seed's tiling need not
 * contain every legal configuration. The result is stable from four inflations
 * onward, so five is used for headroom.
 * @internal Exported for unit tests; not part of the application API.
 */
export function vertexAtlas(): ReadonlySet<string> {
  if (atlasCache !== null) {
    return atlasCache;
  }

  const atlas = new Set<string>();
  for (const seedType of [RobinsonTriangleType.ACUTE, RobinsonTriangleType.OBTUSE]) {
    for (const star of completeVertexStars(mergeIntoRhombi(generatePenroseTiling(5, 1, seedType)))) {
      atlas.add(star);
    }
  }

  atlasCache = atlas;
  return atlas;
}

/** The complete (360°) vertex stars of a set of rhombi, as canonical cyclic keys. */
function completeVertexStars(rhombi: readonly PenroseRhombus[]): Set<string> {
  const byVertex = new Map<string, Array<{ angle: number; direction: number }>>();

  for (const rhombus of rhombi) {
    for (let index = 0; index < 4; index++) {
      const vertex = defined(rhombus.vertices[index]);
      const next = defined(rhombus.vertices[(index + 1) % 4]);
      const key = `${roundSymmetric(vertex.x / 1e-6)},${roundSymmetric(vertex.y / 1e-6)}`;
      const entry = {
        angle: cornerAngleUnits(rhombus, index),
        // Order corners around the vertex by the bearing of one bounding edge.
        direction: Math.atan2(next.y - vertex.y, next.x - vertex.x),
      };
      const bucket = byVertex.get(key);
      if (bucket) {
        bucket.push(entry);
      } else {
        byVertex.set(key, [entry]);
      }
    }
  }

  const stars = new Set<string>();
  for (const corners of byVertex.values()) {
    const total = corners.reduce((sum, corner) => sum + corner.angle, 0);
    // Only complete vertices belong in the atlas; the rest are patch boundary.
    if (total !== FULL_TURN_UNITS) {
      continue;
    }
    corners.sort((a, b) => a.direction - b.direction);
    stars.add(cyclicKey(corners.map((corner) => corner.angle)));
  }
  return stars;
}

// ── Hand placement ───────────────────────────────────────────────────────────
//
// The functions above answer "is this vertex arrangement legal?". The ones below
// turn that into something a student can play: given a patch of tiles already on
// the table, where could the *next* tile go, and which of those places does the
// vertex atlas allow?
//
// The distinction is the whole point of the exercise. Undecorated rhombi fit
// together in far more ways than a Penrose tiling permits — a candidate that is
// geometrically flush and still illegal is not a bug, it is the lesson. So the
// candidates are enumerated on pure geometry and each is *labelled* by the
// matching rules rather than filtered out by them, leaving the screen free to
// draw the illegal ones and let a student discover why they are refused.
//
// Still no Scenery imports: all of this is unit-tested in tests/AperiodicTiling.test.ts.

/** One turn of the 36° units corner angles are measured in, in radians. */
const CORNER_UNIT_RADIANS = Math.PI / 5;

/**
 * The apex angle of a rhombus, in 36° units — 1 for thin (36°), 3 for thick (108°).
 * @internal Exported for unit tests; not part of the application API.
 */
export function apexAngleUnits(type: RhombusType): number {
  return (type === RhombusType.THIN ? THIN_CORNERS[0] : THICK_CORNERS[0]) ?? 0;
}

/**
 * A rhombus with vertex 0 at `apex` and the edge to vertex 1 pointing along
 * `angle`, wound counter-clockwise so even indices are the apexes — the order
 * {@link cornerAngleUnits} assumes.
 */
export function rhombusAt(type: RhombusType, apex: Vector2, angle: number, edgeLength = 1): PenroseRhombus {
  const alpha = apexAngleUnits(type) * CORNER_UNIT_RADIANS;
  const first = Vector2.createPolar(edgeLength, angle);
  const second = Vector2.createPolar(edgeLength, angle + alpha);
  // A rhombus is spanned by its two edge vectors: the far apex is their sum.
  return { type, vertices: [apex, apex.plus(first), apex.plus(first).plus(second), apex.plus(second)] };
}

/** The bearing of the edge leaving vertex `index` counter-clockwise. */
function cornerBearing(rhombus: PenroseRhombus, index: number): number {
  const from = defined(rhombus.vertices[index % 4]);
  const to = defined(rhombus.vertices[(index + 1) % 4]);
  return Math.atan2(to.y - from.y, to.x - from.x);
}

/** One edge of a patch, as it is wound in the tile that owns it. */
type PatchEdge = { readonly from: Vector2; readonly to: Vector2 };

/**
 * The edges only one tile touches — the patch boundary, and therefore every
 * place a next tile could attach. An interior edge is shared by exactly two
 * tiles and is already spoken for.
 * @internal Exported for unit tests; not part of the application API.
 */
export function openEdges(rhombi: readonly PenroseRhombus[], tolerance = 1e-6): PatchEdge[] {
  const counts = new Map<string, { edge: PatchEdge; count: number }>();

  for (const rhombus of rhombi) {
    for (let index = 0; index < 4; index++) {
      const from = defined(rhombus.vertices[index]);
      const to = defined(rhombus.vertices[(index + 1) % 4]);
      const key = edgeKey(from, to, tolerance);
      const seen = counts.get(key);
      if (seen) {
        seen.count++;
      } else {
        counts.set(key, { edge: { from, to }, count: 1 });
      }
    }
  }

  return [...counts.values()].filter((entry) => entry.count === 1).map((entry) => entry.edge);
}

/** A place a tile could go, and whether the matching rules allow it there. */
export type PlacementCandidate = {
  readonly rhombus: PenroseRhombus;
  /** Whether every vertex it touches stays completable — see {@link isPatchPlacementLegal}. */
  readonly legal: boolean;
};

/**
 * Every distinct rhombus that shares a boundary edge with the patch and does not
 * overlap it, each labelled legal or not.
 *
 * Both tile types are offered on both sides of every open edge; the ones that
 * would lie on top of an existing tile are dropped, and what remains is exactly
 * the set of physically possible next moves. An empty patch has no edges to
 * attach to, so the caller seeds it with {@link placementSeed}.
 */
export function candidatePlacements(
  rhombi: readonly PenroseRhombus[],
  edgeLength = 1,
  tolerance = 1e-6,
): PlacementCandidate[] {
  const byCentroid = new Map<string, PenroseRhombus>();

  for (const edge of openEdges(rhombi, tolerance)) {
    for (const type of [RhombusType.THIN, RhombusType.THICK]) {
      for (const [from, to] of [
        [edge.from, edge.to],
        [edge.to, edge.from],
      ] as const) {
        for (let index = 0; index < 4; index++) {
          const candidate = rhombusOnEdge(type, from, to, index, edgeLength);
          if (overlapsPatch(candidate, rhombi, edgeLength, tolerance)) {
            continue;
          }
          byCentroid.set(centroidKey(candidate, tolerance), candidate);
        }
      }
    }
  }

  return [...byCentroid.values()].map((rhombus) => ({
    rhombus,
    legal: isPatchPlacementLegal(rhombi, rhombus, tolerance),
  }));
}

/** The rhombus whose vertex `index` sits at `from` and whose next vertex sits at `to`. */
function rhombusOnEdge(
  type: RhombusType,
  from: Vector2,
  to: Vector2,
  index: number,
  edgeLength: number,
): PenroseRhombus {
  // Build the rhombus in a canonical pose, then rotate it so the requested edge
  // points the right way and slide that edge's start onto `from`. Every edge has
  // the same length, so this is a rigid motion and needs no scaling.
  const canonical = rhombusAt(type, Vector2.ZERO, 0, edgeLength);
  const rotation = Math.atan2(to.y - from.y, to.x - from.x) - cornerBearing(canonical, index);
  const pivot = defined(canonical.vertices[index]);

  const place = (vertex: Vector2): Vector2 => vertex.minus(pivot).rotated(rotation).plus(from);
  const [v0, v1, v2, v3] = canonical.vertices;
  return { type, vertices: [place(v0), place(v1), place(v2), place(v3)] };
}

/** A stable key for a tile's position, used to drop duplicate candidates. */
function centroidKey(rhombus: PenroseRhombus, tolerance: number): string {
  const centroid = rhombus.vertices
    .reduce((sum, vertex) => sum.plus(vertex), new Vector2(0, 0))
    .timesScalar(1 / rhombus.vertices.length);
  return `${roundSymmetric(centroid.x / tolerance)},${roundSymmetric(centroid.y / tolerance)}`;
}

/** Whether a candidate would lie on top of any tile already placed. */
function overlapsPatch(
  candidate: PenroseRhombus,
  rhombi: readonly PenroseRhombus[],
  edgeLength: number,
  tolerance: number,
): boolean {
  // Sharing a whole edge is the normal case and must not read as an overlap, so
  // the separating-axis test is given slack far larger than the vertex tolerance
  // but far smaller than any real sliver of shared area.
  const slack = Math.max(tolerance, 1e-3 * edgeLength);
  return rhombi.some((placed) => convexPolygonsOverlap(candidate.vertices, placed.vertices, slack));
}

/** Separating-axis test for two convex polygons, treating a `slack` sliver as no overlap. */
function convexPolygonsOverlap(a: readonly Vector2[], b: readonly Vector2[], slack: number): boolean {
  for (const polygon of [a, b]) {
    for (let index = 0; index < polygon.length; index++) {
      const from = defined(polygon[index]);
      const to = defined(polygon[(index + 1) % polygon.length]);
      const axis = new Vector2(-(to.y - from.y), to.x - from.x);
      if (axis.magnitude < 1e-12) {
        continue;
      }
      const unit = axis.normalized();
      const [aMin, aMax] = extentAlong(a, unit);
      const [bMin, bMax] = extentAlong(b, unit);
      if (aMax - bMin <= slack || bMax - aMin <= slack) {
        return false; // this axis separates them
      }
    }
  }
  return true;
}

/** The interval a polygon covers when projected onto a unit axis. */
function extentAlong(polygon: readonly Vector2[], axis: Vector2): [number, number] {
  const values = polygon.map((vertex) => vertex.dot(axis));
  return [Math.min(...values), Math.max(...values)];
}

/** One rhombus corner as it meets a vertex. */
type VertexCorner = {
  /** The corner angle, in 36° units. */
  readonly angle: number;
  /** Bearing of the edge that bounds the corner counter-clockwise-first. */
  readonly direction: number;
};

/**
 * Every corner of `rhombi` that meets `vertex`, unsorted.
 * @internal Exported for unit tests; not part of the application API.
 */
export function cornersAtVertex(rhombi: readonly PenroseRhombus[], vertex: Vector2, tolerance = 1e-6): VertexCorner[] {
  const corners: VertexCorner[] = [];

  for (const rhombus of rhombi) {
    for (let index = 0; index < 4; index++) {
      if (defined(rhombus.vertices[index]).distance(vertex) < tolerance) {
        corners.push({ angle: cornerAngleUnits(rhombus, index), direction: cornerBearing(rhombus, index) });
      }
    }
  }
  return corners;
}

/**
 * Whether the corners already meeting at a vertex can still be completed into a
 * star of the {@link vertexAtlas}.
 *
 * All the corners are matched against *one* star, gaps included: each atlas star
 * is laid around the vertex at each of its ten orientations, and one of them
 * must contain every occupied wedge exactly. Checking separate groups of tiles
 * one by one would not do, since each group can belong to a legal star while no
 * single star holds both with the right gap between them.
 *
 * Every edge of a hand-laid patch runs in a multiple of 36° from every other, so
 * the wedges line up with the ten orientations.
 * @internal Exported for unit tests; not part of the application API.
 */
export function isVertexCompletable(corners: readonly VertexCorner[]): boolean {
  const reference = corners[0];
  if (reference === undefined) {
    return true;
  }
  const occupied = corners.map((corner) => ({
    angle: corner.angle,
    start: wrapUnits(roundSymmetric((corner.direction - reference.direction) / CORNER_UNIT_RADIANS)),
  }));

  for (const key of vertexAtlas()) {
    const star = key.split(",").map(Number);
    for (let orientation = 0; orientation < FULL_TURN_UNITS; orientation++) {
      const angleAtStart = new Map<number, number>();
      let start = orientation;
      for (const angle of star) {
        angleAtStart.set(wrapUnits(start), angle);
        start += angle;
      }
      if (occupied.every((corner) => angleAtStart.get(corner.start) === corner.angle)) {
        return true;
      }
    }
  }
  return false;
}

/** Wraps a count of 36° units into [0, 10). */
function wrapUnits(units: number): number {
  return ((units % FULL_TURN_UNITS) + FULL_TURN_UNITS) % FULL_TURN_UNITS;
}

/**
 * Whether adding `candidate` to `rhombi` leaves each of the four vertices it
 * touches completable — the check the hand-placement mode runs before it will
 * accept a drop. It looks at one vertex at a time, so it is a necessary
 * condition: a patch can pass it everywhere and still not extend to a full
 * Penrose tiling.
 * @internal Exported for unit tests; not part of the application API.
 */
export function isPatchPlacementLegal(
  rhombi: readonly PenroseRhombus[],
  candidate: PenroseRhombus,
  tolerance = 1e-6,
): boolean {
  const patch = [...rhombi, candidate];
  return candidate.vertices.every((vertex) => isVertexCompletable(cornersAtVertex(patch, vertex, tolerance)));
}

/** How many directions the edges of a Penrose tiling run in. */
export const EDGE_DIRECTION_COUNT = 5;

/**
 * Which of the five edge directions of an inflated tiling an edge runs in, from
 * 0 to 4. An edge and its reverse share a direction.
 *
 * The directions are 18°, 54°, 90°, 126° and 162°: 36° apart, but offset by half
 * a step from the x axis. Each 36° sector therefore holds one direction at its
 * centre, well clear of floating-point noise at the sector boundaries.
 */
export function edgeDirectionIndex(from: Vector2, to: Vector2): number {
  const units = Math.atan2(to.y - from.y, to.x - from.x) / CORNER_UNIT_RADIANS;
  return wrapUnits(Math.floor(units)) % EDGE_DIRECTION_COUNT;
}

/**
 * The single tile a hand-placement session starts from, centred on the origin so
 * the first ring of candidates fans out around the middle of the board rather
 * than off one side of it.
 */
export function placementSeed(type: RhombusType = RhombusType.THICK, edgeLength = 1): PenroseRhombus {
  const raw = rhombusAt(type, Vector2.ZERO, 0, edgeLength);
  const centroid = raw.vertices.reduce((sum, vertex) => sum.plus(vertex), new Vector2(0, 0)).timesScalar(1 / 4);
  const [v0, v1, v2, v3] = raw.vertices;
  return {
    type,
    vertices: [v0.minus(centroid), v1.minus(centroid), v2.minus(centroid), v3.minus(centroid)],
  };
}
