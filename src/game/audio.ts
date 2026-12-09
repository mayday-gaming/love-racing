// All sound is synthesised with the Web Audio API: no audio files to load.
// Browsers only allow audio after a click on the page, so the screen shows
// toggles and calls `unlock()` from a click.
//
// Music is generated: every race gets a new song (progressions, key, tempo,
// melody, drum style), with a verse/chorus structure, drum fills, and a lift
// on the final lap.

type Mood = "lobby" | "race";

interface Bar {
  root: number; // semitones from the key's tonic
  minor: boolean;
}

interface Note {
  n: number; // semitones from tonic (melody octave)
  len: number; // in 16th steps
}

interface Section {
  bars: Bar[];
  /** 16 steps per bar; a note starts at its step */
  melody: (Note | null)[];
}

interface Song {
  mood: Mood;
  bpm: number;
  key: number; // semitones from A
  form: Section[];
  drums: "four" | "drive" | "half";
  bass: "octave" | "gallop" | "offbeat";
  steps: number; // total length in steps
}

const PROGRESSIONS: [number, boolean][][] = [
  [[0, true], [-4, false], [3, false], [-2, false]], // i VI III VII
  [[0, true], [-2, false], [-4, false], [-2, false]], // i VII VI VII
  [[-4, false], [-2, false], [0, true], [0, true]], // VI VII i i
  [[0, true], [5, true], [-2, false], [3, false]], // i iv VII III
  [[3, false], [-2, false], [0, true], [-4, false]], // III VII i VI
  [[0, true], [3, false], [-2, false], [5, true]], // i III VII iv
];

const SCALE = [0, 2, 3, 5, 7, 8, 10]; // natural minor
const RHYTHMS = [
  [0, 3, 6, 8, 10, 12, 14],
  [0, 2, 4, 6, 8, 12],
  [0, 4, 6, 8, 11, 14],
  [0, 3, 6, 10, 12],
  [0, 2, 3, 6, 8, 10, 11, 14],
  [0, 6, 8, 12, 14],
];

function rng(seed: number) {
  let s = seed >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s ^= s >>> 17;
    s ^= s << 5;
    return (s >>> 0) / 4294967296;
  };
}

function chordTones(bar: Bar): number[] {
  return [bar.root, bar.root + (bar.minor ? 3 : 4), bar.root + 7];
}

/** Nearest scale degree (as semitone) to n. */
function snap(n: number): number {
  const oct = Math.floor(n / 12);
  const pc = ((n % 12) + 12) % 12;
  let best = SCALE[0];
  for (const d of SCALE) if (Math.abs(d - pc) < Math.abs(best - pc)) best = d;
  return oct * 12 + best;
}

function scaleStep(n: number, steps: number): number {
  const all: number[] = [];
  for (let o = -1; o <= 3; o++) for (const d of SCALE) all.push(o * 12 + d);
  const i = all.indexOf(snap(n));
  return all[Math.max(0, Math.min(all.length - 1, i + steps))];
}

function makeMelody(bars: Bar[], r: () => number, density: number): (Note | null)[] {
  const out: (Note | null)[] = Array(bars.length * 16).fill(null);
  let cur = 7 + Math.floor(r() * 5);
  bars.forEach((bar, b) => {
    const last = b === bars.length - 1;
    const rhythm = last ? [0, 4, 8] : RHYTHMS[Math.floor(r() * RHYTHMS.length)].filter(() => r() < density || true);
    rhythm.forEach((st, i) => {
      const next = rhythm[i + 1] ?? 16;
      const strong = st === 0 || st === 8;
      if (strong) {
        // land on a chord tone near the current note
        const tones = chordTones(bar).flatMap((t) => [t + 12, t + 24]);
        cur = tones.reduce((a, t) => (Math.abs(t - cur) < Math.abs(a - cur) ? t : a), tones[0]);
      } else {
        cur = scaleStep(cur, [-2, -1, -1, 1, 1, 2][Math.floor(r() * 6)]);
      }
      cur = Math.max(5, Math.min(22, cur));
      const len = last && i === rhythm.length - 1 ? 8 : Math.max(1, Math.min(next - st, 4));
      out[b * 16 + st] = { n: last && i === rhythm.length - 1 ? bar.root + 12 : cur, len };
    });
  });
  return out;
}

