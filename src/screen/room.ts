// Room state held by the screen: player slots, readiness, phases.

import type { Conn, Host } from "../shared/transport";
import {
  MAX_PLAYERS,
  clamp,
  cleanName,
  randomToken,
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
  rtt: number | null;
  lastSeen: number;
}

/** A phone that stops talking for this long is shown as disconnected. */
const STALE_MS = 4000;
const COUNTDOWN_FROM = 3;

export class GameRoom {
  players: (PlayerState | null)[] = Array(MAX_PLAYERS).fill(null);
  phase: Phase = "lobby";
  countdown = 0;
  private timer: number | undefined;
  private listeners: (() => void)[] = [];

  constructor(host: Host) {
    host.onConnection((conn) => this.accept(conn));
    window.setInterval(() => this.reapStale(), 1000);
  }

  onChange(cb: () => void) {
    this.listeners.push(cb);
  }

  private changed() {
    this.listeners.forEach((cb) => cb());
  }

  private send(pl: PlayerState, msg: ToController) {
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
        player = this.claimSlot(conn, msg.name, msg.token);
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
      }
      this.changed();
    });

    conn.onClose(() => {
      if (player && player.conn === conn) this.disconnect(player);
    });
  }

  private claimSlot(conn: Conn, rawName: string, token?: string): PlayerState | null {
    let slot = token ? this.players.find((pl) => pl?.token === token) ?? null : null;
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
    if (!rejoin) slot.ready = false;

    this.send(slot, {
      t: "welcome",
      p: slot.p,
      name: slot.name,
      token: slot.token,
      phase: this.phase,
      ready: slot.ready,
    });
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
      rtt: null,
      lastSeen: 0,
    };
  }

  private disconnect(pl: PlayerState) {
    pl.conn = null;
    pl.steer = 0;
    pl.gas = pl.brake = false;
    pl.rtt = null;
    if (this.phase === "countdown") this.abortCountdown();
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

  get bothReady(): boolean {
    return this.players.every((pl) => pl?.conn && pl.ready);
  }

  private maybeStart() {
    if (this.phase !== "lobby" || !this.bothReady) return;
    this.phase = "countdown";
    this.countdown = COUNTDOWN_FROM;
    this.broadcast({ t: "phase", phase: "countdown", n: this.countdown });
    this.changed();
    this.timer = window.setInterval(() => {
      this.countdown -= 1;
      if (this.countdown > 0) {
        this.broadcast({ t: "phase", phase: "countdown", n: this.countdown });
      } else {
        window.clearInterval(this.timer);
        this.phase = "race";
        this.broadcast({ t: "phase", phase: "race" });
      }
      this.changed();
    }, 1000);
  }

  private abortCountdown() {
    window.clearInterval(this.timer);
    this.backToLobby();
  }

  backToLobby() {
    window.clearInterval(this.timer);
    this.phase = "lobby";
    this.countdown = 0;
    for (const pl of this.players) {
      if (pl) {
        pl.ready = false;
        this.send(pl, { t: "ready", v: false });
      }
    }
    this.broadcast({ t: "phase", phase: "lobby" });
    this.changed();
  }
}
