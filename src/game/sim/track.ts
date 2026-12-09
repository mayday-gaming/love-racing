// Track geometry: a closed Catmull-Rom spline sampled into evenly spaced
// points. Everything here is plain math (no Three.js) so it can run in tests.

export interface Vec2 {
  x: number;
  z: number;
}

export interface Sample extends Vec2 {
  /** unit tangent (driving direction) */
  tx: number;
  tz: number;
  /** distance from the start line along the centre line */
  s: number;
}

export interface Projection {
  index: number;
  /** distance along the track, 0..length */
  s: number;
  /** signed distance from the centre line; positive = right of travel */
  lateral: number;
}

export type Theme = "scanno" | "lochness" | "tobermory" | "skye" | "lesina" | "rovaniemi" | "arena";
export type CrosserKind = "swan" | "bike" | "nessie" | "sheep" | "cow" | "egret" | "reindeer";

/** Something that crosses the road now and then (a hazard). */
export interface CrosserDef {
  kind: CrosserKind;
  /** where, as a fraction of the lap */
  at: number;
  /** offsets along the track of each one (metres), e.g. [0, 9] for two */
  offsets: number[];
  /** seconds for a full there-and-back */
  period: number;
  /** share of each crossing spent waiting at the roadside (0..1) */
  wait: number;
  /** how far beyond the road edge they go (metres past the hedge) */
  beyond: number;
  /** collision radius and spin-out time */
  radius: number;
  spin: number;
}

export interface TrackDef {
  id: string;
  name: string;
  /** one line for the track picker */
  blurb: string;
  theme: Theme;
  points: [number, number][];
  /** road width in metres */
  width: number;
  /** a lake in the infield: centre, size and rotation (radians) — Scanno's heart */
  lake?: { x: number; z: number; size: number; rot: number };
  /** item box rows, as fractions of the lap */
  boxes: number[];
  /** turbo pads: [fraction, lateral] */
  pads: [number, number][];
  /** mud: [fraction, lateral] */
  puddles: [number, number][];
  /** jump ramps across the whole road, as fractions of the lap (the lip) */
  ramps: number[];
  crossers: CrosserDef[];
}

function catmull(p0: number, p1: number, p2: number, p3: number, t: number): number {
  const t2 = t * t;
  const t3 = t2 * t;
  return 0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t2 + (-p0 + 3 * p1 - 3 * p2 + p3) * t3);
}

export class Track {
  readonly samples: Sample[];
  readonly length: number;
  readonly halfWidth: number;
  /** how far off the road you can go before hitting the hedge */
  readonly limit: number;
  readonly step: number;

  constructor(readonly def: TrackDef, spacing = 1) {
    this.halfWidth = def.width / 2;
    this.limit = this.halfWidth + 9;

    // 1. Dense polyline along the spline.
    const pts = def.points;
    const n = pts.length;
    const dense: Vec2[] = [];
    const sub = 40;
    for (let i = 0; i < n; i++) {
      const p0 = pts[(i - 1 + n) % n];
      const p1 = pts[i];
      const p2 = pts[(i + 1) % n];
      const p3 = pts[(i + 2) % n];
      for (let k = 0; k < sub; k++) {
        const t = k / sub;
        dense.push({ x: catmull(p0[0], p1[0], p2[0], p3[0], t), z: catmull(p0[1], p1[1], p2[1], p3[1], t) });
      }
    }

    // 2. Arc-length table, then resample at even spacing.
    const cum = [0];
    for (let i = 1; i <= dense.length; i++) {
      const a = dense[i - 1];
      const b = dense[i % dense.length];
      cum.push(cum[i - 1] + Math.hypot(b.x - a.x, b.z - a.z));
    }
    const total = cum[cum.length - 1];
    const count = Math.round(total / spacing);
    this.step = total / count;
    this.length = total;

    const samples: Sample[] = [];
    let j = 0;
    for (let i = 0; i < count; i++) {
      const s = i * this.step;
      while (cum[j + 1] < s) j++;
      const a = dense[j];
      const b = dense[(j + 1) % dense.length];
      const f = (s - cum[j]) / (cum[j + 1] - cum[j] || 1);
      samples.push({ x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, tx: 0, tz: 0, s });
    }
    for (let i = 0; i < count; i++) {
      const prev = samples[(i - 1 + count) % count];
      const next = samples[(i + 1) % count];
      const dx = next.x - prev.x;
      const dz = next.z - prev.z;
      const len = Math.hypot(dx, dz) || 1;
      samples[i].tx = dx / len;
      samples[i].tz = dz / len;
    }
    this.samples = samples;
  }

