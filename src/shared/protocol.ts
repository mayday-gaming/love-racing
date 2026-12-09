// Messages exchanged between the phones (controllers) and the screen (host).
// The screen owns all game state; phones only send input and show status.

export const MAX_PLAYERS = 2;

/** duel: one kart each. team (Double Dash): both phones drive one kart together. */
export type Mode = "duel" | "team";
export type Role = "solo" | "driver" | "navigator";

export type Phase = "lobby" | "intro" | "countdown" | "race" | "results";

/** Length of the pre-race presentation (flyover + drivers + swoop), seconds. */
export const INTRO_SECONDS = 9;

export const BOT_NAME = "Cupido";

/** Controller → screen */
export type ToScreen =
  | { t: "hello"; name: string; token?: string; look?: unknown }
  | { t: "look"; look: unknown }
  | { t: "input"; s: number; g: 0 | 1; b: 0 | 1; d?: 0 | 1 } // steer -1..1, gas, brake, drift
  | { t: "ready"; v: boolean }
  | { t: "ping"; ts: number }
  | { t: "rtt"; ms: number }
  | { t: "rematch" }
  | { t: "use" }
  | { t: "skip" }
  /** choose a track by id, or "next" to cycle */
  | { t: "pick"; track: string }
  /** lobby: race each other, or share one kart against the bot */
  | { t: "mode"; mode: Mode }
  /** Double Dash: swap driver and navigator */
  | { t: "swap" };

/** Screen → controller */
export type ToController =
  | { t: "welcome"; p: number; name: string; token: string; phase: Phase; ready: boolean }
  | { t: "error"; code: "room_full" }
  | { t: "pong"; ts: number }
  | { t: "phase"; phase: Phase; n?: number }
  | { t: "ready"; v: boolean }
  /** how many phones are connected (1 → the ready button offers a race against the bot) */
  | { t: "lobby"; humans: number; track: string; trackName: string; mode: Mode }
  /** what this phone does in the race: its own kart, or one seat of a shared kart */
  | { t: "role"; role: Role; mate?: string }
  /** live race info for the phone's top bar */
  | { t: "hud"; place: number; lap: number; laps: number }
  | { t: "result"; place: number; of: number; time: string; vsBot: boolean; gp?: GpInfo }
  /** item slot for the "Usa" button */
  | { t: "item"; icon: string | null; name: string | null; rolling: boolean }
  | { t: "hit" };

/** Gran Premio progress for one phone: race n of `of`, race wins so far. */
export interface GpInfo {
  race: number;
  of: number;
  mine: number;
  theirs: number;
  done: boolean;
}

/** In the track picker, this id means "all the tracks, one after another". */
export const GP_ID = "gp";
export const GP_NAME = "Gran Premio";

export const PLAYER_COLORS = ["#FF4F7B", "#2FD3C5"] as const;

/** Room codes avoid look-alike characters (0/O, 1/I/L). */
const CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const CODE_LENGTH = 4;

export function randomCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join("");
}

export function normalizeCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, CODE_LENGTH);
}

export function isValidCode(code: string): boolean {
  return code.length === CODE_LENGTH && [...code].every((c) => CODE_ALPHABET.includes(c));
}

export function cleanName(raw: string): string {
  return raw.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 14);
}

export function randomToken(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(12)), (b) => b.toString(16).padStart(2, "0")).join("");
}

export function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}
