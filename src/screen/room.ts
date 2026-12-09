// Room state held by the screen: player slots, readiness, phases.

import type { Conn, Host } from "../shared/transport";
import type { Participant } from "../game/sim/race";
import { CUPIDO_LOOK, sanitizeLook, type Look } from "../shared/look";
import { TRACKS, trackById } from "../game/sim/tracks";
import {
  BOT_NAME,
  MAX_PLAYERS,
  PLAYER_COLORS,
  clamp,
  cleanName,
  randomToken,
  INTRO_SECONDS,
  GP_ID,
  GP_NAME,
  type GpInfo,
  type Mode,
  type Phase,
  type ToController,
  type ToScreen,
} from "../shared/protocol";

export interface PlayerState {
  p: number;
  name: string;
  token: string;
  conn: Conn | null;
  ready: boolean;
  steer: number;
  gas: boolean;
  brake: boolean;
  drift: boolean;
  rtt: number | null;
  lastSeen: number;
  look: Look;
  /** "use item" pressed until this time (performance.now) */
  useUntil: number;
}

/** A phone that stops talking for this long is shown as disconnected. */
const STALE_MS = 4000;
const COUNTDOWN_FROM = 3;

export class GameRoom {
  players: (PlayerState | null)[] = Array(MAX_PLAYERS).fill(null);
  phase: Phase = "lobby";
  countdown = 0;
  private timer: number | undefined;
  private introTimer: number | undefined;
  private listeners: (() => void)[] = [];
  private phaseListeners: ((phase: Phase) => void)[] = [];

  constructor(host: Host) {
    host.onConnection((conn) => this.accept(conn));
    window.setInterval(() => this.reapStale(), 1000);
  }

  onChange(cb: () => void) {
    this.listeners.push(cb);
  }

  /** Called on every phase change (lobby → countdown → race → results). */
  onPhase(cb: (phase: Phase) => void) {
    this.phaseListeners.push(cb);
  }

  private changed() {
    this.listeners.forEach((cb) => cb());
  }

  private setPhase(phase: Phase, n?: number) {
    this.phase = phase;
    this.broadcast({ t: "phase", phase, n });
    this.phaseListeners.forEach((cb) => cb(phase));
  }

  /** Phones currently connected. */
  get humans(): PlayerState[] {
    return this.players.filter((pl): pl is PlayerState => !!pl?.conn);
  }

  /** the track for the next race */
  trackId = TRACKS[0].id;
  /** what was picked in the lobby: a track id, or GP_ID for the Gran Premio */
  selection = TRACKS[0].id;
  /** duel (a kart each) or team (Double Dash: one kart, two phones) */
  mode: Mode = "duel";
  /** the race running now is a Double Dash one */
  teamRace = false;
  /** Double Dash: the slot whose phone drives (the other is the navigator) */
  teamDriver = 0;
  private swapAt = 0;
  private swapListeners: (() => void)[] = [];

  /** the Gran Premio under way: which race (0-based) and race wins per slot */
  gp: { race: number; wins: number[] } | null = null;

  /** Pick a track or the Gran Premio (only in the lobby). "next" cycles through them. */
  pickTrack(id: string) {
    if (this.phase !== "lobby") return;
    const choices = [...TRACKS.map((t) => t.id), GP_ID];
    if (id === "next") id = choices[(choices.indexOf(this.selection) + 1) % choices.length];
    this.selection = id === GP_ID ? GP_ID : trackById(id).id;
    this.trackId = this.selection === GP_ID ? TRACKS[0].id : this.selection;
    this.announceLobby();
    this.changed();
  }

  /** Last race of the Gran Premio already run? */
  get gpDone(): boolean {
    return !!this.gp && this.gp.race === TRACKS.length - 1 && this.phase === "results";
  }

  private announceLobby() {
    const trackName = this.selection === GP_ID ? GP_NAME : trackById(this.trackId).name;
    this.broadcast({
      t: "lobby",
      humans: this.humans.length,
      track: this.selection,
      trackName,
      mode: this.mode,
    });
  }

  setMode(mode: Mode) {
    if (this.phase !== "lobby") return;
    this.mode = mode === "team" ? "team" : "duel";
    this.announceLobby();
    this.changed();
  }

  /** Called when driver and navigator swap seats. */
  onSwap(cb: () => void) {
    this.swapListeners.push(cb);
  }

  /** Double Dash: swap driver and navigator (a short cooldown avoids double taps). */
  swapSeats() {
    if (!this.teamRace || !["intro", "countdown", "race"].includes(this.phase)) return;
    const now = performance.now();
    if (now - this.swapAt < 1200) return;
    this.swapAt = now;
    this.teamDriver = 1 - this.teamDriver;
    for (const pl of this.players) if (pl) pl.steer = 0;
    this.sendRoles();
    this.swapListeners.forEach((cb) => cb());
    this.changed();
  }

