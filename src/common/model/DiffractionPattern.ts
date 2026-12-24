/**
 * DiffractionPattern.ts
 *
 * The physics payoff of the Aperiodic Order screen: the 2D diffraction pattern
 * of an arbitrary point set,
 *
 *     I(k) = | Σⱼ exp( i k·rⱼ ) |²
 *
 * evaluated directly on a k-space grid.
 *
 * ── Why a direct sum and not an FFT ───────────────────────────────────────────
 * An FFT assumes the input is sampled on a regular grid. A Penrose vertex set
 * is by construction *not* on a regular grid, so the direct sum is the correct
 * tool here rather than a slow fallback. For the few hundred to few thousand
 * points a handful of inflation steps produces, and a 128×128 k-grid, the cost
 * is a few tens of millions of trig evaluations — fine on the main thread, but
 * see {@link MAX_RECOMMENDED_POINTS} for the cap the UI enforces.
 *
 * ── What it shows ─────────────────────────────────────────────────────────────
 * A periodic lattice gives sharp peaks on a periodic reciprocal lattice. A
 * Penrose tiling gives peaks that are *also* sharp — the signature of long-range
 * order — but arranged with 10-fold symmetry, which the crystallographic
 * restriction theorem forbids for any periodic 2D lattice. That combination is
 * exactly what Shechtman measured in 1982 and what the 2011 Nobel Prize in
 * Chemistry was awarded for.
 *
 * No Scenery imports — unit-testable without a DOM.
 */

import { Vector2 } from "scenerystack/dot";
import { defined } from "../utils/defined.js";

/**
 * Point count past which the direct sum starts costing visible frames. The
 * Aperiodic Order screen disables further inflation at this threshold rather
 * than letting the frame rate quietly fall off a cliff.
 */
export const MAX_RECOMMENDED_POINTS = 2000;

/** A computed diffraction pattern on a square k-space grid. */
export type DiffractionResult = {
  /**
   * Intensities in row-major order, `resolution × resolution` entries.
   * Normalized so the largest value is 1 (the k = 0 forward peak, unless it is
   * excluded by the k range).
   */
  readonly intensities: Float32Array;
  /** Grid size along each axis. */
  readonly resolution: number;
  /** Half-width of the sampled k range; the grid spans [−kRange, +kRange]². */
  readonly kRange: number;
  /** The un-normalized peak intensity, i.e. the value that maps to 1. */
  readonly peakIntensity: number;
  /** Radius of the disc around k = 0 left out of normalization and peak search. */
  readonly beamStopRadius: number;
};

/**
 * Smallest radius, as a fraction of `kRange`, of the disc around k = 0 excluded
 * from peak-finding and from the normalization. See {@link beamStopRadiusFor}
 * for the wider disc a small patch needs.
 *
 * Every scatterer is in phase at k = 0, so the forward peak is N² — orders of
 * magnitude above the Bragg peaks of a finite patch. Normalizing against it
 * would push every informative peak to a few thousandths and make the pattern
 * look empty, so it is excluded and the brightest *diffracted* peak sets the
 * scale instead. (This is also what a real diffraction experiment does, with a
 * beam stop.)
 */
const FORWARD_PEAK_EXCLUSION = 0.04;

/** Largest beam-stop radius, as a fraction of `kRange`, so a tiny patch still shows a pattern. */
const MAX_FORWARD_PEAK_EXCLUSION = 0.5;

/** First zero of the Bessel function J₁: a uniform disc of radius R first goes dark at k = 3.83/R. */
const FIRST_AIRY_ZERO = 3.8317;

/**
 * The beam-stop radius for a point set. The forward peak has a finite width that
 * grows as the patch shrinks, so a fixed fraction of the window leaves the
 * shoulder of the central lobe exposed for a small patch, where it outshines
 * every Bragg peak and its ripples pass for peaks.
 */
function beamStopRadiusFor(points: readonly Vector2[], kRange: number): number {
  const centroid = centroidOf(points);
  const radius = points.reduce((largest, point) => Math.max(largest, point.distance(centroid)), 0);
  const lobe = radius > 0 ? FIRST_AIRY_ZERO / radius : Number.POSITIVE_INFINITY;
  return Math.max(FORWARD_PEAK_EXCLUSION * kRange, Math.min(lobe, MAX_FORWARD_PEAK_EXCLUSION * kRange));
}

/** The centroid of a non-empty point set. */
function centroidOf(points: readonly Vector2[]): Vector2 {
  return points.reduce((sum, point) => sum.plus(point), new Vector2(0, 0)).timesScalar(1 / points.length);
}

/** Un-normalized intensity |Σ exp(i k·r)|² at one k. */
function rawIntensity(xs: Float64Array, ys: Float64Array, kx: number, ky: number): number {
  let real = 0;
  let imaginary = 0;
  for (let i = 0; i < xs.length; i++) {
    const phase = kx * defined(xs[i]) + ky * defined(ys[i]);
    real += Math.cos(phase);
    imaginary += Math.sin(phase);
  }
  return real * real + imaginary * imaginary;
}

