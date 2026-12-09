// Arcade kart physics on a flat world. Heading h points the kart along
// (cos h, sin h) on the XZ plane; increasing h turns right.

import type { Track } from "./track";

export interface KartInput {
  steer: number; // -1..1, positive = right
  gas: boolean;
  brake: boolean;
  /** use the held item (edge-triggered by the race) */
  use?: boolean;
  /** hold to drift (also accelerates) */
  drift?: boolean;
}

/** Mini-turbo thresholds (seconds of drifting) and the boost each gives. */
export const DRIFT_LEVELS = [
  { charge: 0.75, boost: 0.55 }, // blue sparks
  { charge: 1.6, boost: 0.95 }, // orange sparks
  { charge: 2.6, boost: 1.35 }, // pink sparks
];

export function driftLevel(charge: number): number {
  let lvl = 0;
  DRIFT_LEVELS.forEach((d, i) => {
    if (charge >= d.charge) lvl = i + 1;
  });
  return lvl;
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
  /** engine class: 0.85 (100cc), 1 (150cc), 1.18 (200cc) */
  cc: number;
  /** seconds left of: spinning out, turbo, shield */
  spin: number;
  boost: number;
  shield: number;
  /** visual spin angle while spinning out */
  spinVis: number;
  /** set by the race each tick when driving through mud */
  mud: boolean;
  /** drifting: -1 left, +1 right, 0 not drifting */
  driftDir: number;
  /** seconds spent drifting (charges the mini-turbo) */
  driftCharge: number;
  /** level (1..3) of the last mini-turbo fired */
  miniTurbo: number;
  /** counts mini-turbos fired, so the renderer can react once per turbo */
  turbos: number;
  /** height above the road and vertical speed (ramps) */
  y: number;
  vy: number;
  air: boolean;
  /** set by the race while the kart is rolling up a ramp */
  onRamp: boolean;
  /** a trick was done in this jump; trickTime animates it (0..TRICK_TIME) */
  tricked: boolean;
  trickTime: number;
  /** counts landed tricks (renderer/audio react once per trick) */
  tricks: number;
  /** drift/trick button state last tick (tricks are edge-triggered) */
  driftHeld: boolean;
}

export const GRAVITY = 26;
export const TRICK_TIME = 0.45;
export const TRICK_BOOST = 0.85;

/** Leave the lip of a ramp: the faster you go, the bigger the jump. */
export function launchKart(k: KartState) {
  k.air = true;
  k.onRamp = false;
  k.vy = 4 + Math.max(0, k.speed) * 0.14;
  k.tricked = false;
  k.trickTime = 0;
  k.driftDir = 0;
  k.driftCharge = 0;
}

