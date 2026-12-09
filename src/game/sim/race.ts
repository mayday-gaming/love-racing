// Race rules: grid, laps, standings, finish. Pure logic, rendered elsewhere.

import { botInput, createBot, type BotBrain } from "./bot";
import { collideKarts, createKart, NO_INPUT, stepKart, type KartInput, type KartState } from "./kart";
import type { Track } from "./track";
import type { Look } from "../../shared/look";
import { Items, type Holder, type ItemKind } from "./items";

export interface Participant {
  id: number;
  name: string;
  color: string;
  bot: boolean;
  look: Look;
  /** Double Dash: the second driver riding on the back */
  partner?: Look;
}

export interface Racer extends Participant, Holder {
  /** battle: balloons left, and when this kart ran out (race time) */
  balloons: number;
  outAt: number | null;
  kart: KartState;
  brain: BotBrain | null;
  /** number of times the start line was crossed forwards (1 = on lap 1) */
  lap: number;
  finishTime: number | null;
  /** lap times in seconds */
  laps: number[];
  lapStart: number;
  /** was the use button held last tick (for edge detection) */
  useHeld: boolean;
}

export interface Result {
  id: number;
  name: string;
  bot: boolean;
  place: number;
  time: number | null;
  best: number | null;
  /** battle: balloons left */
  balloons: number;
}

export type RaceEvent =
  | { type: "lap"; id: number; lap: number }
  | { type: "finish"; id: number }
  | { type: "bump"; id: number; other: number }
  | { type: "pop"; id: number; left: number };

export const STEP = 1 / 120;

export type Cc = 100 | 150 | 200;
export const CC_FACTOR: Record<Cc, number> = { 100: 0.85, 150: 1, 200: 1.18 };
const CC_BOT_SKILL: Record<Cc, number> = { 100: 0.86, 150: 0.95, 200: 1.0 };

export interface RaceOptions {
  cc?: Cc;
  /** item boxes on the track */
  items?: boolean;
  /** balloon battle instead of laps */
  battle?: boolean;
}

/** Balloon battle: balloons each, and how long a battle lasts at most (s). */
export const BALLOONS = 3;
export const BATTLE_TIME = 150;
/** after the first kart finishes, the others get this long */
export const FINISH_GRACE = 30;

export class Race {
  readonly racers: Racer[];
  time = 0;
  running = false;
  done = false;
  private acc = 0;
  private firstFinish: number | null = null;
  /** events since last drain, for sounds/UI */
  events: RaceEvent[] = [];
  readonly items: Items;
  private lastBump = 0;

  readonly battle: boolean;
  readonly cc: Cc;

  constructor(
    readonly track: Track,
    participants: Participant[],
    readonly totalLaps = 3,
    rand: () => number = Math.random,
    opts: RaceOptions = {},
  ) {
    this.battle = !!opts.battle;
    this.cc = opts.cc ?? 150;
    this.items = new Items(track, rand, opts.items ?? true);
    if (this.battle) this.items.onHit = (id) => this.popBalloon(id);
    this.racers = participants.map((p, i) => {
      // grid: two staggered slots behind the line
      const s = track.length - 9 - i * 7;
      const lateral = i % 2 === 0 ? -3.2 : 3.2;
      return {
        ...p,
        kart: { ...createKart(track, s, lateral), cc: CC_FACTOR[this.cc] },
        brain: p.bot ? createBot(CC_BOT_SKILL[this.cc]) : null,
        balloons: BALLOONS,
        outAt: null,
        lap: 0,
        finishTime: null,
        laps: [],
        lapStart: 0,
        item: null as ItemKind | null,
        rollUntil: 0,
        petalsUntil: 0,
        botUseAt: 0,
        useHeld: false,
      };
    });
  }

  start() {
    this.running = true;
  }

  distance(r: Racer): number {
    return (r.lap - 1) * this.track.length + r.kart.s;
  }

  displayLap(r: Racer): number {
    return Math.max(1, Math.min(this.totalLaps, r.lap));
  }

  /** Current standings, leader first. */
  standings(): Racer[] {
    if (this.battle) {
      // still in, then most balloons; among the eliminated, who lasted longer
      return [...this.racers].sort((a, b) => {
        if ((a.outAt === null) !== (b.outAt === null)) return a.outAt === null ? -1 : 1;
        if (a.outAt !== null && b.outAt !== null) return b.outAt - a.outAt;
        return b.balloons - a.balloons;
      });
    }
    return [...this.racers].sort((a, b) => {
      if (a.finishTime !== null && b.finishTime !== null) return a.finishTime - b.finishTime;
      if (a.finishTime !== null) return -1;
      if (b.finishTime !== null) return 1;
      return this.distance(b) - this.distance(a);
    });
  }