/**
 * Computes the diffraction intensity of a point set on a square k-grid.
 *
 * @param points - scatterer positions in real space
 * @param kRange - the grid spans [−kRange, kRange] in both kₓ and k_y
 * @param resolution - samples per axis (128 is the screen's default)
 * @returns normalized intensities plus the grid metadata needed to render them
 */
export function computeDiffraction(points: readonly Vector2[], kRange: number, resolution: number): DiffractionResult {
  const intensities = new Float32Array(resolution * resolution);

  if (points.length === 0 || resolution <= 0) {
    return { intensities, resolution, kRange, peakIntensity: 0, beamStopRadius: FORWARD_PEAK_EXCLUSION * kRange };
  }

  // Flatten the coordinates once; the inner loop runs resolution² × points
  // times, so avoiding property lookups on Vector2 there is worth the copy.
  const xs = Float64Array.from(points, (point) => point.x);
  const ys = Float64Array.from(points, (point) => point.y);

  const step = resolution > 1 ? (2 * kRange) / (resolution - 1) : 0;
  const beamStopRadius = beamStopRadiusFor(points, kRange);
  let peak = 0;

  // I(k) = I(−k) for any set of real scatterers, and the grid is symmetric about
  // k = 0, so the second half of the cells mirrors the first.
  const cellCount = resolution * resolution;
  for (let index = 0; index < Math.ceil(cellCount / 2); index++) {
    const kx = -kRange + (index % resolution) * step;
    const ky = -kRange + Math.floor(index / resolution) * step;
    const intensity = rawIntensity(xs, ys, kx, ky);
    intensities[index] = intensity;
    intensities[cellCount - 1 - index] = intensity;
    // The forward peak sets no scale — see FORWARD_PEAK_EXCLUSION.
    if (intensity > peak && Math.hypot(kx, ky) > beamStopRadius) {
      peak = intensity;
    }
  }

  if (peak > 0) {
    for (let i = 0; i < intensities.length; i++) {
      intensities[i] = Math.min(1, defined(intensities[i]) / peak);
    }
  }

  return { intensities, resolution, kRange, peakIntensity: peak, beamStopRadius };
}

/**
 * Reads one grid cell's normalized intensity. Returns 0 outside the grid.
 * @internal Exported for unit tests; not part of the application API.
 */
export function intensityAt(result: DiffractionResult, column: number, row: number): number {
  if (column < 0 || row < 0 || column >= result.resolution || row >= result.resolution) {
    return 0;
  }
  return result.intensities[row * result.resolution + column] ?? 0;
}

/**
 * The k-space coordinate of a grid cell's centre.
 * @internal Exported for unit tests; not part of the application API.
 */
export function kVectorAt(result: DiffractionResult, column: number, row: number): Vector2 {
  const step = result.resolution > 1 ? (2 * result.kRange) / (result.resolution - 1) : 0;
  return new Vector2(-result.kRange + column * step, -result.kRange + row * step);
}

/** A located Bragg peak: where it is in k-space and how strong it is. */
export type DiffractionPeak = {
  readonly k: Vector2;
  /** Normalized intensity on [0, 1]. */
  readonly intensity: number;
};

/**
 * Finds the significant Bragg peaks: grid cells that are strict local maxima in
 * their 3×3 neighbourhood and brighter than `threshold`. Returned brightest
 * first, which is the order the symmetry measurement wants.
 */
export function findPeaks(result: DiffractionResult, threshold = 0.02, maximumCount = 200): DiffractionPeak[] {
  const peaks: DiffractionPeak[] = [];

  for (let row = 1; row < result.resolution - 1; row++) {
    for (let column = 1; column < result.resolution - 1; column++) {
      const intensity = intensityAt(result, column, row);
      const k = kVectorAt(result, column, row);
      // Skip dim cells and anything behind the beam stop before the 3×3 scan.
      if (
        intensity >= threshold &&
        k.magnitude > result.beamStopRadius &&
        isLocalMaximum(result, column, row, intensity)
      ) {
        peaks.push({ k, intensity });
      }
    }
  }

  return peaks.sort((a, b) => b.intensity - a.intensity).slice(0, maximumCount);
}

/** Whether the cell is at least as bright as all eight of its neighbours. */
function isLocalMaximum(result: DiffractionResult, column: number, row: number, intensity: number): boolean {
  for (let dr = -1; dr <= 1; dr++) {
    for (let dc = -1; dc <= 1; dc++) {
      if ((dr !== 0 || dc !== 0) && intensityAt(result, column + dc, row + dr) > intensity) {
        return false;
      }
    }
  }
  return true;
}

/** Peaks dimmer than this fraction of the brightest one do not vote on the symmetry. */
const SYMMETRY_PEAK_FRACTION = 0.5;

/** Most peaks that vote on the symmetry. */
const MAX_SYMMETRY_PEAKS = 12;

