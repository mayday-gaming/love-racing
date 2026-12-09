// Mario Kart–style items and track hazards, love edition. Pure logic.

import { launchKart, type KartState } from "./kart";
import type { CrosserDef, CrosserKind, Track } from "./track";

export type ItemKind = "turbo" | "arrow" | "heart" | "choco" | "shield" | "petals";

export const ITEMS: Record<ItemKind, { name: string; icon: string }> = {
  turbo: { name: "Turbo", icon: "⚡" },
  arrow: { name: "Freccia di Cupido", icon: "💘" },
  heart: { name: "Cuore rimbalzante", icon: "❤️" },
  choco: { name: "Cioccolatino trappola", icon: "🍫" },
  shield: { name: "Scudo d'amore", icon: "🛡️" },
  petals: { name: "Pioggia di petali", icon: "🌸" },
};

/** What the roulette gives, by race position (index 0 = leader). */
const ODDS: Record<ItemKind, number>[] = [
  { turbo: 22, arrow: 4, heart: 26, choco: 30, shield: 14, petals: 4 },
  { turbo: 28, arrow: 30, heart: 10, choco: 6, shield: 12, petals: 14 },
];

export const ROLL_TIME = 1.3;
const BOX_RESPAWN = 3;
const SPIN_TIME = 1.3;

export interface ItemBox {
  x: number;
  z: number;
  /** race time when it comes back; 0 = present */
  respawnAt: number;
}

export interface Projectile {
  id: number;
  kind: "arrow" | "heart";
  owner: number;
  target: number | null;
  x: number;
  z: number;
  h: number;
  speed: number;
  hint: number;
  life: number;
  age: number;
}

export interface Trap {
  id: number;
  owner: number;
  x: number;
  z: number;
  age: number;
}

export interface BoostPad {
  x: number;
  z: number;
  h: number;
}

export interface Puddle {
  x: number;
  z: number;
  r: number;
}

export interface Crosser {
  def: CrosserDef;
  kind: CrosserKind;
  /** where it crosses, along the track */
  s: number;
  phase: number;
  x: number;
  z: number;
  /** heading while walking */
  h: number;
  lateral: number;
  moving: boolean;
}

/** Per-racer item state. */
export interface Holder {
  id: number;
  bot: boolean;
  kart: KartState;
  item: ItemKind | null;
  rollUntil: number;
  /** petals covering this driver's view until (race time) */
  petalsUntil: number;
  /** bot: when to use the item */
  botUseAt: number;
}

export type ItemEvent =
  | { type: "pickup"; id: number }
  | { type: "got"; id: number; item: ItemKind }
  | { type: "use"; id: number; item: ItemKind }
  | { type: "hit"; id: number; by: number | null; cause: "arrow" | "heart" | "choco" | CrosserKind }
  | { type: "blocked"; id: number }
  | { type: "boostpad"; id: number }
  | { type: "jump"; id: number };

function weighted(odds: Record<ItemKind, number>, r: number): ItemKind {
  const entries = Object.entries(odds) as [ItemKind, number][];
  const total = entries.reduce((a, [, w]) => a + w, 0);
  let x = r * total;
  for (const [k, w] of entries) {
    x -= w;
    if (x <= 0) return k;
  }
  return "turbo";
}

export const RAMP_LEN = 5;
export const RAMP_HEIGHT = 1.1;

export interface Ramp {
  x: number;
  z: number;
  /** heading of the road at the lip */
  h: number;
  len: number;
  height: number;
  /** half the road width */
  half: number;
}

let nextId = 1;

export class Items {
  boxes: ItemBox[] = [];
  projectiles: Projectile[] = [];
  traps: Trap[] = [];
  pads: BoostPad[] = [];
  puddles: Puddle[] = [];
  ramps: Ramp[] = [];
  /** swans, cyclists, Nessie, sheep, cows… crossing the road */
  crossers: Crosser[] = [];
  events: ItemEvent[] = [];