export const KART = {
  maxSpeed: 42, // ~150 km/h
  offRoadMax: 17,
  reverseMax: 7,
  accel: 20,
  brake: 45,
  reverseAccel: 9,
  drag: 0.35,
  rolling: 2.2,
  offRoadDrag: 2.8,
  turnRate: 2.9, // rad/s at full lock and moderate speed
  grip: 8, // how fast velocity aligns with heading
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
    cc: 1,
    spin: 0,
    boost: 0,
    shield: 0,
    spinVis: 0,
    mud: false,
    driftDir: 0,
    driftCharge: 0,
    miniTurbo: 0,
    turbos: 0,
    y: 0,
    vy: 0,
    air: false,
    onRamp: false,
    tricked: false,
    trickTime: 0,
    tricks: 0,
    driftHeld: false,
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

  // --- in the air: press drift/trick for a stunt, land it for a turbo
  const tap = !!rawInput.drift && !k.driftHeld;
  k.driftHeld = !!rawInput.drift;
  if (k.trickTime > 0) k.trickTime = Math.max(0, k.trickTime - dt);
  if (k.air) {
    if (tap && !k.tricked && k.spin <= 0) {
      k.tricked = true;
      k.trickTime = TRICK_TIME;
    }
    k.vy -= GRAVITY * dt;
    k.y += k.vy * dt;
    if (k.y <= 0) {
      k.y = 0;
      k.vy = 0;
      k.air = false;
      if (k.tricked && k.spin <= 0) {
        k.boost = Math.max(k.boost, TRICK_BOOST);
        k.tricks++;
      }
      k.tricked = false;
    }
  }

  // --- drifting: hold drift and lean into a turn; release for a mini-turbo
  const wantsDrift = !!input.drift && k.spin <= 0 && !k.air;
  if (wantsDrift && !k.driftDir && k.speed > 11 && !k.offRoad && Math.abs(input.steer) > 0.3) {
    k.driftDir = Math.sign(input.steer);
    k.driftCharge = 0;
  }
  if (k.driftDir && (!wantsDrift || k.speed < 8 || k.offRoad)) {
    // let go: fire the mini-turbo for the level reached (none if we lost it off-road)
    const lvl = wantsDrift ? 0 : driftLevel(k.driftCharge);
    if (lvl > 0) {
      k.boost = Math.max(k.boost, DRIFT_LEVELS[lvl - 1].boost);
      k.miniTurbo = lvl;
      k.turbos++;
    }
    k.driftDir = 0;
    k.driftCharge = 0;
  }
  if (input.drift) input = { ...input, gas: true }; // the drift button also accelerates

  const fx = Math.cos(k.h);
  const fz = Math.sin(k.h);

  // forward speed from current velocity
  k.speed = k.vx * fx + k.vz * fz;

  let max = (k.offRoad && !k.air ? KART.offRoadMax : KART.maxSpeed) * k.power * k.cc;
  if (k.mud) max *= 0.5;
  if (k.boost > 0) max = KART.maxSpeed * 1.4 * k.cc;

  // throttle / brake / reverse
  if (k.boost > 0) {
    k.speed += 48 * dt; // turbo pushes even without gas
  } else if (input.gas && !input.brake) {
    const headroom = Math.max(0, 1 - k.speed / max);
    k.speed += KART.accel * k.power * k.cc * (0.35 + 0.65 * headroom) * dt;
  } else if (input.brake) {
    if (k.speed > 0.5) k.speed -= KART.brake * dt;
    else k.speed = Math.max(-KART.reverseMax, k.speed - KART.reverseAccel * dt);
  }

  // drag, rolling resistance, off-road
  const sign = Math.sign(k.speed);
  k.speed -= k.speed * KART.drag * dt;
  if (!input.gas) k.speed -= sign * Math.min(Math.abs(k.speed), KART.rolling * dt);
  if (k.offRoad && k.boost <= 0 && !k.air) k.speed -= k.speed * KART.offRoadDrag * dt;
  if (k.mud) k.speed -= k.speed * 1.5 * dt;
  if (k.spin > 0) k.speed -= k.speed * 2.5 * dt;
  if (k.speed > max) k.speed += (max - k.speed) * Math.min(1, 3 * dt);

  // steering: needs some speed to turn, and gets a bit less sharp when fast
  let s = Math.max(-1, Math.min(1, input.steer));
  if (k.driftDir) {
    // always turning into the drift; the stick only chooses how tight (0.45..1.25)
    const into = (s * k.driftDir + 1) / 2; // 0 = counter-steer, 1 = full into the turn
    s = k.driftDir * (0.45 + 0.8 * into);
    k.driftCharge += dt * (0.8 + 0.5 * into);
  }
  const speedFactor = Math.max(-1, Math.min(1, k.speed / 6)) * (1 - 0.3 * Math.min(1, Math.abs(k.speed) / KART.maxSpeed));
  k.h += s * KART.turnRate * speedFactor * (k.air ? 0.45 : 1) * dt;

  // Velocity = forward speed along the (new) heading + a sideways slide.
  // Turning leaves some of the old velocity sideways; grip only damps that
  // slide. (Grip used to damp the whole velocity, which also swallowed most of
  // the acceleration: karts took ~20 s to reach top speed.)
  const nfx = Math.cos(k.h);
  const nfz = Math.sin(k.h);
  let lateral = -k.vx * nfz + k.vz * nfx;
  const grip = Math.min(1, (k.offRoad ? KART.grip * 0.7 : k.driftDir ? KART.grip * 0.55 : KART.grip) * dt);
  lateral *= 1 - grip;
  k.vx = nfx * k.speed - nfz * lateral;
  k.vz = nfz * k.speed + nfx * lateral;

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
