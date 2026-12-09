// Shared scenery geometry (pure math, used by the simulation, tests and renderer).

import type { TrackDef } from "./track";

/**
 * Heart outline in the XZ plane, centred on the origin, point towards +z.
 * Same curve as the THREE.Shape used for the lake mesh.
 */
export function heartOutline(size: number, n = 160): [number, number][] {
  const s = size / 2;
  const out: [number, number][] = [];
  const bez = (p0: number[], p1: number[], p2: number[], p3: number[], u: number) =>
    [0, 1].map((k) => (1 - u) ** 3 * p0[k] + 3 * (1 - u) ** 2 * u * p1[k] + 3 * (1 - u) * u * u * p2[k] + u ** 3 * p3[k]);
  const segs = [
    [[0, -s], [-s * 0.2, -s * 0.55], [-s, -s * 0.2], [-s, s * 0.35]],
    [[-s, s * 0.35], [-s, s * 0.85], [-s * 0.35, s * 1.05], [0, s * 0.55]],
    [[0, s * 0.55], [s * 0.35, s * 1.05], [s, s * 0.85], [s, s * 0.35]],
    [[s, s * 0.35], [s, -s * 0.2], [s * 0.2, -s * 0.55], [0, -s]],
  ];
  const per = Math.floor(n / 4);
  for (const g of segs) {
    for (let i = 0; i < per; i++) {
      const p = bez(g[0], g[1], g[2], g[3], i / per);
      out.push([p[0], -p[1]]); // shape y → world -z
    }
  }
  return out;
}

/** The lake outline in world coordinates. */
export function lakeOutline(def: TrackDef, n = 160): [number, number][] {
  const { x, z, size, rot } = def.lake!;
  const c = Math.cos(rot);
  const s = Math.sin(rot);
  return heartOutline(size, n).map(([hx, hz]) => [x + hx * c - hz * s, z + hx * s + hz * c]);
}

/** Unit vector from the lake centre towards the heart's point. */
export function lakeTipDir(def: TrackDef): [number, number] {
  return [-Math.sin(def.lake!.rot), Math.cos(def.lake!.rot)];
}

export function insidePolygon(x: number, z: number, poly: [number, number][]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i];
    const [xj, zj] = poly[j];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
