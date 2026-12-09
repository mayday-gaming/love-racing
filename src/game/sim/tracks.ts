// All the tracks. Coordinates are metres on the XZ plane.

import { HEART_LAKE, type TrackDef } from "./track";

/** Loch Ness and Inverness: the shore road, Urquhart Castle, the hills, the city and its bridges. */
export const LOCH_NESS: TrackDef = {
  id: "lochness",
  name: "Loch Ness",
  blurb: "La strada sul lago, il castello di Urquhart e i ponti di Inverness. Occhio a Nessie!",
  theme: "lochness",
  width: 15,
  points: [
    [-120, 0],
    [-40, -6],
    [40, -4],
    [105, -12],
    [150, -34],
    [192, -14],
    [205, 32],
    [182, 78],
    [130, 96],
    [72, 84],
    [22, 104],
    [-30, 126],
    [-84, 124],
    [-112, 98],
    [-152, 96],
    [-180, 62],
    [-170, 22],
  ],
  boxes: [0.12, 0.42, 0.74],
  pads: [
    [0.05, 0],
    [0.3, 3],
    [0.58, -3],
    [0.88, 0],
  ],
  ramps: [0.26, 0.63],
  puddles: [
    [0.22, -3.5],
    [0.52, 3.6],
    [0.8, -2.8],
  ],
  crossers: [
    // Nessie climbs out of the loch and slithers over the shore road
    { kind: "nessie", at: 0.155, offsets: [0], period: 17, wait: 0.55, beyond: 6, radius: 2.8, spin: 1.1 },
  ],
};

/** Isle of Skye and Tobermory: the colourful harbour, then moors, cliffs, sheep and Highland cows. */
export const SKYE: TrackDef = {
  id: "skye",
  name: "Skye e Tobermory",
  blurb: "Il porto colorato di Tobermory, poi le brughiere di Skye tra pecore e mucche Highland",
  theme: "skye",
  width: 13,
  points: [
    [-150, 0],
    [-60, 0],
    [30, 0],
    [92, 6],
    [140, 32],
    [164, 82],
    [154, 140],
    [110, 176],
    [50, 168],
    [0, 192],
    [-62, 212],
    [-122, 196],
    [-162, 150],
    [-150, 100],
    [-182, 60],
    [-186, 20],
  ],
  boxes: [0.15, 0.47, 0.76],
  pads: [
    [0.04, 0],
    [0.33, 2.5],
    [0.6, -2.5],
    [0.9, 0],
  ],
  ramps: [0.1, 0.51],
  puddles: [
    [0.24, 2.8],
    [0.55, -3],
    [0.83, 2.5],
  ],
  crossers: [
    { kind: "sheep", at: 0.4, offsets: [-3, 0, 3.2], period: 11, wait: 0.4, beyond: 3, radius: 1.5, spin: 0.7 },
    { kind: "cow", at: 0.69, offsets: [0], period: 19, wait: 0.5, beyond: 4, radius: 2.4, spin: 1.0 },
    { kind: "sheep", at: 0.86, offsets: [-2, 2], period: 13, wait: 0.45, beyond: 3, radius: 1.5, spin: 0.7 },
  ],
};

/** Balloon battle: a ring of tarmac around a heart fountain at the Highland Games. */
function ringPoints(rx: number, rz: number, n: number): [number, number][] {
  // a rounded square (superellipse) traced clockwise, starting on the +x side
  const out: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const c = Math.cos(a);
    const s = Math.sin(a);
    const k = 0.6; // < 1: squarer
    out.push([Math.sign(c) * Math.abs(c) ** k * rx, Math.sign(s) * Math.abs(s) ** k * rz]);
  }
  return out;
}

export const ARENA: TrackDef = {
  id: "arena",
  name: "Highland Games",
  blurb: "Battaglia coi palloncini nel prato dei giochi scozzesi.",
  theme: "arena",
  width: 30,
  points: ringPoints(48, 42, 20),
  boxes: [0.0, 0.25, 0.5, 0.75],
  pads: [
    [0.31, 0],
    [0.81, 0],
  ],
  ramps: [0.07, 0.57],
  puddles: [],
  crossers: [],
};

export const TRACKS: TrackDef[] = [HEART_LAKE, LOCH_NESS, SKYE];

export function trackById(id: string | undefined): TrackDef {
  return [...TRACKS, ARENA].find((t) => t.id === id) ?? HEART_LAKE;
}
