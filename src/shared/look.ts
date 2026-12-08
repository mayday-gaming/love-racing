// What a driver looks like. Chosen on the phone, rendered on the screen.

export const HAIR_STYLES = [
  { id: "short", label: "Corti" },
  { id: "quiff", label: "Ciuffo" },
  { id: "long", label: "Lunghi" },
  { id: "ponytail", label: "Coda" },
  { id: "bun", label: "Chignon" },
  { id: "curly", label: "Ricci" },
  { id: "buzz", label: "Rasati" },
] as const;

export const HAIR_COLORS = ["#1f1a1c", "#4a2f24", "#7a4b2a", "#c98d4b", "#e8c36a", "#b8462e", "#9a9aa6", "#ff7fa8"] as const;

export const SKIN_TONES = ["#ffe0c8", "#f6c9a4", "#e0a87e", "#b97b52", "#8a5638", "#5e3a26"] as const;

export const GLASSES = [
  { id: "none", label: "Nessuno" },
  { id: "round", label: "Tondi" },
  { id: "square", label: "Squadrati" },
  { id: "sun", label: "Da sole" },
] as const;

export const BEARDS = [
  { id: "none", label: "Nessuna" },
  { id: "stubble", label: "Accenno" },
  { id: "full", label: "Folta" },
] as const;

/** Kenney Car Kit karts: id → main body colour (for the swatch). */
export const KARTS = [
  { id: "oodi", color: "#c0609f", label: "rosa" },
  { id: "oopi", color: "#3f9a80", label: "smeraldo" },
  { id: "oobi", color: "#8a6ad8", label: "lavanda" },
  { id: "ooli", color: "#b98030", label: "senape" },
  { id: "oozi", color: "#d99a7e", label: "pesca" },
] as const;

export type KartId = (typeof KARTS)[number]["id"];

export const OUTFIT_COLORS = ["#ff4f7b", "#2fd3c5", "#ffc93c", "#7b6cff", "#3f8cff", "#43c46e", "#ff8a3c", "#f6efe6", "#2a2638"] as const;

export type HairStyle = (typeof HAIR_STYLES)[number]["id"];
export type Glasses = (typeof GLASSES)[number]["id"];
export type Beard = (typeof BEARDS)[number]["id"];

export interface Look {
  hair: HairStyle;
  hairColor: string;
  skin: string;
  glasses: Glasses;
  beard: Beard;
  suit: string;
  kart: KartId;
  /** only Cupido has wings */
  wings?: boolean;
}

export function defaultLook(slot: number): Look {
  return {
    hair: slot === 0 ? "short" : "long",
    hairColor: HAIR_COLORS[1],
    skin: SKIN_TONES[1],
    glasses: "none",
    beard: "none",
    suit: OUTFIT_COLORS[7],
    kart: slot === 0 ? "oodi" : "oopi",
  };
}

export const CUPIDO_LOOK: Look = {
  hair: "curly",
  hairColor: "#e8c36a",
  skin: "#ffe0c8",
  glasses: "none",
  beard: "none",
  suit: "#f6efe6",
  kart: "oobi",
  wings: true,
};

const pick = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T =>
  allowed.includes(v as T) ? (v as T) : fallback;

/** Accept only known values, so a phone can't send anything odd to the screen. */
export function sanitizeLook(raw: unknown, slot: number): Look {
  const d = defaultLook(slot);
  if (!raw || typeof raw !== "object") return d;
  const r = raw as Record<string, unknown>;
  return {
    hair: pick(r.hair, HAIR_STYLES.map((h) => h.id), d.hair),
    hairColor: pick(r.hairColor, HAIR_COLORS, d.hairColor),
    skin: pick(r.skin, SKIN_TONES, d.skin),
    glasses: pick(r.glasses, GLASSES.map((g) => g.id), d.glasses),
    beard: pick(r.beard, BEARDS.map((b) => b.id), d.beard),
    suit: pick(r.suit, OUTFIT_COLORS, d.suit),
    kart: pick(r.kart, KARTS.map((k) => k.id), d.kart),
  };
}