  /** The phones that ride kart `id`: one in a duel, both in a Double Dash. */
  phonesOf(id: number): PlayerState[] {
    if (this.teamRace) return id === 0 ? this.humans : [];
    const pl = this.players[id];
    return pl?.conn ? [pl] : [];
  }

  get teamPhones(): { driver: PlayerState; navigator: PlayerState } | null {
    if (!this.teamRace) return null;
    const driver = this.players[this.teamDriver];
    const navigator = this.players[1 - this.teamDriver];
    return driver && navigator ? { driver, navigator } : null;
  }

  private sendRoles() {
    const team = this.teamPhones;
    for (const pl of this.players) {
      if (!pl) continue;
      if (!team) this.send(pl, { t: "role", role: "solo" });
      else {
        const mate = pl === team.driver ? team.navigator : team.driver;
        this.send(pl, {
          t: "role",
          role: pl === team.driver ? "driver" : "navigator",
          mate: mate.name,
        });
      }
    }
  }

  /** Who races: connected phones, and Cupido the bot in any empty seat. */
  participants(): Participant[] {
    const team = this.teamPhones;
    if (team) {
      return [
        {
          id: 0,
          name: `${team.driver.name} & ${team.navigator.name}`,
          color: PLAYER_COLORS[0],
          bot: false,
          look: team.driver.look,
          partner: team.navigator.look,
        },
        {
          id: 1,
          name: BOT_NAME,
          color: PLAYER_COLORS[1],
          bot: true,
          look: CUPIDO_LOOK,
        },
      ];
    }
    return this.players.map((pl, p) =>
      pl?.conn
        ? {
            id: p,
            name: pl.name,
            color: PLAYER_COLORS[p],
            bot: false,
            look: pl.look,
          }
        : {
            id: p,
            name: BOT_NAME,
            color: PLAYER_COLORS[p],
            bot: true,
            look: CUPIDO_LOOK,
          },
    );
  }

  send(pl: PlayerState, msg: ToController) {
    pl.conn?.send(msg);
  }

  private broadcast(msg: ToController) {
    this.players.forEach((pl) => pl && this.send(pl, msg));
  }

  private accept(conn: Conn) {
    let player: PlayerState | null = null;

    conn.onMessage((raw) => {
      const msg = raw as ToScreen;
      if (!msg || typeof msg !== "object") return;

      if (!player) {
        if (msg.t !== "hello") return;
        player = this.claimSlot(conn, msg.name, msg.token, msg.look);
        if (!player) {
          conn.send({ t: "error", code: "room_full" } satisfies ToController);
          setTimeout(() => conn.close(), 300);
        }
        return;
      }
      if (player.conn !== conn) return; // superseded by a newer connection
      player.lastSeen = performance.now();

      switch (msg.t) {
        case "input":
          player.steer = clamp(Number(msg.s) || 0, -1, 1);
          player.gas = msg.g === 1;
          player.brake = msg.b === 1;
          player.drift = msg.d === 1;
          break;
        case "ping":
          conn.send({ t: "pong", ts: msg.ts } satisfies ToController);
          return; // no redraw needed
        case "rtt":
          player.rtt = Math.round(Number(msg.ms) || 0);
          break;
        case "ready":
          if (this.phase !== "lobby") return;
          player.ready = !!msg.v;
          this.send(player, { t: "ready", v: player.ready });
          this.maybeStart();
          break;
        case "pick":
          this.pickTrack(String(msg.track));
          return;
        case "skip":
          this.skipIntro();
          return;
        case "use":
          player.useUntil = performance.now() + 200;
          return;
        case "look":
          player.look = sanitizeLook(msg.look, player.p);
          break;
        case "rematch":
          this.rematch();
          break;
        case "mode":
          this.setMode(msg.mode);
          return;
        case "swap":
          this.swapSeats();
          return;
      }
      this.changed();
    });

    conn.onClose(() => {
      if (player && player.conn === conn) this.disconnect(player);
    });
  }

  private claimSlot(conn: Conn, rawName: string, token?: string, look?: unknown): PlayerState | null {
    let slot = token ? (this.players.find((pl) => pl?.token === token) ?? null) : null;
    const rejoin = !!slot;

    if (!slot) {
      const free = this.players.findIndex((pl) => pl === null);
      if (free >= 0) {
        slot = this.newPlayer(free);
        this.players[free] = slot;
      }
    }
    if (!slot) {
      // Room full: hand over a seat whose phone has gone away.
      slot = this.players.find((pl) => pl && !pl.conn) ?? null;
      if (slot) {
        Object.assign(slot, this.newPlayer(slot.p));
      }
    }
    if (!slot) return null;

    if (slot.conn && slot.conn !== conn) slot.conn.close();
    slot.conn = conn;
    slot.name = cleanName(rawName || "") || `Pilota ${slot.p + 1}`;
    slot.lastSeen = performance.now();
    if (look) slot.look = sanitizeLook(look, slot.p);
    if (!rejoin) slot.ready = false;

    this.send(slot, {
      t: "welcome",
      p: slot.p,
      name: slot.name,
      token: slot.token,
      phase: this.phase,
      ready: slot.ready,
    });
    this.announceLobby();
    this.changed();
    return slot;
  }