  place(r: Racer): number {
    return this.standings().indexOf(r) + 1;
  }

  /** Advance the simulation by dt seconds using fixed sub-steps. */
  update(dt: number, inputs: (id: number) => KartInput) {
    // keep simulating after the race is decided: karts do their victory lap
    if (!this.running) return;
    // cap only very long pauses (tab in background); slow PCs still run in real time
    this.acc += Math.min(dt, 0.25);
    while (this.acc >= STEP) {
      this.acc -= STEP;
      this.tick(inputs);
    }
  }

  private tick(inputs: (id: number) => KartInput) {
    this.time += STEP;
    const L = this.track.length;
    const humans = this.racers.filter((r) => !r.bot && r.finishTime === null);
    const leaderHuman = humans.length ? Math.max(...humans.map((r) => this.distance(r))) : null;

    const order = this.standings();
    for (const r of this.racers) {
      let input: KartInput;
      if (r.finishTime !== null) {
        // cool-down lap on autopilot
        // after the line: a victory lap on autopilot, still at a good pace
        r.brain ??= createBot(0.8);
        input = botInput(r.brain, r.kart, this.track, 0, null, this.time);
        r.kart.power = 0.8;
      } else if (r.outAt !== null) {
        input = NO_INPUT; // out of balloons: coast to a stop
      } else if (r.brain) {
        input = botInput(r.brain, r.kart, this.track, this.distance(r), leaderHuman, this.time);
        // Cupido loves showing off on the ramps
        if (r.kart.air && !r.kart.tricked && r.kart.vy < 3) input = { ...input, drift: true };
      } else {
        input = inputs(r.id) ?? NO_INPUT;
      }

      // items: humans press "use", Cupido decides by itself
      if (r.finishTime === null) {
        const wants = r.bot
          ? this.items.botWantsToUse(r, this.racers, order, this.time, this.track.turnAhead(r.kart.s, 40))
          : !!input.use && !r.useHeld;
        r.useHeld = !!input.use;
        if (wants) this.items.use(r, this.racers, order, this.time);
      }

      const prevS = r.kart.s;
      stepKart(r.kart, input, this.track, STEP);
      const s = r.kart.s;

      if (this.battle) {
        // no laps in a battle
      } else if (prevS > L * 0.75 && s < L * 0.25) {
        r.lap += 1;
        if (r.lap >= 2 && r.finishTime === null) {
          r.laps.push(this.time - r.lapStart);
          this.events.push({ type: "lap", id: r.id, lap: r.lap });
        }
        r.lapStart = this.time;
        if (r.lap > this.totalLaps && r.finishTime === null) {
          r.finishTime = this.time;
          this.firstFinish ??= this.time;
          this.events.push({ type: "finish", id: r.id });
        }
      } else if (prevS < L * 0.25 && s > L * 0.75) {
        r.lap -= 1; // crossed the line backwards
      }
    }
    this.items.update(STEP, this.time, this.racers, this.standings());
    for (const [i, j, impact] of collideKarts(this.racers.map((r) => r.kart))) {
      if (impact > 2.5 && this.time - this.lastBump > 1.5) {
        this.lastBump = this.time;
        this.events.push({ type: "bump", id: this.racers[i].id, other: this.racers[j].id });
      }
    }

    if (this.battle) {
      const alive = this.racers.filter((r) => r.outAt === null).length;
      if (alive <= 1 || this.time >= BATTLE_TIME) this.done = true;
      return;
    }
    const hasHumans = this.racers.some((r) => !r.bot);
    const humansLeft = this.racers.some((r) => !r.bot && r.finishTime === null);
    const allDone = this.racers.every((r) => r.finishTime !== null);
    const graceOver = this.firstFinish !== null && this.time - this.firstFinish > FINISH_GRACE;
    if (allDone || (hasHumans && !humansLeft) || graceOver) {
      this.done = true;
    }
  }

  /** Battle: every hit costs a balloon; no balloons left and you're out. */
  private popBalloon(id: number) {
    const r = this.racers.find((x) => x.id === id);
    if (!r || r.outAt !== null || r.balloons <= 0) return;
    r.balloons--;
    this.events.push({ type: "pop", id: r.id, left: r.balloons });
    if (r.balloons === 0) r.outAt = this.time;
  }

  results(): Result[] {
    return this.standings().map((r, i) => ({
      balloons: r.balloons,
      id: r.id,
      name: r.name,
      bot: r.bot,
      place: i + 1,
      time: r.finishTime,
      best: r.laps.length ? Math.min(...r.laps) : null,
    }));
  }
}

export function formatTime(t: number | null): string {
  if (t === null) return "—";
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return `${m}:${s.toFixed(2).padStart(5, "0")}`;
}
