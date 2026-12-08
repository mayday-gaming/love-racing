// All sound is synthesised with the Web Audio API: no audio files to load.
// Browsers only allow audio after a click on the page, so the screen shows
// a sound toggle and calls `unlock()` from that click.

type SongName = "lobby" | "race";

interface Song {
  bpm: number;
  /** chord roots per bar, in semitones from A2 (110 Hz) */
  roots: number[];
  /** chord quality per bar: intervals from the root */
  chords: number[][];
  drums: boolean;
  /** melody: [bar, step, semitone from A4, length in steps] */
  melody: [number, number, number, number][];
}

const MINOR = [0, 3, 7];
const MAJOR = [0, 4, 7];

// i – VI – III – VII in A minor: the classic arcade-racing loop.
const RACE: Song = {
  bpm: 150,
  roots: [0, -4, 3, -2],
  chords: [MINOR, MAJOR, MAJOR, MAJOR],
  drums: true,
  melody: [
    [0, 0, 7, 2], [0, 2, 7, 1], [0, 3, 5, 1], [0, 4, 3, 2], [0, 6, 5, 2], [0, 8, 7, 4], [0, 12, 10, 2], [0, 14, 7, 2],
    [1, 0, 8, 3], [1, 3, 7, 1], [1, 4, 5, 2], [1, 6, 3, 2], [1, 8, 5, 6], [1, 14, 3, 2],
    [2, 0, 7, 2], [2, 2, 7, 1], [2, 3, 10, 1], [2, 4, 12, 2], [2, 6, 10, 2], [2, 8, 7, 4], [2, 12, 10, 2], [2, 14, 12, 2],
    [3, 0, 14, 3], [3, 3, 12, 1], [3, 4, 10, 2], [3, 6, 12, 2], [3, 8, 10, 4], [3, 12, 7, 4],
  ],
};

const LOBBY: Song = {
  bpm: 104,
  roots: [0, -4, 3, -2],
  chords: [MINOR, MAJOR, MAJOR, MAJOR],
  drums: false,
  melody: [],
};

