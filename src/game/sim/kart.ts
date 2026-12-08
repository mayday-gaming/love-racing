// Arcade kart physics on a flat world. Heading h points the kart along
// (cos h, sin h) on the XZ plane; increasing h turns right.

import type { Track } from "./track";

export interface KartInput {
  steer: number; // -1..1, positive = right
  gas: boolean;
  brake: boolean;
  /** use the held item (edge-triggered by the race) */
  use?: boolean;
}

export const NO_INPUT: KartInput = { steer: 0, gas: false, brake: false };

export interface KartState {
  x: number;
  z: number;
  h: number;
  /** velocity (world) */
  vx: number;
  vz: number;
  /** signed forward speed, m/s */
  speed: number;
  /** last track projection index (search hint) */
  hint: number;
  s: number;
  lateral: number;
  offRoad: boolean;
  /** visual-only: smoothed steer and drift amount */
  steerVis: number;
  drift: number;
  /** accumulated wheel rotation for rendering */
  wheelSpin: number;
  /** speed multiplier (bot rubber-banding) */
  power: number;
  /** seconds left of: spinning out, turbo, shield */
  spin: number;
  boost: number;
  shield: number;
  /** visual spin angle while spinning out */
  spinVis: number;
  /** set by the race each tick when driving through mud */
  mud: boolean;
}

export const KART = {
  maxSpeed: 34, // ~122 km/h
  offRoadMax: 14,
  reverseMax: 7,
  accel: 22,
  brake: 38,
  reverseAccel: 9,
  drag: 0.35,
  rolling: 2.2,
  offRoadDrag: 2.8,
  turnRate: 2.6, // rad/s at full lock and moderate speed
  grip: 7, // how fast velocity aligns with heading
  radius: 1.25,
};

export function createKart(track: Track, s: number, lateral: number): KartState {
  const p = track.pointAt(s, lateral);
  const t = track.at(s);
  const proj = track.project(p.x, p.z);
  return {
    x: p.x,
    z: p.z,
    h: Math.atan2(t.tz, t.tx),
    vx: 0,
    vz: 0,
    speed: 0,
    hint: proj.index,
    s: proj.s,
    lateral: proj.lateral,
    offRoad: false,
    steerVis: 0,
    drift: 0,
    wheelSpin: 0,
    power: 1,
    spin: 0,
    boost: 0,
    shield: 0,
    spinVis: 0,
    mud: false,
  };
}

