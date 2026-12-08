// The drivers' personalities: what they say and do as the race unfolds.

import type { Action, KartMesh } from "./render/kartMesh";
import type { Expression } from "./render/driver";
import type { Race, RaceEvent, Racer } from "./sim/race";
import { audio } from "./audio";

type Line = [text: string, expression: Expression, action?: Action];

const pick = <T,>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)];

const LINES = {
  overtake: [
    ["Ciao ciao!", "happy", "wave"],
    ["Permesso!", "happy"],
    ["Ci vediamo al traguardo!", "happy", "wave"],
    ["Sorpasso!", "happy", "cheer"],
    ["Bye bye ❤", "happy", "kiss"],
    ["Troppo facile!", "happy"],
  ],
  overtaken: [
    ["Ehi!", "angry", "fist"],
    ["Non vale!", "angry", "fist"],
    ["Torna qui!", "angry"],
    ["Grrr!", "angry", "fist"],
    ["Questa me la paghi!", "angry", "fist"],
    ["Ma dai!", "surprised"],
  ],
  bumped: [
    ["Ahia!", "surprised"],
    ["Attenzione!", "angry", "fist"],
    ["Occhio!", "surprised"],
    ["Mi hai preso!", "angry"],
  ],
  bumper: [
    ["Ops, scusa!", "happy"],
    ["Toc toc!", "happy", "wave"],
    ["Spostati!", "angry"],
  ],
  offRoad: [
    ["Ops!", "surprised"],
    ["Dov'è la strada?", "surprised"],
    ["Uffa, l'erba!", "angry"],
    ["Scorciatoia!", "happy"],
  ],
  lap: [
    ["Giro fatto!", "happy"],
    ["Vai così!", "happy", "cheer"],
    ["Ancora uno!", "happy"],
  ],
  finalLap: [
    ["Ultimo giro!", "surprised"],
    ["Ora o mai più!", "angry"],
    ["Tutto o niente!", "happy", "cheer"],
  ],
  win: [
    ["Ho vinto!", "happy", "cheer"],
    ["Campione!", "happy", "cheer"],
    ["Sììì!", "happy", "cheer"],
  ],
  lose: [
    ["Rivincita!", "angry", "fist"],
    ["La prossima è mia!", "angry"],
    ["Brava/o, complimenti!", "happy", "wave"],
  ],
  grid: [
    ["Pronti?", "happy", "wave"],
    ["Vinco io!", "angry", "fist"],
    ["Buona fortuna ❤", "happy", "kiss"],
    ["Ti batto!", "happy"],
    ["Che emozione!", "surprised"],
  ],
  idle: [
    ["Ti amo ❤", "happy", "kiss"],
    ["Che bel lago!", "happy", "lookBack"],
    ["Wiii!", "happy", "cheer"],
    ["Brum brum!", "happy"],
    ["Mi manchi già ❤", "happy", "kiss"],
    ["Guarda che curva!", "surprised"],
    ["Tutto sotto controllo", "happy"],
    ["Dove sei?", "surprised", "lookBack"],
    ["Che velocità!", "happy"],
  ],
  idleLeader: [
    ["Mi prendi?", "happy", "lookBack"],
    ["Ti aspetto!", "happy", "wave"],
  ],
  idleChaser: [
    ["Arrivo!", "angry"],
    ["Ti prendo!", "angry", "fist"],
  ],
  cupido: [
    ["Colpito al cuore!", "happy", "kiss"],
    ["Freccia d'amore!", "happy", "wave"],
    ["Hihi!", "happy"],
    ["Amore in pista!", "happy", "cheer"],
  ],
} satisfies Record<string, readonly Line[]>;

// "Brava/o" isn't great: pick by the opponent's name ending instead.
function fixGender(text: string, other: Racer | undefined): string {
  if (!text.includes("Brava/o")) return text;
  const fem = other ? /a$/i.test(other.name) && !/luca$/i.test(other.name) : false;
  return text.replace("Brava/o", fem ? "Brava" : "Bravo");
}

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

  private voicePitch(r: Racer) {
    return r.bot ? 1.5 : r.id === 0 ? 1 : 1.25;
  }

  /** Make a racer speak. `force` interrupts a line still showing. */
  private say(r: Racer, lines: readonly Line[], force = false, other?: Racer) {
    const st = this.state.get(r.id)!;
    const k = this.karts.get(r.id)!;
    if (!force && (this.t < st.quietUntil || k.talking())) return;
    const pool = r.bot && Math.random() < 0.4 && lines !== LINES.win && lines !== LINES.lose ? LINES.cupido : lines;
    const [text, expr, action] = pick(pool);
    k.say(fixGender(text, other), expr, action);
    st.quietUntil = this.t + 3;
    st.nextIdle = this.t + 9 + Math.random() * 8;
    audio.chatter(this.voicePitch(r), expr === "angry" ? "angry" : expr === "surprised" ? "surprised" : "happy");
    if (action === "kiss") setTimeout(() => this.onKiss(r), 500);
  }

  /** A word from everyone while the lights count down. */
  gridBanter() {
    this.race.racers.forEach((r, i) => setTimeout(() => this.say(r, LINES.grid, true), 600 + i * 1100));
  }

  onEvent(e: RaceEvent) {
    const r = this.race.racers.find((x) => x.id === e.id);
    if (!r) return;
    const rival = this.race.racers.find((x) => x.id !== e.id);
    if (e.type === "finish") {
      const won = this.race.place(r) === 1;
      this.say(r, won ? LINES.win : LINES.lose, true, rival);
    } else if (e.type === "lap") {
      this.say(r, e.lap === this.race.totalLaps ? LINES.finalLap : LINES.lap, e.lap === this.race.totalLaps);
    } else if (e.type === "bump") {
      const other = this.race.racers.find((x) => x.id === e.other);
      // the one behind did the bumping
      const [front, back] = other && this.race.distance(other) > this.race.distance(r) ? [other, r] : [r, other];
      if (front) this.say(front, LINES.bumped, true);
      if (back) setTimeout(() => this.say(back, LINES.bumper, true), 700);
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

      // overtakes (ignore the first seconds while the grid sorts itself out)
      if (st.lastPlace && place !== st.lastPlace && this.race.time > 4) {
        const other = standings[place < st.lastPlace ? place : place - 2];
        this.say(r, place < st.lastPlace ? LINES.overtake : LINES.overtaken, true, other);
      }
      st.lastPlace = place;

      // leaving the road
      if (r.kart.offRoad && !st.offRoad && Math.abs(r.kart.speed) > 8 && Math.random() < 0.6) {
        this.say(r, LINES.offRoad);
      }
      st.offRoad = r.kart.offRoad;

      // now and then, something random
      if (this.t > st.nextIdle) {
        const lines =
          Math.random() < 0.35 && this.race.racers.length > 1
            ? place === 1
              ? LINES.idleLeader
              : LINES.idleChaser
            : LINES.idle;
        this.say(r, lines);
        st.nextIdle = this.t + 9 + Math.random() * 8;
      }
    }
  }
}