const SONGS: Record<SongName, Song> = { lobby: LOBBY, race: RACE };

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
  private engines = new Map<number, { osc: OscillatorNode; sub: OscillatorNode; filter: BiquadFilterNode; gain: GainNode }>();
  private squeal: { src: AudioBufferSourceNode; gain: GainNode } | null = null;
  enabled = false;

  /** Must be called from a user gesture (click / key press). */
  unlock() {
    if (!this.ctx) {
      const ctx = new AudioContext();
      this.ctx = ctx;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.ratio.value = 4;
      this.master = ctx.createGain();
      this.master.gain.value = 0.9;
      this.master.connect(comp).connect(ctx.destination);
      this.musicBus = ctx.createGain();
      this.musicBus.gain.value = 0.42;
      this.musicBus.connect(this.master);
      this.sfxBus = ctx.createGain();
      this.sfxBus.gain.value = 0.8;
      this.sfxBus.connect(this.master);
      this.noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    this.ctx.resume();
    this.enabled = true;
  }

  setEnabled(on: boolean) {
    if (on) this.unlock();
    else {
      this.enabled = false;
      this.ctx?.suspend();
    }
  }

  // ------------------------------------------------------------------ music

  play(name: SongName) {
    if (!this.ctx) return;
    const song = SONGS[name];
    if (this.song === song) return;
    this.song = song;
    this.step = 0;
    this.nextTime = this.ctx.currentTime + 0.08;
    window.clearInterval(this.timer);
    this.timer = window.setInterval(() => this.schedule(), 25);
  }

  stopMusic() {
    window.clearInterval(this.timer);
    this.song = null;
  }

  private schedule() {
    const ctx = this.ctx;
    const song = this.song;
    if (!ctx || !song) return;
    const stepDur = 60 / song.bpm / 4; // 16th notes
    while (this.nextTime < ctx.currentTime + 0.12) {
      this.playStep(song, this.step, this.nextTime, stepDur);
      this.nextTime += stepDur;
      this.step = (this.step + 1) % (16 * song.roots.length);
    }
  }

  private playStep(song: Song, step: number, t: number, sd: number) {
    const bar = Math.floor(step / 16);
    const s = step % 16;
    const root = song.roots[bar];
    const chord = song.chords[bar];

    if (song.drums) {
      if (s % 4 === 0) this.kick(t);
      if (s === 4 || s === 12) this.snare(t);
      if (s % 2 === 1) this.hat(t, s % 4 === 3 ? 0.07 : 0.04);
      // octave-pumping bass on 8ths
      if (s % 2 === 0) this.bass(hz(root + (s % 4 === 2 ? 12 : 0), 110), t, sd * 1.8);
      // chord stabs on the off-beats
      if (s === 2 || s === 10) for (const i of chord) this.stab(hz(root + i + 12, 220), t, sd * 1.5);
    } else {
      if (s === 0) for (const i of chord) this.pad(hz(root + i, 220), t, sd * 16);
      if (s % 4 === 0) this.bass(hz(root, 110), t, sd * 3, 0.12);
    }

    // arpeggio
    if (song.drums || s % 2 === 0) {
      const tone = chord[[0, 1, 2, 1][s % 4]] + (s >= 8 ? 12 : 0);
      this.arp(hz(root + tone + 12, 220), t, sd * 0.9, song.drums ? 0.05 : 0.035);
    }

    for (const [b, st, note, len] of song.melody) {
      if (b === bar && st === s) this.lead(hz(note, 440), t, sd * len);
    }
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
    this.env(g, t, peak, 0.005, dur);
    o.connect(filt).connect(g).connect(bus);
    o.start(t);
    o.stop(t + dur + 0.05);
  }

  private kick(t: number) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    const g = ctx.createGain();
    this.env(g, t, 0.9, 0.002, 0.16);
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

  private snare(t: number) {
    this.noiseHit(t, 0.14, 0.35, 1400, this.musicBus);
    this.voice("triangle", 190, t, 0.08, 0.25, 2000, this.musicBus);
  }

  private hat(t: number, peak: number) {
    this.noiseHit(t, 0.035, peak, 7500, this.musicBus);
  }

  private bass(f: number, t: number, dur: number, peak = 0.22) {
    this.voice("sawtooth", f, t, dur, peak, 520, this.musicBus);
  }

  private stab(f: number, t: number, dur: number) {
    this.voice("sawtooth", f, t, dur, 0.035, 2600, this.musicBus, 7);
  }

  private arp(f: number, t: number, dur: number, peak: number) {
    this.voice("square", f, t, dur, peak, 3200, this.musicBus);
  }

  private pad(f: number, t: number, dur: number) {
    const ctx = this.ctx!;
    for (const det of [-8, 8]) {
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      o.frequency.value = f;
      o.detune.value = det;
      const filt = ctx.createBiquadFilter();
      filt.type = "lowpass";
      filt.frequency.value = 900;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.025, t + 0.6);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(filt).connect(g).connect(this.musicBus);
      o.start(t);
      o.stop(t + dur + 0.05);
    }
  }

  private lead(f: number, t: number, dur: number) {
    this.voice("sawtooth", f, t, dur, 0.06, 3800, this.musicBus, -6);
    this.voice("square", f, t, dur, 0.04, 3800, this.musicBus, 6);
  }

  // ------------------------------------------------------------------ effects

  /** Countdown beep: n = 3, 2, 1 (short), 0 = "Via!" (long, higher). */
  beep(n: number) {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    if (n > 0) this.voice("square", 440, t, 0.18, 0.18, 4000, this.sfxBus);
    else this.voice("square", 880, t, 0.6, 0.2, 5000, this.sfxBus);
  }

  lap(final: boolean) {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    const notes = final ? [0, 4, 7, 12, 7, 12] : [7, 12];
    notes.forEach((n, i) => this.voice("square", hz(n, 523.25), t + i * 0.09, 0.12, 0.12, 5000, this.sfxBus));
  }

  finish(won: boolean) {
    if (!this.ctx || !this.enabled) return;
    const t = this.ctx.currentTime;
    const melody = won ? [0, 4, 7, 12, 16, 19, 24] : [12, 7, 3, 0];
    melody.forEach((n, i) => {
      this.voice("square", hz(n, 523.25), t + i * 0.11, 0.2, 0.13, 5000, this.sfxBus);
      this.voice("triangle", hz(n - 12, 523.25), t + i * 0.11, 0.2, 0.1, 3000, this.sfxBus);
    });
  }

  /** Engine drone per kart; call every frame with speed (m/s) and throttle. */
  engine(id: number, speed: number, gas: boolean, volume: number) {
    const ctx = this.ctx;
    if (!ctx || !this.enabled) return;
    let e = this.engines.get(id);
    if (!e) {
      const osc = ctx.createOscillator();
      osc.type = "sawtooth";
      const sub = ctx.createOscillator();
      sub.type = "square";
      const filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      const gain = ctx.createGain();
      gain.gain.value = 0;
      osc.connect(filter);
      sub.connect(filter);
      filter.connect(gain).connect(this.sfxBus);
      osc.start();
      sub.start();
      e = { osc, sub, filter, gain };
      this.engines.set(id, e);
    }
    const t = ctx.currentTime;
    // fake gear changes: rpm climbs within each gear band
    const s = Math.max(0, speed);
    const band = 9;
    const rpm = (s % band) / band;
    const gear = Math.floor(s / band);
    const f = 48 + gear * 10 + rpm * 55 + (gas ? 6 : 0);
    e.osc.frequency.setTargetAtTime(f, t, 0.05);
    e.sub.frequency.setTargetAtTime(f / 2, t, 0.05);
    e.filter.frequency.setTargetAtTime(gas ? 900 + s * 25 : 500 + s * 10, t, 0.08);
    e.gain.gain.setTargetAtTime((gas ? 0.09 : 0.05) * volume, t, 0.08);
  }

  /** Tyre squeal while drifting. amount 0..1 */
  drift(amount: number) {
    const ctx = this.ctx;
    if (!ctx || !this.enabled) return;
    if (!this.squeal) {
      const src = ctx.createBufferSource();
      src.buffer = this.noise;
      src.loop = true;
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 2400;
      bp.Q.value = 6;
      const gain = ctx.createGain();
      gain.gain.value = 0;
      src.connect(bp).connect(gain).connect(this.sfxBus);
      src.start();
      this.squeal = { src, gain };
    }
    this.squeal.gain.gain.setTargetAtTime(Math.min(1, amount) * 0.12, ctx.currentTime, 0.06);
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