export function stepKart(k: KartState, rawInput: KartInput, track: Track, dt: number): void {
  // spinning out: no control, the kart slows down and twirls
  let input = rawInput;
  if (k.spin > 0) {
    k.spin = Math.max(0, k.spin - dt);
    k.spinVis += dt * (6 + k.spin * 10);
    input = { steer: 0, gas: false, brake: false };
  } else if (k.spinVis !== 0) {
    k.spinVis = 0;
  }
  k.boost = Math.max(0, k.boost - dt);
  k.shield = Math.max(0, k.shield - dt);

  const fx = Math.cos(k.h);
  const fz = Math.sin(k.h);

  // forward speed from current velocity
  k.speed = k.vx * fx + k.vz * fz;

  let max = (k.offRoad ? KART.offRoadMax : KART.maxSpeed) * k.power;
  if (k.mud) max *= 0.5;
  if (k.boost > 0) max = KART.maxSpeed * 1.4;

  // throttle / brake / reverse
  if (k.boost > 0) {
    k.speed += 40 * dt; // turbo pushes even without gas
  } else if (input.gas && !input.brake) {
    const headroom = Math.max(0, 1 - k.speed / max);
    k.speed += KART.accel * k.power * (0.35 + 0.65 * headroom) * dt;
  } else if (input.brake) {
    if (k.speed > 0.5) k.speed -= KART.brake * dt;
    else k.speed = Math.max(-KART.reverseMax, k.speed - KART.reverseAccel * dt);
  }

  // drag, rolling resistance, off-road
  const sign = Math.sign(k.speed);
  k.speed -= k.speed * KART.drag * dt;
  if (!input.gas) k.speed -= sign * Math.min(Math.abs(k.speed), KART.rolling * dt);
  if (k.offRoad && k.boost <= 0) k.speed -= k.speed * KART.offRoadDrag * dt;
  if (k.mud) k.speed -= k.speed * 1.5 * dt;
  if (k.spin > 0) k.speed -= k.speed * 2.5 * dt;
  if (k.speed > max) k.speed += (max - k.speed) * Math.min(1, 3 * dt);

  // steering: needs some speed to turn, and gets a bit less sharp when fast
  const s = Math.max(-1, Math.min(1, input.steer));
  const speedFactor = Math.max(-1, Math.min(1, k.speed / 6)) * (1 - 0.3 * Math.min(1, Math.abs(k.speed) / KART.maxSpeed));
  k.h += s * KART.turnRate * speedFactor * dt;

  // velocity follows heading with limited grip → slides in fast corners
  const nfx = Math.cos(k.h);
  const nfz = Math.sin(k.h);
  const tx = nfx * k.speed;
  const tz = nfz * k.speed;
  const grip = Math.min(1, (k.offRoad ? KART.grip * 0.7 : KART.grip) * dt);
  k.vx += (tx - k.vx) * grip;
  k.vz += (tz - k.vz) * grip;

  k.x += k.vx * dt;
  k.z += k.vz * dt;

  // where are we on the track?
  const proj = track.project(k.x, k.z, k.hint);
  k.hint = proj.index;
  k.s = proj.s;
  k.lateral = proj.lateral;
  k.offRoad = Math.abs(proj.lateral) > track.halfWidth;

  // hedge: invisible wall at the edge of the grass
  if (Math.abs(proj.lateral) > track.limit) {
    const c = track.samples[proj.index];
    const nx = -c.tz;
    const nz = c.tx;
    const over = Math.abs(proj.lateral) - track.limit;
    const dir = Math.sign(proj.lateral);
    k.x -= nx * over * dir;
    k.z -= nz * over * dir;
    const vn = k.vx * nx + k.vz * nz;
    if (vn * dir > 0) {
      k.vx -= nx * vn * 1.3;
      k.vz -= nz * vn * 1.3;
    }
    k.vx *= 0.97;
    k.vz *= 0.97;
    k.lateral = dir * track.limit;
  }

  // visual state
  k.steerVis += (s - k.steerVis) * Math.min(1, 10 * dt);
  const sideSlip = -k.vx * nfz + k.vz * nfx;
  k.drift = Math.max(-1, Math.min(1, sideSlip / 6));
  k.wheelSpin += (k.speed / 0.35) * dt;
}

/** Push overlapping karts apart (simple circle collision). Returns hits [i, j, impact m/s]. */
export function collideKarts(karts: KartState[]): [number, number, number][] {
  const hits: [number, number, number][] = [];
  const r2 = KART.radius * 2;
  for (let i = 0; i < karts.length; i++) {
    for (let j = i + 1; j < karts.length; j++) {
      const a = karts[i];
      const b = karts[j];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const d = Math.hypot(dx, dz);
      if (d >= r2 || d === 0) continue;
      const nx = dx / d;
      const nz = dz / d;
      const push = (r2 - d) / 2;
      a.x -= nx * push;
      a.z -= nz * push;
      b.x += nx * push;
      b.z += nz * push;
      // exchange the velocity component along the normal (elastic-ish)
      const va = a.vx * nx + a.vz * nz;
      const vb = b.vx * nx + b.vz * nz;
      const rel = va - vb;
      if (rel > 0) {
        hits.push([i, j, rel]);
        const imp = rel * 0.8;
        a.vx -= nx * imp;
        a.vz -= nz * imp;
        b.vx += nx * imp;
        b.vz += nz * imp;
      }
    }
  }
  return hits;
}
