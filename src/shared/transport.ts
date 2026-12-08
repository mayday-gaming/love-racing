// Transport layer: the screen hosts a room, phones connect to it.
//
// - "peer"  (default): WebRTC data channels via PeerJS. The public PeerJS
//   broker is only used for the initial handshake; game traffic goes
//   directly between phone and PC on the local network.
// - "local" (?net=local): BroadcastChannel between tabs of the same browser.
//   Handy for development on a single PC and for automated tests.

import Peer, { type DataConnection } from "peerjs";

export interface Conn {
  send(msg: unknown): void;
  close(): void;
  onMessage(cb: (msg: unknown) => void): void;
  onClose(cb: () => void): void;
}

export interface Host {
  code: string;
  onConnection(cb: (conn: Conn) => void): void;
  destroy(): void;
}

export class RoomTakenError extends Error {}
export class RoomNotFoundError extends Error {}

const PEER_PREFIX = "love-racing-v1-";

export type NetMode = "peer" | "local";

export function netMode(): NetMode {
  return new URLSearchParams(location.search).get("net") === "local" ? "local" : "peer";
}

// --- small event helper ------------------------------------------------------

class BaseConn implements Conn {
  private msgCbs: ((m: unknown) => void)[] = [];
  private closeCbs: (() => void)[] = [];
  protected closed = false;
  constructor(private sendImpl: (m: unknown) => void, private closeImpl: () => void) {}
  send(m: unknown) {
    if (!this.closed) this.sendImpl(m);
  }
  close() {
    if (this.closed) return;
    this.closeImpl();
    this.emitClose();
  }
  onMessage(cb: (m: unknown) => void) {
    this.msgCbs.push(cb);
  }
  onClose(cb: () => void) {
    this.closeCbs.push(cb);
  }
  emitMessage(m: unknown) {
    if (!this.closed) this.msgCbs.forEach((cb) => cb(m));
  }
  emitClose() {
    if (this.closed) return;
    this.closed = true;
    this.closeCbs.forEach((cb) => cb());
  }
}

// --- PeerJS --------------------------------------------------------------------

function wrapData(dc: DataConnection): BaseConn {
  const conn = new BaseConn(
    (m) => dc.send(m),
    () => dc.close(),
  );
  dc.on("data", (d) => conn.emitMessage(d));
  dc.on("close", () => conn.emitClose());
  dc.on("error", () => conn.emitClose());
  return conn;
}

function peerHost(code: string): Promise<Host> {
  return new Promise((resolve, reject) => {
    const peer = new Peer(PEER_PREFIX + code.toLowerCase(), { debug: 1 });
    let cb: (c: Conn) => void = () => {};
    let opened = false;
    peer.on("open", () => {
      opened = true;
      resolve({
        code,
        onConnection: (f) => (cb = f),
        destroy: () => peer.destroy(),
      });
    });
    peer.on("connection", (dc) => {
      dc.on("open", () => cb(wrapData(dc)));
    });
    // Losing the broker does not drop existing data channels; just re-register.
    peer.on("disconnected", () => {
      if (opened && !peer.destroyed) setTimeout(() => peer.reconnect(), 1000);
    });
    peer.on("error", (err) => {
      if (opened) return;
      peer.destroy();
      reject(err.type === "unavailable-id" ? new RoomTakenError(code) : err);
    });
  });
}

function peerConnect(code: string, timeoutMs: number): Promise<Conn> {
  return new Promise((resolve, reject) => {
    const peer = new Peer({ debug: 1 });
    const timer = setTimeout(() => {
      peer.destroy();
      reject(new Error("timeout"));
    }, timeoutMs);
    const fail = (e: Error) => {
      clearTimeout(timer);
      peer.destroy();
      reject(e);
    };
    peer.on("error", (err) => fail(err.type === "peer-unavailable" ? new RoomNotFoundError(code) : err));
    peer.on("open", () => {
      const dc = peer.connect(PEER_PREFIX + code.toLowerCase(), { serialization: "json", reliable: true });
      dc.on("open", () => {
        clearTimeout(timer);
        const conn = wrapData(dc);
        conn.onClose(() => peer.destroy());
        resolve(conn);
      });
    });
  });
}