export function generateSong(seed: number, mood: Mood): Song {
  const r = rng(seed);
  const pickProg = (avoid?: number) => {
    let i = Math.floor(r() * PROGRESSIONS.length);
    if (i === avoid) i = (i + 1) % PROGRESSIONS.length;
    return i;
  };
  const ai = pickProg();
  const bi = pickProg(ai);
  const toBars = (i: number): Bar[] => PROGRESSIONS[i].map(([root, minor]) => ({ root, minor }));
  const A = toBars(ai);
  const B = toBars(bi);

  if (mood === "lobby") {
    const verse: Section = { bars: A, melody: makeMelody(A, r, 0.5).map((n, i) => (i % 4 === 0 ? n : null)) };
    const form = [verse, { bars: B, melody: Array(64).fill(null) }];
    return { mood, bpm: 96 + Math.floor(r() * 12), key: [0, -2, 3, 5][Math.floor(r() * 4)], form, drums: "half", bass: "offbeat", steps: form.length * 64 };
  }

  const verse: Section = { bars: A, melody: makeMelody(A, r, 1) };
  const verse2: Section = { bars: A, melody: verse.melody.map((n, i) => (i >= 48 ? null : n)) };
  // second ending of the verse is new
  makeMelody(A, r, 1).forEach((n, i) => {
    if (i >= 48) verse2.melody[i] = n;
  });
  const chorus: Section = { bars: B, melody: makeMelody(B, r, 1) };
  const form = [verse, verse2, chorus, chorus];
  return {
    mood,
    bpm: 140 + Math.floor(r() * 24),
    key: [0, -2, 2, 3, 5, -4][Math.floor(r() * 6)],
    form,
    drums: (["four", "drive", "four"] as const)[Math.floor(r() * 3)],
    bass: (["octave", "gallop", "octave", "offbeat"] as const)[Math.floor(r() * 4)],
    steps: form.length * 64,
  };
}

const hz = (semitonesFromA: number, base: number) => base * Math.pow(2, semitonesFromA / 12);

export class Audio {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private musicBus!: GainNode;
  private sfxBus!: GainNode;
  private noise!: AudioBuffer;
  private song: Song | null = null;
  private step = 0;
  private nextTime = 0;
  private timer: number | undefined;
  private lift = 0; // final lap: +1 semitone and faster
  private engines = new Map<number, { osc: OscillatorNode; filter: BiquadFilterNode; gain: GainNode }>();
  private squeal: { gain: GainNode } | null = null;
  musicOn = true;
  sfxOn = true;
  unlocked = false;

  /** Must be called from a user gesture (click / key press). */
  unlock() {
    if (!this.ctx) {
      const ctx = new AudioContext();
      this.ctx = ctx;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -16;
      comp.ratio.value = 4;
      this.master = ctx.createGain();
      this.master.gain.value = 0.8;
      this.master.connect(comp).connect(ctx.destination);
      this.musicBus = ctx.createGain();
      this.musicBus.connect(this.master);
      this.sfxBus = ctx.createGain();
      this.sfxBus.connect(this.master);
      this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      this.applyVolumes();
    }
    this.ctx.resume();
    this.unlocked = true;
  }

