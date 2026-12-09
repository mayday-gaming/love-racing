// Room state held by the screen: player slots, readiness, phases.

import type { Conn, Host } from "../shared/transport";
import type { Participant } from "../game/sim/race";
import { CUPIDO_LOOK, sanitizeLook, type Look } from "../shared/look";
import { CUPS, TRACKS } from "../game/sim/tracks";
import { effectiveKind, initialMenu, nav, pageLabel, type Kind, type MenuPage, type MenuState, type NavKey } from "./menu";
import {
  BOT_NAME,
  MAX_PLAYERS,
  PLAYER_COLORS,
  clamp,
  cleanName,
  randomToken,
  INTRO_SECONDS,
  type GpInfo,
  type PauseCmd,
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

  /** the lobby menu: page, cursor and the settings chosen so far */
  menu: MenuState = initialMenu();
  /** the track of the race being run (changes along a Gran Premio) */
  trackId = TRACKS[0].id;
  /** the kind of the race being run (Double Dash falls back to a race with one phone) */
  kind: Kind = "race";
  /** paused mid-race (from a phone or Esc on the PC) */
  paused = false;
  private pauseListeners: ((cmd: PauseCmd) => void)[] = [];
  /** the race running now is a Double Dash one */
  teamRace = false;
  /** Double Dash: the slot whose phone drives (the other is the navigator) */
  teamDriver = 0;
  private swapAt = 0;
  private swapListeners: (() => void)[] = [];

  /** the Gran Premio under way: which race (0-based) and race wins per slot */
  gp: { race: number; wins: number[] } | null = null;

  /** A key from the PC (keyboard, mouse) or from a phone used as a remote. */
  navigate(key: NavKey, from: PlayerState | null = null) {
    if (this.phase !== "lobby") return;
    const before = this.menu.page;
    const { state, action } = nav(this.menu, key, this.humans.length, !!from);
    this.menu = state;
    if (before === "grid" && state.page !== "grid") this.clearReady();
    if (action === "ready" && from) {
      from.ready = !from.ready;
      this.send(from, { t: "ready", v: from.ready });
      this.maybeStart();
    } else if (action === "start" && this.humans.length) {
      for (const pl of this.humans) pl.ready = true;
      this.maybeStart();
    }
    this.announceLobby();
    this.changed();
  }

  /** Jump the menu somewhere (mouse clicks on the screen). */
  setMenu(page: MenuPage, cursor: number) {
    if (this.phase !== "lobby") return;
    if (this.menu.page === "grid" && page !== "grid") this.clearReady();
    this.menu = { ...this.menu, page, cursor };
    if (page === "track") {
      const s = this.menu.settings;
      if (s.kind === "gp" && CUPS[cursor]) this.menu.settings = { ...s, cup: cursor };
      else if (s.kind !== "gp" && TRACKS[cursor]) this.menu.settings = { ...s, track: TRACKS[cursor].id };
    }
    this.announceLobby();
    this.changed();
  }

  private clearReady() {
    for (const pl of this.players) {
      if (pl?.ready) {
        pl.ready = false;
        this.send(pl, { t: "ready", v: false });
      }
    }
  }

  onPause(cb: (cmd: PauseCmd) => void) {
    this.pauseListeners.push(cb);
  }

  /** Pause menu: pause/resume, restart the race, or quit to the menu. */
  pause(cmd: PauseCmd) {
    if (this.phase !== "race" && !(cmd === "quit" && this.phase !== "lobby")) return;
    if (cmd === "toggle") cmd = this.paused ? "resume" : "pause";
    if (cmd === "pause" && this.paused) return;
    if (cmd === "resume" && !this.paused) return;
    this.paused = cmd === "pause";
    this.broadcast({ t: "paused", v: this.paused });
    this.pauseListeners.forEach((cb) => cb(cmd));
    if (cmd === "restart") this.startCountdown();
    if (cmd === "quit") this.backToLobby();
    this.changed();
  }

  /** Last race of the Gran Premio already run? */
  get gpDone(): boolean {
    return !!this.gp && this.gp.race === this.gpTracks.length - 1 && this.phase === "results";
  }

  /** the tracks of the cup being raced */
  get gpTracks(): string[] {
    return CUPS[this.menu.settings.cup]?.tracks ?? CUPS[0].tracks;
  }

  private announceLobby() {
    this.broadcast({
      t: "lobby",
      humans: this.humans.length,
      page: this.menu.page,
      label: pageLabel(this.menu.page),
    });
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

  /**
   * Who races: connected phones, and Cupido the bot in any empty seat.
   * Double Dash puts both phones on one kart; the time trial has no bot.
   * `kind` defaults to the race being run (the menu passes its choice for the preview).
   */
  participants(kind: Kind = this.kind): Participant[] {
    const both = this.players[0]?.conn && this.players[1]?.conn;
    const team =
      kind === "team" && both
        ? { driver: this.players[this.teamDriver]!, navigator: this.players[1 - this.teamDriver]! }
        : null;
    if (kind === "trial") {
      return this.players.flatMap((pl, p) =>
        pl?.conn ? [{ id: p, name: pl.name, color: PLAYER_COLORS[p], bot: false, look: pl.look }] : [],
      );
    }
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
        case "nav":
          if (["up", "down", "left", "right", "ok", "back"].includes(msg.key)) this.navigate(msg.key, player);
          return;
        case "pause":
          if (["toggle", "resume", "restart", "quit"].includes(msg.cmd)) this.pause(msg.cmd);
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
    if (this.phase === "lobby" && this.menu.page === "grid" && this.allReady) {
      const s = this.menu.settings;
      this.kind = effectiveKind(s.kind, this.humans.length);
      this.teamRace = this.kind === "team";
      this.teamDriver = 0;
      this.gp = this.kind === "gp" ? { race: 0, wins: [0, 0] } : null;
      this.trackId = this.gp ? this.gpTracks[0] : this.kind === "battle" ? "arena" : s.track;
      this.startCountdown();
    }
  }

  /** Start a race: the presentation first, then the lights. */
  private startCountdown() {
    window.clearInterval(this.timer);
    window.clearTimeout(this.introTimer);
    if (this.paused) {
      this.paused = false;
      this.broadcast({ t: "paused", v: false });
    }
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
              of: this.gpTracks.length,
              mine: this.gp.wins[r.id],
              theirs: this.gp.wins[1 - r.id],
              done: this.gp.race === this.gpTracks.length - 1,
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
      if (this.gp.race < this.gpTracks.length - 1) this.gp.race++;
      else this.gp = { race: 0, wins: [0, 0] };
      this.trackId = this.gpTracks[this.gp.race];
    }
    this.startCountdown();
  }

  backToLobby() {
    window.clearInterval(this.timer);
    window.clearTimeout(this.introTimer);
    this.countdown = 0;
    this.gp = null;
    this.teamRace = false;
    this.paused = false;
    this.broadcast({ t: "paused", v: false });
    this.sendRoles();
    this.menu = { ...this.menu, page: "grid", cursor: 0 };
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