// --- BroadcastChannel (local dev) ---------------------------------------------

type LocalFrame =
  | { k: "connect"; room: string; from: string }
  | { k: "accept"; to: string; from: string }
  | { k: "reject"; to: string }
  | { k: "data"; to: string; from: string; m: unknown }
  | { k: "close"; to: string; from: string }
  | { k: "probe"; room: string; from: string }
  | { k: "taken"; to: string };

const CHANNEL = "love-racing-local";

function localHost(code: string): Promise<Host> {
  return new Promise((resolve, reject) => {
    const bc = new BroadcastChannel(CHANNEL);
    const me = "host-" + Math.random().toString(36).slice(2);
    const conns = new Map<string, BaseConn>();
    let cb: (c: Conn) => void = () => {};
    let live = false;

    bc.onmessage = (e: MessageEvent<LocalFrame>) => {
      const f = e.data;
      if (f.k === "taken" && f.to === me && !live) {
        bc.close();
        reject(new RoomTakenError(code));
      } else if (f.k === "probe" && f.room === code && live && f.from !== me) {
        bc.postMessage({ k: "taken", to: f.from } satisfies LocalFrame);
      } else if (f.k === "connect" && f.room === code && live) {
        const peerId = f.from;
        const conn = new BaseConn(
          (m) => bc.postMessage({ k: "data", to: peerId, from: me, m } satisfies LocalFrame),
          () => bc.postMessage({ k: "close", to: peerId, from: me } satisfies LocalFrame),
        );
        conns.set(peerId, conn);
        bc.postMessage({ k: "accept", to: peerId, from: me } satisfies LocalFrame);
        cb(conn);
      } else if (f.k === "data" && f.to === me) {
        conns.get(f.from)?.emitMessage(f.m);
      } else if (f.k === "close" && f.to === me) {
        conns.get(f.from)?.emitClose();
        conns.delete(f.from);
      }
    };
    // Make sure no other tab already hosts this code.
    bc.postMessage({ k: "probe", room: code, from: me } satisfies LocalFrame);
    setTimeout(() => {
      live = true;
      resolve({
        code,
        onConnection: (f) => (cb = f),
        destroy: () => {
          conns.forEach((c) => c.close());
          bc.close();
        },
      });
    }, 150);
  });
}

function localConnect(code: string, timeoutMs: number): Promise<Conn> {
  return new Promise((resolve, reject) => {
    const bc = new BroadcastChannel(CHANNEL);
    const me = "ctrl-" + Math.random().toString(36).slice(2);
    let conn: BaseConn | null = null;
    let hostId = "";
    const timer = setTimeout(() => {
      bc.close();
      reject(new RoomNotFoundError(code));
    }, Math.min(timeoutMs, 1500));
    bc.onmessage = (e: MessageEvent<LocalFrame>) => {
      const f = e.data;
      if (f.k === "accept" && f.to === me && !conn) {
        clearTimeout(timer);
        hostId = f.from;
        conn = new BaseConn(
          (m) => bc.postMessage({ k: "data", to: hostId, from: me, m } satisfies LocalFrame),
          () => {
            bc.postMessage({ k: "close", to: hostId, from: me } satisfies LocalFrame);
            bc.close();
          },
        );
        resolve(conn);
      } else if (f.k === "data" && f.to === me && f.from === hostId) {
        conn?.emitMessage(f.m);
      } else if (f.k === "close" && f.to === me && f.from === hostId) {
        conn?.emitClose();
        bc.close();
      }
    };
    bc.postMessage({ k: "connect", room: code, from: me } satisfies LocalFrame);
  });
}

// --- public API ----------------------------------------------------------------

export function hostRoom(code: string): Promise<Host> {
  return netMode() === "local" ? localHost(code) : peerHost(code);
}

export function joinRoom(code: string, timeoutMs = 10000): Promise<Conn> {
  return netMode() === "local" ? localConnect(code, timeoutMs) : peerConnect(code, timeoutMs);
}