  constructor(
    private track: Track,
    private rand: () => number = Math.random,
    enabled = true,
  ) {
    const L = track.length;
    const def = track.def;
    // rows of item boxes across the road
    for (const f of enabled ? def.boxes : []) {
      for (const lat of [-5.2, -1.75, 1.75, 5.2].map((l) => l * (def.width / 15))) {
        const p = track.pointAt(L * f, lat);
        this.boxes.push({ x: p.x, z: p.z, respawnAt: 0 });
      }
    }
    // turbo arrows painted on the road
    for (const [f, lat] of def.pads) {
      const p = track.pointAt(L * f, lat);
      const t = track.at(L * f);
      this.pads.push({ x: p.x, z: p.z, h: Math.atan2(t.tz, t.tx) });
    }
    // jump ramps: the lip sits at the fraction, the slope runs back from it
    for (const f of def.ramps) {
      const p = track.pointAt(L * f, 0);
      const t = track.at(L * f);
      this.ramps.push({ x: p.x, z: p.z, h: Math.atan2(t.tz, t.tx), len: RAMP_LEN, height: RAMP_HEIGHT, half: track.halfWidth });
    }
    // mud puddles
    for (const [f, lat] of def.puddles) {
      const p = track.pointAt(L * f, lat);
      this.puddles.push({ x: p.x, z: p.z, r: 2.6 });
    }
    // animals, cyclists and monsters crossing the road
    for (const c of def.crossers) {
      c.offsets.forEach((ds, i) => {
        this.crossers.push({
          def: c, kind: c.kind, s: L * c.at + ds, phase: i * 0.37 + c.at * 3,
          x: 0, z: 0, h: 0, moving: false, lateral: 0,
        });
      });
    }
    this.moveCrossers(0);
  }

  /** Cross the road, wait on the far side, come back, wait again. */
  private moveCrossers(time: number) {
    for (const c of this.crossers) {
      const { period, wait, beyond } = c.def;
      const cycle = (time / period + c.phase) % 1;
      const out = cycle < 0.5;
      const local = out ? cycle * 2 : (cycle - 0.5) * 2; // 0..1 within each half
      const f = Math.min(1, Math.max(0, (local - wait) / (1 - wait)));
      const eased = f * f * (3 - 2 * f);
      const from = this.track.limit + beyond;
      c.lateral = out ? -from + eased * from * 2 : from - eased * from * 2;
      c.moving = f > 0 && f < 1;
      const p = this.track.pointAt(c.s, c.lateral);
      const t = this.track.at(c.s);
      const dir = out ? 1 : -1;
      c.x = p.x;
      c.z = p.z;
      c.h = Math.atan2(t.tx * dir, -t.tz * dir);
    }
  }