/**
 * How much of a peak's intensity must survive a rotation. A finite hat patch is
 * only roughly six-fold and keeps about 0.7 at its smallest, while a wrong
 * rotation of any patch lands on background for at least one peak.
 */
const SYMMETRY_INTENSITY_RATIO = 0.6;

/** Highest rotational order tested. */
const MAX_SYMMETRY_ORDER = 12;

/**
 * Measures the rotational symmetry order of a diffraction pattern: the largest
 * n for which rotating the bright peaks by every multiple of 2π/n lands on
 * comparable intensity. A square lattice gives 4, a hexagonal one and the hat
 * tiling 6, and a Penrose tiling 10 — an order the crystallographic restriction
 * theorem rules out for any periodic lattice, which is the whole point of the
 * screen.
 *
 * The intensity at each rotated k is evaluated from the scatterers themselves
 * rather than looked up among the grid peaks, so neither the edge of the sampled
 * window nor the grid spacing decides whether a peak has a partner. Testing
 * every multiple matters for small patches, whose peaks are broad enough for a
 * single 2π/11 turn to pass as a 2π/10 one.
 *
 * Every pattern obeys I(k) = I(−k), so two-fold symmetry is automatic and says
 * nothing about the structure.
 *
 * @param points - the scatterers that produced the pattern
 * @param result - their computed pattern
 * @param peaks - its peaks, brightest first, as {@link findPeaks} returns them
 * @returns the order, or null when nothing beyond the automatic two-fold
 *   symmetry shows up, as for a patch of a few hand-laid tiles
 */
export function measureSymmetryOrder(
  points: readonly Vector2[],
  result: DiffractionResult,
  peaks: readonly DiffractionPeak[],
): number | null {
  const xs = Float64Array.from(points, (point) => point.x);
  const ys = Float64Array.from(points, (point) => point.y);
  const step = result.resolution > 1 ? (2 * result.kRange) / (result.resolution - 1) : 0;

  const brightest = peaks[0]?.intensity ?? 0;
  const voters = peaks
    // A peak and its mirror image at −k carry the same information.
    .filter((peak) => peak.k.y > 0 || (peak.k.y === 0 && peak.k.x > 0))
    .filter((peak) => peak.k.magnitude <= result.kRange && peak.intensity >= SYMMETRY_PEAK_FRACTION * brightest)
    .slice(0, MAX_SYMMETRY_PEAKS)
    .map((peak) => climbToPeak(xs, ys, peak.k, step));
  if (voters.length === 0) {
    return null;
  }

  const survives = (angle: number): boolean =>
    voters.every(({ k, intensity }) => {
      const rotated = k.rotated(angle);
      return rawIntensity(xs, ys, rotated.x, rotated.y) >= SYMMETRY_INTENSITY_RATIO * intensity;
    });

  for (let order = MAX_SYMMETRY_ORDER; order > 2; order--) {
    const multiples = Array.from({ length: order - 1 }, (_unused, index) => index + 1);
    if (multiples.every((multiple) => survives((2 * Math.PI * multiple) / order))) {
      return order;
    }
  }
  return null;
}

/** Walks from a grid cell to the top of the peak it sits on, which usually lies between cells. */
function climbToPeak(xs: Float64Array, ys: Float64Array, start: Vector2, gridStep: number): DiffractionPeak {
  let k = start;
  let intensity = rawIntensity(xs, ys, k.x, k.y);

  let step = gridStep / 2;
  while (step > gridStep / 32) {
    let climbed = false;
    for (const offset of [new Vector2(step, 0), new Vector2(-step, 0), new Vector2(0, step), new Vector2(0, -step)]) {
      const candidate = k.plus(offset);
      const candidateIntensity = rawIntensity(xs, ys, candidate.x, candidate.y);
      if (candidateIntensity > intensity) {
        k = candidate;
        intensity = candidateIntensity;
        climbed = true;
      }
    }
    if (!climbed) {
      step /= 2;
    }
  }
  return { k, intensity };
}

/**
 * Keeps only the points within `radius` of the centroid. A finite patch's
 * *shape* shows up in its diffraction pattern, so trimming a tiling to a disc
 * before transforming keeps the pattern isotropic and stops the patch outline
 * from masquerading as a property of the tiling.
 */
export function circularSubset(points: readonly Vector2[], radius: number): Vector2[] {
  if (points.length === 0) {
    return [];
  }
  const centroid = centroidOf(points);
  return points.filter((point) => point.distance(centroid) <= radius);
}

/**
 * Convenience: the k range that resolves a point set's finest real-space
 * spacing. Sampling out to a few reciprocal-lattice periods keeps the first few
 * orders of Bragg peaks in frame, which is what makes the symmetry visible.
 *
 * @param nearestNeighborDistance - the shortest distance between points
 * @param periods - how many reciprocal periods to span
 */
export function suggestedKRange(nearestNeighborDistance: number, periods = 3): number {
  return nearestNeighborDistance > 0 ? (periods * 2 * Math.PI) / nearestNeighborDistance : 1;
}