  private applyVolumes() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.musicBus.gain.setTargetAtTime(this.musicOn ? 0.3 : 0, t, 0.1);
    this.sfxBus.gain.setTargetAtTime(this.sfxOn ? 0.7 : 0, t, 0.1);
  }

  setMusic(on: boolean) {
    this.musicOn = on;
    this.applyVolumes();
  }

  setSfx(on: boolean) {
    this.sfxOn = on;
    this.applyVolumes();
  }

  // ------------------------------------------------------------------ music

  /** Start a freshly generated song for this mood (a new one each call). */
  play(mood: Mood) {
    if (!this.ctx) return;
    if (this.song?.mood === mood && mood === "lobby") return; // keep the lobby tune going
    this.song = generateSong(Math.floor(Math.random() * 1e9), mood);
    this.lift = 0;
    this.step = 0;
    this.nextTime = this.ctx.currentTime + 0.1;
    window.clearInterval(this.timer);
    this.timer = window.setInterval(() => this.schedule(), 25);
  }

  /** Final lap: a key change and a bit more tempo. */
  finalLap() {
    if (this.song?.mood === "race") this.lift = 1;
  }

  stopMusic() {
    window.clearInterval(this.timer);
    this.song = null;
  }

  private schedule() {
    const ctx = this.ctx;
    const song = this.song;
    if (!ctx || !song) return;
    const stepDur = 60 / (song.bpm * (1 + this.lift * 0.07)) / 4;
    while (this.nextTime < ctx.currentTime + 0.12) {
      this.playStep(song, this.step, this.nextTime, stepDur);
      this.nextTime += stepDur;
      this.step = (this.step + 1) % song.steps;
    }
  }

  private playStep(song: Song, step: number, t: number, sd: number) {
    const secIndex = Math.floor(step / 64);
    const section = song.form[secIndex];
    const inSec = step % 64;
    const barIdx = Math.floor(inSec / 16);
    const s = inSec % 16;
    const bar = section.bars[barIdx];
    const key = song.key + this.lift;
    const root = bar.root + key;
    const chord = chordTones(bar).map((n) => n + key);
    const lastBarOfSection = barIdx === 3;
    const chorus = secIndex >= 2;

    if (song.mood === "race") {
      // drums
      const fill = lastBarOfSection && s >= 12 && secIndex % 2 === 1;
      if (fill) {
        this.snare(t, 0.18 + (s - 12) * 0.04);
      } else {
        if (song.drums === "four" && s % 4 === 0) this.kick(t);
        if (song.drums === "drive" && [0, 6, 8, 11].includes(s)) this.kick(t);
        if (s === 4 || s === 12) this.snare(t, 0.26);
        if (s % 2 === 1) this.hat(t, s % 4 === 3 ? 0.05 : 0.028);
        if (chorus && s === 0 && barIdx === 0) this.crash(t);
      }
      // bass
      const b = song.bass;
      if (b === "octave" && s % 2 === 0) this.bass(hz(root + (s % 4 === 2 ? 12 : 0), 55 * 2), t, sd * 1.7);
      if (b === "gallop" && [0, 3, 4, 7, 8, 11, 12, 15].includes(s)) this.bass(hz(root, 110), t, sd * 0.9);
      if (b === "offbeat" && s % 4 === 2) this.bass(hz(root, 110), t, sd * 2.5);
      if (b === "offbeat" && s % 4 === 0) this.bass(hz(root - 12, 110), t, sd * 1.2, 0.12);
      // stabs in the chorus, arpeggio in the verse
      if (chorus && (s === 2 || s === 10)) for (const i of chord) this.stab(hz(i + 12, 220), t, sd * 1.5);
      if (!chorus || s % 2 === 0) {
        const tone = chord[[0, 1, 2, 1][s % 4]] + (s >= 8 ? 12 : 0);
        this.arp(hz(tone + 12, 220), t, sd * 0.9, chorus ? 0.025 : 0.035);
      }
    } else {
      if (s === 0) for (const i of chord) this.pad(hz(i, 220), t, sd * 16);
      if (s % 8 === 0) this.bass(hz(root, 110), t, sd * 6, 0.09);
      if (s % 2 === 0) this.arp(hz(chord[[0, 1, 2, 1][(s / 2) % 4]] + 24, 220), t, sd * 1.5, 0.018);
      if (s === 4 || s === 12) this.hat(t, 0.015);
    }

    const note = section.melody[inSec];
    if (note) this.lead(hz(note.n + key, 440), t, sd * note.len, song.mood === "lobby" ? 0.03 : 0.05);
  }

  private env(g: GainNode, t: number, peak: number, attack: number, decay: number) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(peak, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  }

  private voice(type: OscillatorType, f: number, t: number, dur: number, peak: number, cutoff: number, bus: GainNode, detune = 0) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = f;
    o.detune.value = detune;
    const filt = ctx.createBiquadFilter();
    filt.type = "lowpass";
    filt.frequency.value = cutoff;
    const g = ctx.createGain();
    this.env(g, t, peak, 0.006, dur);
    o.connect(filt).connect(g).connect(bus);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private kick(t: number) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(140, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    const g = ctx.createGain();
    this.env(g, t, 0.75, 0.002, 0.16);
    o.connect(g).connect(this.musicBus);
    o.start(t);
    o.stop(t + 0.2);
  }

  private noiseHit(t: number, dur: number, peak: number, hp: number, bus: GainNode) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter();
    f.type = "highpass";
    f.frequency.value = hp;
    const g = ctx.createGain();
    this.env(g, t, peak, 0.002, dur);
    src.connect(f).connect(g).connect(bus);
    src.start(t, Math.random() * 0.5);
    src.stop(t + dur + 0.02);
  }

  private snare(t: number, peak: number) {
    this.noiseHit(t, 0.13, peak, 1500, this.musicBus);
    this.voice("triangle", 190, t, 0.07, peak * 0.6, 2000, this.musicBus);
  }

  private hat(t: number, peak: number) {
    this.noiseHit(t, 0.03, peak, 8000, this.musicBus);
  }

  private crash(t: number) {
    this.noiseHit(t, 1.0, 0.07, 5000, this.musicBus);
  }

  private bass(f: number, t: number, dur: number, peak = 0.18) {
    this.voice("sawtooth", f, t, dur, peak, 480, this.musicBus);
  }

  private stab(f: number, t: number, dur: number) {
    this.voice("sawtooth", f, t, dur, 0.028, 2200, this.musicBus, 7);
  }

  private arp(f: number, t: number, dur: number, peak: number) {
    this.voice("square", f, t, dur, peak, 2600, this.musicBus);
  }

  private pad(f: number, t: number, dur: number) {
    const ctx = this.ctx!;
    for (const det of [-7, 7]) {
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = f;
      o.detune.value = det;
      const filt = ctx.createBiquadFilter();
      filt.type = "lowpass";
      filt.frequency.value = 800;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.022, t + 0.8);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(filt).connect(g).connect(this.musicBus);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
  }

  private lead(f: number, t: number, dur: number, peak: number) {
    this.voice("sawtooth", f, t, dur, peak, 2800, this.musicBus, -5);
    this.voice("triangle", f, t, dur, peak * 0.9, 3000, this.musicBus, 5);
  }

  // ------------------------------------------------------------------ effects

  private sfxReady() {
    return !!this.ctx && this.unlocked && this.sfxOn;
  }

  /** Starting lights: n = 3, 2, 1 → low "boop", 0 → high long "beep" for the green. */
  beep(n: number) {
    if (!this.sfxReady()) return;
    const t = this.ctx!.currentTime;
    if (n > 0) {
      this.voice("square", 466.16, t, 0.28, 0.16, 3000, this.sfxBus);
      this.voice("triangle", 233.08, t, 0.28, 0.12, 2000, this.sfxBus);
    } else {
      this.voice("square", 932.33, t, 0.9, 0.17, 4000, this.sfxBus);
      this.voice("triangle", 466.16, t, 0.9, 0.12, 3000, this.sfxBus);
    }
  }

  /** Short brassy fanfare with a drum roll, for the pre-race presentation. */
  fanfare() {
    if (!this.ctx || !this.unlocked || !this.musicOn) return;
    const t = this.ctx.currentTime + 0.05;
    const bus = this.musicBus;
    const beat = 0.2;
    // da-da-da-DAAA, then a resolving chord
    const hits: [number, number[], number][] = [
      [0, [0, 4, 7], 0.6],
      [1, [0, 4, 7], 0.6],
      [2, [0, 4, 7], 0.6],
      [3, [5, 9, 12], 2.2],
      [7, [7, 11, 14], 1.6],
      [10, [12, 16, 19], 3.5],
    ];
    for (const [b, chord, len] of hits) {
      for (const n of chord) {
        this.voice("sawtooth", hz(n + 3, 220), t + b * beat, beat * len, 0.045, 2400, bus, -6);
        this.voice("sawtooth", hz(n + 3, 220), t + b * beat, beat * len, 0.035, 2400, bus, 6);
      }
      this.voice("square", hz(chord[0] + 3 - 12, 220), t + b * beat, beat * len, 0.08, 800, bus);
    }
    // snare roll building into the big chord
    for (let i = 0; i < 16; i++) this.snare(t + 7 * beat + i * (beat / 4) * 0.75, 0.06 + i * 0.012);
    this.crash(t + 10 * beat);
    this.kick(t + 10 * beat);
  }

  lap(final: boolean) {
    if (!this.sfxReady()) return;
    const t = this.ctx!.currentTime;
    const notes = final ? [0, 4, 7, 12, 7, 12] : [7, 12];
    notes.forEach((n, i) => this.voice("square", hz(n, 523.25), t + i * 0.09, 0.12, 0.08, 4000, this.sfxBus));
  }

  finish(won: boolean) {
    if (!this.sfxReady()) return;
    const t = this.ctx!.currentTime;
    const melody = won ? [0, 4, 7, 12, 16, 19, 24] : [12, 7, 3, 0];
    melody.forEach((n, i) => {
      this.voice("square", hz(n, 523.25), t + i * 0.11, 0.2, 0.09, 4000, this.sfxBus);
      this.voice("triangle", hz(n - 12, 523.25), t + i * 0.11, 0.2, 0.08, 3000, this.sfxBus);
    });
  }

  /** Short cartoon voice blip for a speech bubble (pitch per driver). */
  chatter(pitch: number, mood: "happy" | "angry" | "surprised") {
    if (!this.sfxReady()) return;
    const t = this.ctx!.currentTime;
    const base = 330 * pitch * (mood === "angry" ? 0.8 : 1);
    const contour = mood === "happy" ? [0, 4, 7] : mood === "angry" ? [3, 0, -2] : [0, 7];
    contour.forEach((n, i) => this.voice("triangle", hz(n, base), t + i * 0.07, 0.07, 0.06, 2400, this.sfxBus));
  }

  /** Pitch sweep helper for item sounds. */
  private sweep(type: OscillatorType, from: number, to: number, t: number, dur: number, peak: number) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(from, t);
    o.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = ctx.createGain();
    this.env(g, t, peak, 0.01, dur);
    o.connect(g).connect(this.sfxBus);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private noiseSweep(t: number, dur: number, from: number, to: number, peak: number) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const bp = ctx.createBiquadFilter();
    bp.type = "bandpass";
    bp.Q.value = 3;
    bp.frequency.setValueAtTime(from, t);
    bp.frequency.exponentialRampToValueAtTime(to, t + dur);
    const g = ctx.createGain();
    this.env(g, t, peak, 0.02, dur);
    src.connect(bp).connect(g).connect(this.sfxBus);
    src.start(t, Math.random() * 0.4);
    src.stop(t + dur + 0.05);
  }

  /** Item and hazard sounds. */
  sfx(name: "pickup" | "got" | "fire" | "boost" | "shield" | "petals" | "drop" | "hit" | "blocked" | "jump" | "trick" | "pop") {
    if (!this.sfxReady()) return;
    const t = this.ctx!.currentTime;
    switch (name) {
      case "pickup":
        for (let i = 0; i < 8; i++) this.voice("square", hz((i % 4) * 3 + 12, 440), t + i * 0.13, 0.05, 0.05, 3000, this.sfxBus);
        break;
      case "got":
        this.voice("sine", 1318.5, t, 0.25, 0.12, 8000, this.sfxBus);
        this.voice("sine", 1760, t + 0.08, 0.35, 0.1, 8000, this.sfxBus);
        break;
      case "fire":
        this.noiseSweep(t, 0.35, 500, 3500, 0.25);
        break;
      case "pop":
        this.noiseSweep(t, 0.12, 4000, 900, 0.3);
        this.sweep("sine", 900, 200, t, 0.15, 0.12);
        break;
      case "jump":
        this.sweep("square", 260, 820, t, 0.22, 0.05);
        this.noiseSweep(t, 0.3, 600, 2400, 0.08);
        break;
      case "trick":
        [0, 4, 7, 12, 16].forEach((n, i) => this.voice("square", hz(n, 660), t + i * 0.045, 0.16, 0.05, 6000, this.sfxBus));
        this.sweep("sawtooth", 200, 900, t + 0.1, 0.4, 0.06);
        break;
      case "boost":
        this.sweep("sawtooth", 180, 760, t, 0.45, 0.07);
        this.noiseSweep(t, 0.5, 800, 3000, 0.12);
        break;
      case "shield":
        [0, 4, 7, 12].forEach((n, i) => this.voice("sine", hz(n, 880), t + i * 0.06, 0.4, 0.07, 8000, this.sfxBus));
        break;
      case "petals":
        for (let i = 0; i < 6; i++) this.noiseSweep(t + i * 0.08, 0.15, 3000, 6000, 0.06);
        [12, 16, 19].forEach((n, i) => this.voice("triangle", hz(n, 440), t + i * 0.1, 0.25, 0.06, 6000, this.sfxBus));
        break;
      case "drop":
        this.sweep("sine", 620, 140, t, 0.16, 0.2);
        break;
      case "hit":
        this.noiseHit(t, 0.18, 0.3, 200, this.sfxBus);
        this.sweep("square", 520, 110, t, 0.45, 0.07);
        break;
      case "blocked":
        this.voice("triangle", 990, t, 0.2, 0.1, 6000, this.sfxBus);
        this.voice("triangle", 1320, t + 0.05, 0.25, 0.08, 6000, this.sfxBus);
        break;
    }
  }

  /** Soft engine hum for a human kart; call every frame. */
  engine(id: number, speed: number, gas: boolean) {
    const ctx = this.ctx;
    if (!ctx || !this.unlocked) return;
    let e = this.engines.get(id);
    if (!e) {
      const osc = ctx.createOscillator();
      osc.type = "triangle";
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.Q.value = 2;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      osc.connect(filter).connect(gain).connect(this.sfxBus);
      osc.start();
      e = { osc, filter, gain };
      this.engines.set(id, e);
    }
    const t = ctx.currentTime;
    const s = Math.max(0, speed);
    const band = 11;
    const rpm = (s % band) / band;
    const gear = Math.floor(s / band);
    const f = 55 + gear * 8 + rpm * 40;
    e.osc.frequency.setTargetAtTime(f, t, 0.08);
    e.filter.frequency.setTargetAtTime(260 + s * 9 + (gas ? 80 : 0), t, 0.1);
    e.gain.gain.setTargetAtTime(s < 0.5 && !gas ? 0.008 : gas ? 0.03 : 0.016, t, 0.12);
  }

  /** Tyre squeal while drifting. amount 0..1 */
  drift(amount: number) {
    const ctx = this.ctx;
    if (!ctx || !this.unlocked) return;
    if (!this.squeal) {
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 2200;
      bp.Q.value = 8;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(bp).connect(gain).connect(this.sfxBus);
      src.start();
      this.squeal = { gain };
    }
    this.squeal.gain.gain.setTargetAtTime(Math.min(1, amount) * 0.05, ctx.currentTime, 0.08);
  }

  /** Silence engines and squeal (end of race / back to lobby). */
  quietCars() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.engines.forEach((e) => e.gain.gain.setTargetAtTime(0, t, 0.1));
    this.squeal?.gain.gain.setTargetAtTime(0, t, 0.1);
  }
}

export const audio = new Audio();
