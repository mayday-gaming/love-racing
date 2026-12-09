// Saved rivalry between the people who race on this PC: wins, head-to-head
// score, Gran Premio cups, lap records, and a few playful titles.
// Lives in localStorage on the screen; phones keep nothing.

export interface PlayerStats {
  name: string;
  races: number;
  wins: number;
  cups: number;
  /** best lap per track id, ms */
  best: Record<string, number>;
}

export interface Duel {
  a: string;
  b: string;
  aWins: number;
  bWins: number;
}

export interface RivalryData {
  players: Record<string, PlayerStats>;
  duels: Record<string, Duel>;
  /** lap record per track id */
  records: Record<string, { name: string; time: number }>;
}

export interface RaceOutcome {
  trackId: string;
  /** in finishing order; bots are ignored for stats but count for places */
  results: { name: string; bot: boolean; place: number; best: number | null }[];
}

export interface RaceNews {
  /** humans who set a new track lap record */
  records: string[];
  /** humans who beat their own best lap on this track */
  personal: string[];
}

const TRACK_TITLES: Record<string, string> = {
  scanno: "Fulmine di Scanno",
  lochness: "Mostro di Loch Ness",
  skye: "Highlander di Skye",
  tobermory: "Capitano di Tobermory",
  lesina: "Anguilla di Lesina",
  rovaniemi: "Renna di Rovaniemi",
};

const key = (name: string) => name.trim().toLowerCase();

export function emptyRivalry(): RivalryData {
  return { players: {}, duels: {}, records: {} };
}

function player(d: RivalryData, name: string): PlayerStats {
  const k = key(name);
  d.players[k] ??= { name, races: 0, wins: 0, cups: 0, best: {} };
  d.players[k].name = name; // keep the latest spelling
  return d.players[k];
}

function duelKey(x: string, y: string) {
  return [key(x), key(y)].sort().join("|");
}

/** Head-to-head between two names (created on first race). */
export function duelOf(d: RivalryData, x: string, y: string): { mine: number; theirs: number } {
  const duel = d.duels[duelKey(x, y)];
  if (!duel) return { mine: 0, theirs: 0 };
  return key(duel.a) === key(x) ? { mine: duel.aWins, theirs: duel.bWins } : { mine: duel.bWins, theirs: duel.aWins };
}

/** Record one race. Returns what's worth celebrating. */
export function recordRace(d: RivalryData, o: RaceOutcome, countWins = true): RaceNews {
  const news: RaceNews = { records: [], personal: [] };
  const humans = o.results.filter((r) => !r.bot && r.name.trim());
  for (const r of humans) {
    const p = player(d, r.name);
    if (countWins) {
      p.races++;
      if (r.place === 1) p.wins++;
    }
    if (r.best !== null) {
      const prev = p.best[o.trackId];
      if (prev === undefined || r.best < prev) {
        if (prev !== undefined) news.personal.push(r.name);
        p.best[o.trackId] = r.best;
      }
      const rec = d.records[o.trackId];
      if (!rec || r.best < rec.time) {
        d.records[o.trackId] = { name: r.name, time: r.best };
        if (rec) news.records.push(r.name);
      }
    }
  }
  // head-to-head: every pair of humans, whoever finished ahead
  for (let i = 0; countWins && i < humans.length; i++) {
    for (let j = i + 1; j < humans.length; j++) {
      const [x, y] = [humans[i], humans[j]];
      if (key(x.name) === key(y.name)) continue;
      const k = duelKey(x.name, y.name);
      const duel = (d.duels[k] ??= { a: x.name, b: y.name, aWins: 0, bWins: 0 });
      const winner = x.place < y.place ? x : y;
      if (key(winner.name) === key(duel.a)) duel.aWins++;
      else duel.bWins++;
    }
  }
  return news;
}

export function recordCup(d: RivalryData, name: string) {
  if (name.trim()) player(d, name).cups++;
}

/** Playful titles for a driver: lap records held, cups, who leads the duel. */
export function titlesFor(d: RivalryData, name: string, rival?: string): string[] {
  const out: string[] = [];
  const p = d.players[key(name)];
  if (!p) return out;
  if (rival) {
    const { mine, theirs } = duelOf(d, name, rival);
    if (mine > theirs && mine + theirs >= 3) out.push("Asso del volante");
  }
  if (p.cups > 0) out.push(p.cups === 1 ? "1 coppa" : `${p.cups} coppe`);
  for (const [track, rec] of Object.entries(d.records)) {
    if (key(rec.name) === key(name) && TRACK_TITLES[track]) out.push(TRACK_TITLES[track]);
  }
  return out;
}

const STORE_KEY = "love-racing:rivalry";

export function loadRivalry(): RivalryData {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) {
      const d = JSON.parse(raw) as RivalryData;
      if (d && typeof d === "object" && d.players && d.duels && d.records) return d;
    }
  } catch {
    // storage blocked or corrupted: start fresh
  }
  return emptyRivalry();
}

export function saveRivalry(d: RivalryData) {
  try {
    localStorage.setItem(STORE_KEY, JSON.stringify(d));
  } catch {
    // private mode: the rivalry lasts this session only
  }
}
