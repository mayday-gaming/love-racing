// The drivers' personalities, without words: faces and gestures that react
// to what happens in the race, plus a little random life while driving.

import type { Action, KartMesh } from "./render/kartMesh";
import type { Expression } from "./render/driver";
import type { Race, RaceEvent, Racer } from "./sim/race";
import type { ItemEvent } from "./sim/items";

type Reaction = [Expression, Action?];

const pick = <T,>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)];

const R = {
  overtake: [["happy", "wave"], ["happy", "cheer"], ["happy", "kiss"], ["happy", "lookBack"]],
  overtaken: [["angry", "fist"], ["angry"], ["surprised"]],
  bumped: [["surprised"], ["angry", "fist"]],
  bumper: [["happy"], ["happy", "wave"]],
  offRoad: [["surprised"], ["angry"]],
  lap: [["happy"], ["happy", "cheer"]],
  finalLap: [["surprised"], ["happy", "cheer"]],
  win: [["happy", "cheer"]],
  lose: [["angry", "fist"], ["happy", "wave"]],
  hitBy: [["angry", "fist"], ["surprised"]],
  hitOther: [["happy", "cheer"], ["happy", "lookBack"], ["happy", "kiss"]],
  got: [["happy"], ["surprised"]],
  boost: [["happy"], ["surprised"]],
  blocked: [["happy", "wave"]],
  idle: [["happy", "kiss"], ["happy", "lookBack"], ["happy", "cheer"], ["surprised"], ["happy", "wave"], ["normal", "lookBack"]],
  grid: [["happy", "wave"], ["angry", "fist"], ["happy", "kiss"], ["surprised"]],
} satisfies Record<string, readonly Reaction[]>;

interface State {
  lastPlace: number;
  offRoad: boolean;
  nextIdle: number;
  quietUntil: number;
}

export class Emotes {
  private state = new Map<number, State>();
  private t = 0;

  constructor(
    private race: Race,
    private karts: Map<number, KartMesh>,
    private onKiss: (r: Racer) => void,
  ) {
    for (const r of race.racers) {
      this.state.set(r.id, { lastPlace: 0, offRoad: false, nextIdle: 6 + Math.random() * 6, quietUntil: 0 });
    }
  }

  private react(r: Racer | undefined, pool: readonly Reaction[], force = false) {
    if (!r) return;
    const st = this.state.get(r.id)!;
    const k = this.karts.get(r.id)!;
    if (!force && (this.t < st.quietUntil || k.busy())) return;
    const [expr, action] = pick(pool);
    k.react(expr, action);
    st.quietUntil = this.t + 2.5;
    st.nextIdle = this.t + 8 + Math.random() * 8;
    if (action === "kiss") setTimeout(() => this.onKiss(r), 500);
  }

  private racer(id: number | null) {
    return id === null ? undefined : this.race.racers.find((x) => x.id === id);
  }

  gridBanter() {
    this.race.racers.forEach((r, i) => setTimeout(() => this.react(r, R.grid, true), 600 + i * 1100));
  }

  onEvent(e: RaceEvent) {
    const r = this.racer(e.id);
    if (e.type === "finish") {
      this.react(r, r && this.race.place(r) === 1 ? R.win : R.lose, true);
    } else if (e.type === "lap") {
      this.react(r, e.lap === this.race.totalLaps ? R.finalLap : R.lap, e.lap === this.race.totalLaps);
    } else if (e.type === "bump") {
      const other = this.racer(e.other);
      const [front, back] = other && r && this.race.distance(other) > this.race.distance(r) ? [other, r] : [r, other];
      this.react(front, R.bumped, true);
      setTimeout(() => this.react(back, R.bumper, true), 600);
    }
  }

  onItem(e: ItemEvent) {
    const r = this.racer(e.id);
    if (e.type === "hit") {
      this.react(r, R.hitBy, true);
      if (e.by !== null && e.by !== e.id) setTimeout(() => this.react(this.racer(e.by), R.hitOther, true), 400);
    } else if (e.type === "got") {
      this.react(r, R.got);
    } else if (e.type === "boostpad" || (e.type === "use" && e.item === "turbo")) {
      this.react(r, R.boost);
    } else if (e.type === "blocked") {
      this.react(r, R.blocked, true);
    }
  }

  update(dt: number) {
    if (!this.race.running) return;
    this.t += dt;
    const standings = this.race.standings();
    for (const r of this.race.racers) {
      if (r.finishTime !== null) continue;
      const st = this.state.get(r.id)!;
      const place = standings.indexOf(r) + 1;
      if (st.lastPlace && place !== st.lastPlace && this.race.time > 4) {
        this.react(r, place < st.lastPlace ? R.overtake : R.overtaken, true);
      }
      st.lastPlace = place;
      if (r.kart.offRoad && !st.offRoad && Math.abs(r.kart.speed) > 8 && Math.random() < 0.6) this.react(r, R.offRoad);
      st.offRoad = r.kart.offRoad;
      if (this.t > st.nextIdle) this.react(r, R.idle);
    }
  }
}