  /** Called every tick by the race. `order` is the standings (leader first). */
  update(dt: number, time: number, holders: Holder[], order: Holder[]) {
    this.moveCrossers(time);

    for (const h of holders) {
      const k = h.kart;

      // roulette done?
      if (h.rollUntil && time >= h.rollUntil) {
        h.rollUntil = 0;
        const place = order.indexOf(h);
        const odds = ODDS[Math.min(ODDS.length - 1, place === order.length - 1 && order.length > 1 ? 1 : 0)];
        h.item = weighted(odds, this.rand());
        h.botUseAt = time + 1 + this.rand() * 4;
        this.events.push({ type: "got", id: h.id, item: h.item });
      }

      // item boxes
      for (const b of this.boxes) {
        if (b.respawnAt > time) continue;
        if ((b.x - k.x) ** 2 + (b.z - k.z) ** 2 < 2.2 ** 2) {
          b.respawnAt = time + BOX_RESPAWN;
          if (!h.item && !h.rollUntil) {
            h.rollUntil = time + ROLL_TIME;
            this.events.push({ type: "pickup", id: h.id });
          }
        }
      }

      // turbo pads
      for (const p of this.pads) {
        const dx = k.x - p.x;
        const dz = k.z - p.z;
        const along = dx * Math.cos(p.h) + dz * Math.sin(p.h);
        const side = -dx * Math.sin(p.h) + dz * Math.cos(p.h);
        if (Math.abs(along) < 3 && Math.abs(side) < 2.6 && k.boost < 0.6) {
          k.boost = 1.1;
          this.events.push({ type: "boostpad", id: h.id });
        }
      }

      // ramps: roll up the slope, take off at the lip
      if (!k.air) {
        let on = false;
        for (const r of this.ramps) {
          const dx = k.x - r.x;
          const dz = k.z - r.z;
          const along = dx * Math.cos(r.h) + dz * Math.sin(r.h);
          const side = -dx * Math.sin(r.h) + dz * Math.cos(r.h);
          if (along > -r.len && along < 0 && Math.abs(side) < r.half + 0.5) {
            on = true;
            k.y = (r.height * (along + r.len)) / r.len;
          } else if (k.onRamp && along >= 0 && along < 3 && Math.abs(side) < r.half + 0.5 && k.speed > 6) {
            launchKart(k);
            this.events.push({ type: "jump", id: h.id });
          }
        }
        if (!k.air) {
          k.onRamp = on;
          if (!on) k.y = 0;
        }
      }

      // mud
      k.mud = this.puddles.some((p) => (p.x - k.x) ** 2 + (p.z - k.z) ** 2 < p.r * p.r);

      // whatever is crossing the road
      for (const c of this.crossers) {
        // jump over them!
        if (k.spin <= 0 && k.y < 1.2 && (c.x - k.x) ** 2 + (c.z - k.z) ** 2 < c.def.radius ** 2) this.hit(h, null, c.kind, c.def.spin);
      }
    }

    // projectiles
    for (const p of this.projectiles) {
      p.age += dt;
      if (p.kind === "arrow") {
        const target = holders.find((h) => h.id === p.target);
        let aim: { x: number; z: number };
        if (target && target.kart.spin <= 0) aim = target.kart;
        else aim = this.track.pointAt(this.track.project(p.x, p.z, p.hint).s + 15);
        const want = Math.atan2(aim.z - p.z, aim.x - p.x);
        let d = want - p.h;
        while (d > Math.PI) d -= 2 * Math.PI;
        while (d < -Math.PI) d += 2 * Math.PI;
        p.h += Math.max(-1, Math.min(1, d)) * 4 * dt;
      }
      p.x += Math.cos(p.h) * p.speed * dt;
      p.z += Math.sin(p.h) * p.speed * dt;
      const proj = this.track.project(p.x, p.z, p.hint);
      p.hint = proj.index;
      if (p.kind === "heart" && Math.abs(proj.lateral) > this.track.limit) {
        // bounce off the hedge: reflect around the track normal
        const c = this.track.samples[proj.index];
        const nx = -c.tz;
        const nz = c.tx;
        let vx = Math.cos(p.h);
        let vz = Math.sin(p.h);
        const dot = vx * nx + vz * nz;
        vx -= 2 * dot * nx;
        vz -= 2 * dot * nz;
        p.h = Math.atan2(vz, vx);
        const back = Math.sign(proj.lateral) * (Math.abs(proj.lateral) - this.track.limit + 0.2);
        p.x -= nx * back;
        p.z -= nz * back;
      }
      for (const h of holders) {
        if (h.id === p.owner && p.age < 0.6) continue;
        if ((h.kart.x - p.x) ** 2 + (h.kart.z - p.z) ** 2 < 1.7 ** 2) {
          this.hit(h, p.owner, p.kind, SPIN_TIME);
          p.life = 0;
          break;
        }
      }
      if (p.age > p.life) p.life = 0;
    }
    this.projectiles = this.projectiles.filter((p) => p.life > 0);

    // traps
    for (const t of this.traps) {
      t.age += dt;
      for (const h of holders) {
        if (h.id === t.owner && t.age < 1) continue;
        if ((h.kart.x - t.x) ** 2 + (h.kart.z - t.z) ** 2 < 1.6 ** 2) {
          this.hit(h, t.owner, "choco", SPIN_TIME);
          t.age = -1; // remove
          break;
        }
      }
    }
    this.traps = this.traps.filter((t) => t.age >= 0 && t.age < 60);
  }

