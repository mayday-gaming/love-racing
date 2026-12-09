// Ghost laps for the time trial: the record lap on each track is saved on
// the PC (position every 1/20 s) and replayed as a see-through kart.

import type { Look } from "../shared/look";

export const GHOST_HZ = 20;

export interface GhostLap {
  track: string;
  name: string;
  look: Look;
  /** lap time, seconds */
  time: number;
  /** x, z, heading for each sample */
  frames: number[];
}

/** Collects one lap at a time for one kart. */
export class GhostRecorder {
  private frames: number[] = [];
  private next = 0;

  /** Call every frame with the time since this lap started. */
  sample(lapTime: number, x: number, z: number, h: number) {
    while (lapTime >= this.next / GHOST_HZ) {
      this.frames.push(Math.round(x * 10) / 10, Math.round(z * 10) / 10, Math.round(h * 100) / 100);
      this.next++;
    }
  }

  /** The lap just ended: hand over its frames and start a new one. */
  finishLap(): number[] {
    const f = this.frames;
    this.frames = [];
    this.next = 0;
    return f;
  }
}

/** Where the ghost is `t` seconds into its lap (null once its lap is over). */
export function ghostPose(g: GhostLap, t: number): { x: number; z: number; h: number } | null {
  const n = g.frames.length / 3;
  const f = t * GHOST_HZ;
  if (f < 0 || f >= n - 1) return null;
  const i = Math.floor(f);
  const u = f - i;
  const at = (k: number, j: number) => g.frames[k * 3 + j];
  let dh = at(i + 1, 2) - at(i, 2);
  dh = Math.atan2(Math.sin(dh), Math.cos(dh));
  return {
    x: at(i, 0) + (at(i + 1, 0) - at(i, 0)) * u,
    z: at(i, 1) + (at(i + 1, 1) - at(i, 1)) * u,
    h: at(i, 2) + dh * u,
  };
}

const key = (track: string) => `love-racing:ghost:${track}`;

export function loadGhost(track: string): GhostLap | null {
  try {
    const raw = localStorage.getItem(key(track));
    const g = raw ? (JSON.parse(raw) as GhostLap) : null;
    return g && Array.isArray(g.frames) && g.frames.length > 6 ? g : null;
  } catch {
    return null;
  }
}

export function saveGhost(g: GhostLap) {
  try {
    localStorage.setItem(key(g.track), JSON.stringify(g));
  } catch {
    // storage full or blocked: the ghost lives until the page closes
  }
}