  wrapIndex(i: number): number {
    const n = this.samples.length;
    return ((i % n) + n) % n;
  }

  wrapS(s: number): number {
    return ((s % this.length) + this.length) % this.length;
  }

  at(s: number): Sample {
    return this.samples[this.wrapIndex(Math.round(this.wrapS(s) / this.step))];
  }

  /** Point at distance s, shifted sideways by `lateral` metres (right positive). */
  pointAt(s: number, lateral = 0): Vec2 {
    const p = this.at(s);
    // right-hand normal of (tx, tz) on the XZ plane, seen from above with y up
    return { x: p.x - p.tz * lateral, z: p.z + p.tx * lateral };
  }

  /**
   * Closest centre-line sample to (x, z). With a hint (the previous index)
   * only a window around it is searched, which is fast and avoids snapping
   * to a different part of the track where it passes close by.
   */
  project(x: number, z: number, hint?: number): Projection {
    const n = this.samples.length;
    let best = -1;
    let bestD = Infinity;
    if (hint === undefined) {
      for (let i = 0; i < n; i++) {
        const p = this.samples[i];
        const d = (p.x - x) ** 2 + (p.z - z) ** 2;
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      }
    } else {
      const w = Math.ceil(40 / this.step);
      for (let k = -w; k <= w; k++) {
        const i = this.wrapIndex(hint + k);
        const p = this.samples[i];
        const d = (p.x - x) ** 2 + (p.z - z) ** 2;
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      }
    }
    const p = this.samples[best];
    const dx = x - p.x;
    const dz = z - p.z;
    // signed distance along the right-hand normal (-tz, tx)
    const lateral = -dx * p.tz + dz * p.tx;
    const along = dx * p.tx + dz * p.tz;
    return { index: best, s: this.wrapS(p.s + along), lateral };
  }

  /** Signed curvature-ish measure: heading change over the next `ahead` metres (radians). */
  turnAhead(s: number, ahead: number): number {
    const a = this.at(s);
    const b = this.at(s + ahead);
    const ha = Math.atan2(a.tz, a.tx);
    const hb = Math.atan2(b.tz, b.tx);
    let d = hb - ha;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    return d;
  }
}

/**
 * The first track, inspired by Lago di Scanno (Abruzzo): a loop around the
 * heart-shaped lake, with a hairpin, an esse and a long straight.
 */
export const HEART_LAKE: TrackDef = {
  id: "scanno",
  name: "Lago di Scanno",
  blurb: "Il lago a cuore d'Abruzzo, con la ciclabile e i cigni",
  theme: "scanno",
  width: 15,
  lake: { x: 4, z: 88, size: 125, rot: -0.4 },
  boxes: [0.17, 0.5, 0.78],
  pads: [
    [0.06, 0],
    [0.35, -3],
    [0.64, 3],
    [0.9, 0],
  ],
  ramps: [0.1, 0.31],
  puddles: [
    [0.27, 3.5],
    [0.45, -3.8],
    [0.71, -2.5],
  ],
  crossers: [
    { kind: "swan", at: 0.3881, offsets: [0, 9], period: 9.1, wait: 0.15, beyond: 3, radius: 1.9, spin: 0.8 },
    { kind: "bike", at: 0.57, offsets: [-1.2, 1.2], period: 13.3, wait: 0.45, beyond: 4, radius: 1.8, spin: 0.8 },
  ],
  points: [
    [0, 0],
    [70, 0],
    [125, 8],
    [150, 45],
    [135, 85],
    [95, 92],
    [72, 120],
    [85, 160],
    [55, 192],
    [5, 185],
    [-25, 150],
    [-70, 140],
    [-105, 105],
    [-95, 55],
    [-55, 20],
  ],
};