  private hit(h: Holder, by: number | null, cause: "arrow" | "heart" | "choco" | CrosserKind, time: number) {
    if (h.kart.shield > 0) {
      h.kart.shield = 0; // the shield takes the hit
      this.events.push({ type: "blocked", id: h.id });
      return;
    }
    if (h.kart.spin > 0) return;
    h.kart.spin = time;
    h.kart.boost = 0;
    this.events.push({ type: "hit", id: h.id, by, cause });
    this.onHit?.(h.id);
  }

  /** called for every hit that lands (the battle pops a balloon) */
  onHit?: (id: number) => void;

  /** Use the held item. `order` = standings, leader first. */
  use(h: Holder, holders: Holder[], order: Holder[], time: number) {
    const item = h.item;
    if (!item || h.rollUntil || h.kart.spin > 0) return;
    h.item = null;
    const k = h.kart;
    const fx = Math.cos(k.h);
    const fz = Math.sin(k.h);
    switch (item) {
      case "turbo":
        k.boost = 1.8;
        break;
      case "shield":
        k.shield = 8;
        break;
      case "arrow": {
        const i = order.indexOf(h);
        const target = i > 0 ? order[i - 1] : holders.find((x) => x !== h) ?? null;
        this.projectiles.push({
          id: nextId++, kind: "arrow", owner: h.id, target: target?.id ?? null,
          x: k.x + fx * 2, z: k.z + fz * 2, h: k.h, speed: 46, hint: k.hint, life: 7, age: 0,
        });
        break;
      }
      case "heart":
        this.projectiles.push({
          id: nextId++, kind: "heart", owner: h.id, target: null,
          x: k.x + fx * 2, z: k.z + fz * 2, h: k.h, speed: 40, hint: k.hint, life: 6, age: 0,
        });
        break;
      case "choco":
        this.traps.push({ id: nextId++, owner: h.id, x: k.x - fx * 2.4, z: k.z - fz * 2.4, age: 0 });
        break;
      case "petals":
        for (const o of holders) if (o !== h) o.petalsUntil = time + 3.5;
        break;
    }
    this.events.push({ type: "use", id: h.id, item });
  }

  /** Cupido's item strategy. */
  botWantsToUse(h: Holder, holders: Holder[], order: Holder[], time: number, turnAhead: number): boolean {
    if (!h.item || h.rollUntil || time < h.botUseAt) return false;
    const k = h.kart;
    const others = holders.filter((o) => o !== h);
    const i = order.indexOf(h);
    switch (h.item) {
      case "turbo":
        return Math.abs(turnAhead) < 0.25;
      case "shield":
        return true;
      case "petals":
        return true;
      case "arrow":
        return i > 0 || time > h.botUseAt + 6;
      case "heart": {
        // fire if a rival is roughly straight ahead
        return others.some((o) => {
          const a = Math.atan2(o.kart.z - k.z, o.kart.x - k.x) - k.h;
          const d = Math.hypot(o.kart.x - k.x, o.kart.z - k.z);
          return d < 45 && Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) < 0.15;
        }) || time > h.botUseAt + 8;
      }
      case "choco": {
        // drop it when someone is right behind
        return others.some((o) => {
          const a = Math.atan2(o.kart.z - k.z, o.kart.x - k.x) - k.h;
          const d = Math.hypot(o.kart.x - k.x, o.kart.z - k.z);
          return d < 20 && Math.abs(Math.atan2(Math.sin(a), Math.cos(a))) > 2.6;
        }) || time > h.botUseAt + 8;
      }
    }
  }
}
