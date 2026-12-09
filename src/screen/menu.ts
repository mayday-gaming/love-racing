// The lobby menu as pure state: pages, cursor, race settings. The screen,
// the keyboard and the phones (as remotes) all send the same keys here.

import type { Cc } from "../game/sim/race";
import { CUPS, TRACKS } from "../game/sim/tracks";

export type Kind = "race" | "gp" | "team" | "trial" | "battle";
export type MenuPage = "title" | "mode" | "track" | "options" | "grid" | "records";
export type NavKey = "up" | "down" | "left" | "right" | "ok" | "back";

export interface Settings {
  kind: Kind;
  track: string;
  cc: Cc;
  laps: number;
  items: boolean;
  /** Gran Premio: which cup */
  cup: number;
}

export interface MenuState {
  page: MenuPage;
  cursor: number;
  settings: Settings;
}

export const KINDS: { kind: Kind; name: string; blurb: string; minHumans: number }[] = [
  { kind: "race", name: "Gara singola", blurb: "Un circuito, un kart a testa. Se sei da solo corri contro Cupido.", minHumans: 1 },
  { kind: "gp", name: "Gran Premio", blurb: "Una coppa da tre circuiti: vince chi porta a casa più gare.", minHumans: 1 },
  { kind: "team", name: "Double Dash", blurb: "Un kart in due contro Cupido: uno guida, l'altro spara e fa i trick.", minHumans: 2 },
  { kind: "trial", name: "Prova a tempo", blurb: "Niente oggetti né bot: sfida il fantasma del giro più veloce.", minHumans: 1 },
  { kind: "battle", name: "Battaglia", blurb: "Tre palloncini a testa nell'arena: resta in gara chi ne ha ancora.", minHumans: 1 },
];

export const CCS: Cc[] = [100, 150, 200];
export const MAX_LAPS = 5;

/** Rows on the options page for a kind. */
export function optionRows(kind: Kind): ("cc" | "laps" | "items" | "go")[] {
  if (kind === "battle") return ["cc", "go"];
  if (kind === "trial") return ["cc", "laps", "go"];
  return ["cc", "laps", "items", "go"];
}

export function initialMenu(): MenuState {
  return { page: "title", cursor: 0, settings: { kind: "race", track: TRACKS[0].id, cc: 150, laps: 3, items: true, cup: 0 } };
}

/** What the race will really be with the phones connected now. */
export function effectiveKind(kind: Kind, humans: number): Kind {
  return kind === "team" && humans < 2 ? "race" : kind;
}

export type NavResult = { state: MenuState; action?: "ready" | "start" };

const wrap = (i: number, n: number) => ((i % n) + n) % n;

/**
 * Apply a key. `fromPhone` is true when a phone pressed it: OK on the grid
 * toggles that phone's ready flag, while Enter on the PC starts the race.
 */
export function nav(m: MenuState, key: NavKey, humans: number, fromPhone: boolean): NavResult {
  const s = { ...m.settings };
  const go = (page: MenuPage, cursor = 0): NavResult => ({ state: { page, cursor, settings: s } });
  const move = (n: number): NavResult => {
    const d = key === "up" || key === "left" ? -1 : key === "down" || key === "right" ? 1 : 0;
    return { state: { ...m, settings: s, cursor: wrap(m.cursor + d, n) } };
  };

  switch (m.page) {
    case "title":
      if (key === "ok") return m.cursor === 1 ? go("records") : go("mode", KINDS.findIndex((k) => k.kind === s.kind));
      return move(2);

    case "records":
      if (key === "ok" || key === "back") return go("title", 1);
      return { state: m };

    case "mode": {
      if (key === "back") return go("title");
      if (key === "ok") {
        const k = KINDS[m.cursor];
        if (humans < k.minHumans) return { state: m };
        s.kind = k.kind;
        if (s.kind === "battle") s.track = "arena";
        else if (s.track === "arena") s.track = TRACKS[0].id;
        if (s.kind === "battle") return go("options");
        if (s.kind === "gp") return go("track", s.cup);
        return go("track", Math.max(0, TRACKS.findIndex((t) => t.id === s.track)));
      }
      return move(KINDS.length);
    }

    case "track":
      if (key === "back") return go("mode", KINDS.findIndex((k) => k.kind === s.kind));
      if (s.kind === "gp") {
        // the track page lists the cups
        if (key === "ok") {
          s.cup = m.cursor;
          return go("options");
        }
        const r = move(CUPS.length);
        r.state.settings.cup = r.state.cursor;
        return r;
      }
      if (key === "ok") {
        s.track = TRACKS[m.cursor].id;
        return go("options");
      }
      {
        const r = move(TRACKS.length);
        r.state.settings.track = TRACKS[r.state.cursor].id; // preview follows the cursor
        return r;
      }

    case "options": {
      const rows = optionRows(s.kind);
      if (key === "back") {
        if (s.kind === "battle") return go("mode", KINDS.findIndex((k) => k.kind === s.kind));
        if (s.kind === "gp") return go("track", s.cup);
        return go("track", Math.max(0, TRACKS.findIndex((t) => t.id === s.track)));
      }
      const row = rows[Math.min(m.cursor, rows.length - 1)];
      if (key === "up" || key === "down") {
        return { state: { ...m, settings: s, cursor: wrap(m.cursor + (key === "down" ? 1 : -1), rows.length) } };
      }
      if (key === "ok") {
        if (row === "go") return go("grid");
        return { state: { ...m, settings: s, cursor: rows.length - 1 } };
      }
      const d = key === "right" ? 1 : -1;
      if (row === "cc") s.cc = CCS[wrap(CCS.indexOf(s.cc) + d, CCS.length)];
      if (row === "laps") s.laps = wrap(s.laps - 1 + d, MAX_LAPS) + 1;
      if (row === "items") s.items = !s.items;
      return { state: { ...m, settings: s } };
    }

    case "grid":
      if (key === "back") return go("options", optionRows(s.kind).length - 1);
      if (key === "ok") return { state: m, action: fromPhone ? "ready" : "start" };
      return { state: m };
  }
}

/** Short label for the phones' remote: where we are in the menu. */
export function pageLabel(page: MenuPage): string {
  return {
    title: "Menù principale",
    mode: "Scegli la modalità",
    track: "Scegli il circuito",
    options: "Opzioni di gara",
    grid: "In griglia",
    records: "Albo d'oro",
  }[page];
}