  private newPlayer(p: number): PlayerState {
    return {
      p,
      name: "",
      token: randomToken(),
      conn: null,
      ready: false,
      steer: 0,
      gas: false,
      brake: false,
      drift: false,
      rtt: null,
      lastSeen: 0,
      look: sanitizeLook(null, p),
      useUntil: 0,
    };
  }

  private disconnect(pl: PlayerState) {
    pl.conn = null;
    pl.steer = 0;
    pl.gas = pl.brake = pl.drift = false;
    pl.rtt = null;
    this.announceLobby();
    this.changed();
  }

  private reapStale() {
    const now = performance.now();
    for (const pl of this.players) {
      if (pl?.conn && now - pl.lastSeen > STALE_MS) {
        const c = pl.conn;
        this.disconnect(pl);
        c.close();
      }
    }
  }

  /** Every connected phone is ready (and there is at least one). */
  get allReady(): boolean {
    const h = this.humans;
    return h.length > 0 && h.every((pl) => pl.ready);
  }

  private maybeStart() {
    if (this.phase === "lobby" && this.allReady) {
      this.teamRace = this.mode === "team" && this.humans.length === 2;
      this.teamDriver = 0;
      this.gp = this.selection === GP_ID ? { race: 0, wins: [0, 0] } : null;
      if (this.gp) this.trackId = TRACKS[0].id;
      this.startCountdown();
    }
  }

  /** Start a race: the presentation first, then the lights. */
  private startCountdown() {
    window.clearInterval(this.timer);
    window.clearTimeout(this.introTimer);
    // a phone left since the last race: back to a kart each
    if (this.teamRace && this.humans.length < 2) this.teamRace = false;
    this.sendRoles();
    this.setPhase("intro");
    this.changed();
    this.introTimer = window.setTimeout(() => this.beginCountdown(), INTRO_SECONDS * 1000);
  }

  /** Skip the presentation (from a phone or the screen). */
  skipIntro() {
    if (this.phase !== "intro") return;
    window.clearTimeout(this.introTimer);
    this.beginCountdown();
  }

  private beginCountdown() {
    window.clearInterval(this.timer);
    this.countdown = COUNTDOWN_FROM;
    this.setPhase("countdown", this.countdown);
    this.changed();
    this.timer = window.setInterval(() => {
      this.countdown -= 1;
      if (this.countdown > 0) {
        this.phase = "countdown";
        this.broadcast({ t: "phase", phase: "countdown", n: this.countdown });
      } else {
        window.clearInterval(this.timer);
        this.setPhase("race");
      }
      this.changed();
    }, 1000);
  }

  /** The screen calls this when the race is over. */
  finishRace(results: { id: number; place: number; time: string; bot: boolean }[]) {
    if (this.phase !== "race") return;
    const vsBot = results.some((r) => r.bot);
    const winner = results.find((r) => r.place === 1);
    if (this.gp && winner) this.gp.wins[winner.id]++;
    for (const r of results) {
      for (const pl of this.phonesOf(r.id)) {
        if (r.bot) continue;
        const gp: GpInfo | undefined = this.gp
          ? {
              race: this.gp.race + 1,
              of: TRACKS.length,
              mine: this.gp.wins[r.id],
              theirs: this.gp.wins[1 - r.id],
              done: this.gp.race === TRACKS.length - 1,
            }
          : undefined;
        this.send(pl, {
          t: "result",
          place: r.place,
          of: results.length,
          time: r.time,
          vsBot,
          gp,
        });
      }
    }
    this.setPhase("results");
    this.changed();
  }

  /** Rivincita: same track again; in a Gran Premio, the next track (or a new Gran Premio). */
  rematch() {
    if (this.phase !== "results") return;
    if (this.gp) {
      if (this.gp.race < TRACKS.length - 1) this.gp.race++;
      else this.gp = { race: 0, wins: [0, 0] };
      this.trackId = TRACKS[this.gp.race].id;
    }
    this.startCountdown();
  }

  backToLobby() {
    window.clearInterval(this.timer);
    window.clearTimeout(this.introTimer);
    this.countdown = 0;
    this.gp = null;
    this.teamRace = false;
    this.sendRoles();
    this.trackId = this.selection === GP_ID ? TRACKS[0].id : this.selection;
    for (const pl of this.players) {
      if (pl) {
        pl.ready = false;
        this.send(pl, { t: "ready", v: false });
      }
    }
    this.setPhase("lobby");
    this.announceLobby();
    this.changed();
  }
}
