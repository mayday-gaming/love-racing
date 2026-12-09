// Runs a race on the screen: simulation + Three.js rendering, one camera per
// human player (split-screen top/bottom with two humans).

import * as THREE from "three";
import { buildWorld } from "./render/world";
import type { Scenery } from "./render/theme";
import { trackById } from "./sim/tracks";
import { buildKart, type KartMesh } from "./render/kartMesh";
import { BATTLE_TIME, Race, formatTime, type Participant, type RaceEvent, type RaceOptions, type Racer, type Result } from "./sim/race";
import { Track } from "./sim/track";
import { driftLevel, type KartInput, type KartState } from "./sim/kart";
import { GhostRecorder, ghostPose, type GhostLap } from "./ghost";

const DRIFT_COLORS = ["#5cc8ff", "#ff9a2e", "#ff5fd2"];
import { Particles, burstConfetti, burstHearts, burstStars } from "./render/particles";
import { audio } from "./audio";
import { Emotes } from "./emotes";
import { ItemsRender } from "./render/itemsRender";
import { ITEMS, type ItemKind } from "./sim/items";
import { Intro } from "./intro";
import { buildTrafficLight, type TrafficLight } from "./render/trafficLight";

interface View {
  racer: Racer;
  camera: THREE.PerspectiveCamera;
  /** close-up of the driver's face, drawn in a corner */
  faceCam: THREE.PerspectiveCamera;
  camPos: THREE.Vector3;
  camLook: THREE.Vector3;
  hud: HTMLElement;
  els: {
    place: HTMLElement;
    lap: HTMLElement;
    count: HTMLElement;
    dots: Map<number, SVGCircleElement>;
    banner: HTMLElement;
    time: HTMLElement;
    item: HTMLElement;
    petals: HTMLElement;
    wind: HTMLElement;
  };
  shake: number;
  /** performance.now() when this racer crossed the line (finish camera) */
  finishedAt: number;
  bannerUntil: number;
}

export interface GameOptions {
  container: HTMLElement;
  participants: Participant[];
  laps?: number;
  /** which track (see sim/tracks.ts) */
  trackId?: string;
  input: (id: number) => KartInput;
  onFinish: (results: Result[]) => void;
  onEvent?: (e: RaceEvent & { place: number }) => void;
  /** engine class, items, battle */
  race?: RaceOptions;
  /** time trial: the record lap to race against */
  ghost?: GhostLap | null;
  /** a human just set the best lap seen so far on this track */
  onGhost?: (g: GhostLap) => void;
  /** a human's item slot changed (for the phone) */
  onItemState?: (id: number, item: ItemKind | null, rolling: boolean) => void;
  /** a human got hit (vibrate the phone) */
  onHit?: (id: number) => void;
}

const ordinal = (n: number) => `${n}°`;

export class Game {
  readonly race: Race;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private views: View[] = [];
  private turbosSeen = new Map<number, number>();
  private tricksSeen = new Map<number, number>();
  private seatsSwapped = new Map<number, boolean>();
  private recorders = new Map<number, GhostRecorder>();
  private ghost: GhostLap | null = null;
  private ghostMesh: KartMesh | null = null;
  private ghostKart: KartState | null = null;
  private karts = new Map<number, KartMesh>();
  private raf = 0;
  private last = performance.now();
  private finished = false;
  private hudLayer: HTMLElement;
  private fpsEl: HTMLElement | null = null;
  private particles = new Particles();
  private confettiAt = new Map<number, number>();
  private emotes: Emotes;
  private itemsRender: ItemsRender;
  private itemState = new Map<number, string>();
  private intro: Intro | null = null;
  private scenery: Scenery;
  private countTimer: number | undefined;
  private introStart = 0;
  private lights: TrafficLight;
  /** when each human started holding gas before the start (rocket start) */
  private gasSince = new Map<number, number>();
  private fps = 60;

  constructor(private opts: GameOptions) {
    const track = new Track(trackById(opts.trackId));
    this.race = new Race(track, opts.participants, opts.laps ?? 3, Math.random, opts.race);

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    // split-screen renders the scene twice: keep the pixel count reasonable
    const humans = opts.participants.filter((p) => !p.bot).length;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, humans > 1 ? 1 : 1.25));
    this.renderer.setScissorTest(true);
    this.renderer.domElement.className = "game-canvas";
    opts.container.append(this.renderer.domElement);

    this.hudLayer = document.createElement("div");
    this.hudLayer.className = "hud-layer";
    opts.container.append(this.hudLayer);

    const world = buildWorld(track);
    this.scene.add(world.group);
    this.scenery = world.scenery;
    // far enough to see the mountains through the haze
    this.scene.fog = new THREE.Fog(new THREE.Color(this.scenery.sky.horizon), 160, 950);
    this.lights = buildTrafficLight(track);
    this.scene.add(this.lights.group);
    this.scene.add(this.particles.points);

    for (const r of this.race.racers) {
      const mesh = buildKart(r.look, r.name, r.color, r.partner);
      mesh.update(r.kart, 0, "grid");
      if (this.race.battle) mesh.setBalloons(r.balloons);
      mesh.tag.layers.set(1 + r.id);
      for (const o of mesh.ownViewHidden) o.traverse((c) => c.layers.set(1 + r.id));
      this.scene.add(mesh.root);
      this.karts.set(r.id, mesh);
    }

    // ghost laps: record every human's laps; in the time trial, show the record one
    for (const r of this.race.racers) if (!r.bot) this.recorders.set(r.id, new GhostRecorder());
    this.ghost = opts.ghost ?? null;
    if (opts.ghost !== undefined) this.showGhost(this.ghost);

    this.emotes = new Emotes(this.race, this.karts, (r) =>
      burstHearts(this.particles, r.kart.x + Math.cos(r.kart.h) * 1.5, r.kart.z + Math.sin(r.kart.h) * 1.5, "#ff4f7b", 8),
    );

    this.emotes.gridBanter();
    this.itemsRender = new ItemsRender(this.race.items, this.race.racers);
    this.scene.add(this.itemsRender.group);

    // one view per human; if there are none (shouldn't happen), follow the first kart
    const followed = this.race.racers.filter((r) => !r.bot);
    for (const r of followed.length ? followed : this.race.racers.slice(0, 1)) {
      this.views.push(this.makeView(r));
    }

    if (new URLSearchParams(location.search).has("debug")) {
      this.fpsEl = document.createElement("div");
      this.fpsEl.className = "fps";
      this.hudLayer.append(this.fpsEl);
    }

    window.addEventListener("resize", this.resize);
    this.resize();
    this.loop();
  }

  private makeView(racer: Racer): View {
    const camera = new THREE.PerspectiveCamera(62, 1, 0.3, 1500);
    camera.layers.enableAll();
    camera.layers.disable(1 + racer.id); // don't show your own name tag
    const faceCam = new THREE.PerspectiveCamera(34, 1, 0.2, 1500);
    const hud = document.createElement("div");
    hud.className = "hud";
    hud.style.setProperty("--c", racer.color);
    hud.innerHTML = `
      <div class="hud-wind" aria-hidden="true"></div>
      <div class="hud-petals" hidden aria-hidden="true">${Array.from({ length: 28 }, (_, i) => `<i style="--x:${(i * 37) % 100}%;--d:${(i % 7) * 0.35}s;--s:${0.7 + ((i * 13) % 10) / 10}"></i>`).join("")}</div>
      <div class="hud-item" aria-label="Oggetto"><span></span></div>
      <div class="hud-time mk"></div>
      ${this.minimapSvg()}
      <div class="hud-count mk" hidden aria-live="assertive"></div>
      <div class="hud-banner mk" hidden></div>
      <div class="hud-face" aria-hidden="true"></div>
      <div class="hud-lap mk">
        <svg class="flag" viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3v19" stroke="#1d1a2e" stroke-width="2.5" stroke-linecap="round"/><path d="M6 4h14v10H6z" fill="#fff" stroke="#1d1a2e" stroke-width="1.5"/><path d="M6 4h3.5v3.3H6zM13 4h3.5v3.3H13zM9.5 7.3H13v3.4H9.5zM16.5 7.3H20v3.4h-3.5zM6 10.7h3.5V14H6zM13 10.7h3.5V14H13z" fill="#1d1a2e"/></svg>
        <span class="lap-n"></span><span class="lap-of"></span>
      </div>
      <div class="hud-standing">
        <span class="hud-place mk"></span>
        <span class="hud-name"></span>
      </div>`;
    (hud.querySelector(".hud-name") as HTMLElement).textContent = racer.name;
    // your own dot: bigger and drawn on top
    const me = hud.querySelector(`.map-dot[data-id="${racer.id}"]`);
    if (me) {
      me.classList.add("is-me");
      me.parentNode?.appendChild(me);
    }
    this.hudLayer.append(hud);
    const q = (s: string) => hud.querySelector(s) as HTMLElement;
    const view: View = {
      racer,
      camera,
      faceCam,
      camPos: new THREE.Vector3(),
      camLook: new THREE.Vector3(),
      hud,
      els: {
        place: q(".hud-place"),
        lap: q(".hud-lap"),
        count: q(".hud-count"),
        dots: new Map(
          [...hud.querySelectorAll<SVGCircleElement>(".map-dot")].map((c) => [Number(c.dataset.id), c] as const),
        ),
        banner: q(".hud-banner"),
        time: q(".hud-time"),
        item: q(".hud-item"),
        petals: q(".hud-petals"),
        wind: q(".hud-wind"),
      },
      shake: 0,
      finishedAt: 0,
      bannerUntil: 0,
    };
    this.placeCamera(view, 1);
    return view;
  }

  private resize = () => {
    const w = this.opts.container.clientWidth;
    const h = this.opts.container.clientHeight;
    this.renderer.setSize(w, h, false);
    const n = this.views.length;
    this.views.forEach((v, i) => {
      const vh = h / n;
      v.camera.aspect = w / vh;
      v.camera.updateProjectionMatrix();
      Object.assign(v.hud.style, { top: `${(i * 100) / n}%`, height: `${100 / n}%` });
    });
    this.hudLayer.classList.toggle("is-split", n > 1);
  };

  /** Chase camera with smoothing; `snap` = 1 jumps straight to the target. */
  private placeCamera(v: View, snap: number) {
    const k = v.racer.kart;
    const fx = Math.cos(k.h);
    const fz = Math.sin(k.h);
    const speed = Math.max(0, k.speed);
    let target: THREE.Vector3;
    let look: THREE.Vector3;
    if (v.finishedAt) {
      // finish camera: swing round to the front and orbit the celebrating driver
      const age = (performance.now() - v.finishedAt) / 1000;
      // start behind (h + π), swing round to the front within ~1.5 s, then keep orbiting slowly
      const swing = Math.min(1, age / 1.5);
      const a = k.h + Math.PI - swing * (Math.PI - 0.55) + Math.max(0, age - 1.5) * 0.22;
      const dist = 6.5;
      target = new THREE.Vector3(k.x + Math.cos(a) * dist, 2.4, k.z + Math.sin(a) * dist);
      look = new THREE.Vector3(k.x + fx * 1.5, 1.4, k.z + fz * 1.5);
      snap = Math.max(snap, 0.12);
    } else {
      const back = 5.6 + speed * 0.04;
      target = new THREE.Vector3(k.x - fx * back, 2.2 + speed * 0.01 + k.y * 0.7, k.z - fz * back);
      look = new THREE.Vector3(k.x + fx * 6, 1.0 + k.y * 0.6, k.z + fz * 6);
    }
    v.camPos.lerp(target, snap);
    v.camLook.lerp(look, snap);
    v.camera.position.copy(v.camPos);
    if (v.shake > 0) {
      v.camera.position.x += (Math.random() - 0.5) * v.shake;
      v.camera.position.y += (Math.random() - 0.5) * v.shake;
    }
    v.camera.lookAt(v.camLook);
    const fov = v.finishedAt ? 55 : 60 + speed * 0.45 + (k.boost > 0 ? 9 : 0);
    if (Math.abs(v.camera.fov - fov) > 0.1) {
      v.camera.fov += (fov - v.camera.fov) * snap;
      v.camera.updateProjectionMatrix();
    }
  }

  /** Start the pre-race presentation. */
  playIntro() {
    this.intro = new Intro(this.race, this.karts, this.opts.container, () => this.chasePose(this.views[0]), this.scenery.viewpoint);
    this.intro.resize(this.opts.container.clientWidth, this.opts.container.clientHeight);
    this.introStart = performance.now();
    this.hudLayer.classList.add("is-hidden");
  }

  /** Jump to the race cameras (intro over or skipped). */
  endIntro() {
    if (!this.intro) return;
    this.intro.dispose();
    this.intro = null;
    this.hudLayer.classList.remove("is-hidden");
    for (const v of this.views) this.placeCamera(v, 1);
  }

  /** Where a view's chase camera wants to be (used to land the intro swoop). */
  private chasePose(v: View) {
    const k = v.racer.kart;
    const fx = Math.cos(k.h);
    const fz = Math.sin(k.h);
    return {
      pos: new THREE.Vector3(k.x - fx * 5.6, 2.3, k.z - fz * 5.6),
      look: new THREE.Vector3(k.x + fx * 6, 1.0, k.z + fz * 6),
    };
  }

  /** Countdown lights: lit = 1..3 reds. */
  setLights(lit: number) {
    this.endIntro();
    this.lights.set(lit, false);
    this.showCount(String(4 - lit), false);
  }

  /** Big "3, 2, 1, VIA!" in the middle of every view. */
  private showCount(text: string, go: boolean) {
    for (const v of this.views) {
      const el = v.els.count;
      el.textContent = text;
      el.hidden = false;
      el.classList.toggle("is-go", go);
      el.classList.remove("pop");
      void el.offsetWidth;
      el.classList.add("pop");
    }
    window.clearTimeout(this.countTimer);
    this.countTimer = window.setTimeout(() => this.views.forEach((v) => (v.els.count.hidden = true)), go ? 1100 : 900);
  }

  /** Track outline for the minimap, in world units (x right, z down). */
  private minimapSvg(): string {
    const pts = this.race.track.samples;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const p of pts) {
      minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x);
      minZ = Math.min(minZ, p.z); maxZ = Math.max(maxZ, p.z);
    }
    const pad = 18;
    const d = pts.filter((_, i) => i % 3 === 0).map((p, i) => `${i ? "L" : "M"}${p.x.toFixed(1)} ${p.z.toFixed(1)}`).join("") + "Z";
    const start = pts[0];
    const dots = this.race.racers
      .map((r) => `<circle class="map-dot" data-id="${r.id}" r="9" fill="${r.color}" />`)
      .join("");
    return `<svg class="hud-map" viewBox="${minX - pad} ${minZ - pad} ${maxX - minX + pad * 2} ${maxZ - minZ + pad * 2}" aria-hidden="true">
      <path d="${d}" class="map-edge" /><path d="${d}" class="map-road" />
      <circle cx="${start.x}" cy="${start.z}" r="6" class="map-start" />${dots}</svg>`;
  }

  go() {
    this.endIntro();
    this.lights.set(3, true);
    this.showCount("VIA!", true);
    setTimeout(() => this.lights.set(0, false), 2500);
    this.race.start();
    // rocket start: gas pressed just before the green light
    const now = performance.now();
    for (const r of this.race.racers) {
      if (r.bot) continue;
      const since = this.gasSince.get(r.id);
      const v = this.views.find((x) => x.racer.id === r.id);
      if (since === undefined) continue;
      const held = now - since;
      if (held < 1100) {
        r.kart.boost = 1.4;
        audio.sfx("boost");
        if (v) this.banner(v, "Partenza a razzo!", 1400);
      } else if (held > 2600) {
        r.kart.spin = 0.7; // engine flooded: pressed way too early
        if (v) this.banner(v, "Troppo presto!", 1200);
      }
    }
  }

  private banner(v: View, text: string, ms = 1600) {
    v.els.banner.textContent = text;
    v.els.banner.hidden = false;
    v.els.banner.classList.remove("pop");
    void v.els.banner.offsetWidth; // restart the animation
    v.els.banner.classList.add("pop");
    v.bannerUntil = performance.now() + ms;
  }

  private loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    const now = performance.now();
    // paused: time stands still (the frame is still drawn)
    const dt = this.paused ? 0 : Math.min(0.25, (now - this.last) / 1000);
    this.last = now;
    if (this.fpsEl && dt > 0) {
      this.fps += (1 / dt - this.fps) * 0.05;
      this.fpsEl.textContent = `${Math.round(this.fps)} fps`;
    }

    this.race.update(dt, this.opts.input);

    // before the start: remember when each human pressed the gas
    if (!this.race.running) {
      for (const r of this.race.racers) {
        if (r.bot) continue;
        const gas = !!this.opts.input(r.id).gas;
        if (gas && !this.gasSince.has(r.id)) this.gasSince.set(r.id, now);
        if (!gas) this.gasSince.delete(r.id);
      }
    }

    for (const e of this.race.events.splice(0)) {
      const r = this.race.racers.find((x) => x.id === e.id)!;
      const place = this.race.place(r);
      this.opts.onEvent?.({ ...e, place });
      this.emotes.onEvent(e);
      if (e.type === "bump") continue;
      if (e.type === "pop") {
        this.karts.get(r.id)?.setBalloons(e.left);
        burstHearts(this.particles, r.kart.x, r.kart.z, "#ff4f7b", 12, 0.8);
        audio.sfx("pop");
        const pv = this.views.find((x) => x.racer.id === e.id);
        if (pv) this.banner(pv, e.left ? `${e.left === 1 ? "Ultimo palloncino!" : `${e.left} palloncini`}` : "Fuori!", 1200);
        continue;
      }
      if (e.type === "lap") this.lapDone(r);
      if (e.type === "finish") {
        burstConfetti(this.particles, r.kart.x, r.kart.z);
        this.confettiAt.set(r.id, now + 900);
        if (!r.bot) audio.finish(place === 1);
      } else {
        burstHearts(this.particles, r.kart.x, r.kart.z, r.color);
        if (!r.bot) audio.lap(e.lap === this.race.totalLaps);
        if (e.lap === this.race.totalLaps) audio.finalLap();
      }
      const v = this.views.find((x) => x.racer.id === e.id);
      if (!v) continue;
      if (e.type === "finish") {
        v.finishedAt = now;
        this.banner(v, `Arrivato! ${ordinal(place)}`, 3000);
      }
      else if (e.lap === this.race.totalLaps) this.banner(v, "Ultimo giro!");
      else this.banner(v, `Giro ${e.lap}`);
    }

    const t = now / 1000;
    this.scenery.update(t);
    this.updateGhosts(t);
    let squeal = 0;
    for (const r of this.race.racers) {
      const mood = !this.race.running ? "grid" : r.finishTime !== null ? "finish" : "race";
      this.karts.get(r.id)!.update(r.kart, t, mood);
      this.effects(r, dt, now);
      const k = r.kart;
      // engines rev on the grid too when you press the gas
      if (!r.bot && !this.paused) audio.engine(r.id, k.speed, !!this.opts.input(r.id).gas);
      if (k.tricks !== (this.tricksSeen.get(r.id) ?? 0)) {
        this.tricksSeen.set(r.id, k.tricks);
        if (!r.bot) audio.sfx("trick");
        burstStars(this.particles, k.x, k.z);
        const v = this.views.find((w) => w.racer.id === r.id);
        if (v) this.banner(v, "Trick!", 800);
      }
      if (k.turbos !== (this.turbosSeen.get(r.id) ?? 0)) {
        this.turbosSeen.set(r.id, k.turbos);
        if (!r.bot) audio.sfx("boost");
        const v = this.views.find((w) => w.racer.id === r.id);
        if (v && k.miniTurbo >= 2) this.banner(v, k.miniTurbo === 3 ? "Super mini-turbo!" : "Mini-turbo!", 900);
      }
      if (!r.bot && !k.offRoad && Math.abs(k.speed) > 10) squeal = Math.max(squeal, (Math.abs(k.drift) - 0.35) * 2);
    }
    audio.drift(this.race.done ? 0 : Math.max(0, squeal));
    this.emotes.update(dt);
    this.handleItems();
    this.itemsRender.update(t, this.race.time, this.race.racers);
    this.particles.update(dt);

    const w = this.opts.container.clientWidth;
    const h = this.opts.container.clientHeight;

    if (this.race.running && !this.paused && !this.replay) this.recordHistory();

    // replay of the finish: full screen, slow motion, from the side of the road
    if (this.replay) {
      this.renderReplay(now, w, h, t);
      return;
    }

    // presentation: one full-screen cinematic camera
    if (this.intro) {
      const it = (now - this.introStart) / 1000;
      this.intro.update(it);
      this.intro.resize(w, h);
      this.renderer.setViewport(0, 0, w, h);
      this.renderer.setScissor(0, 0, w, h);
      this.particles.setViewportHeight(h * this.renderer.getPixelRatio());
      this.renderer.render(this.scene, this.intro.camera);
      if (it > this.intro.duration + 0.5) this.endIntro();
      return;
    }

    const n = this.views.length;
    const snap = 1 - Math.exp(-dt * 6);
    this.views.forEach((v, i) => {
      this.placeCamera(v, snap);
      // WebGL viewports start at the bottom: first view goes on top
      const vh = h / n;
      const y = h - (i + 1) * vh;
      this.renderer.setViewport(0, y, w, vh);
      this.renderer.setScissor(0, y, w, vh);
      this.particles.setViewportHeight(vh * this.renderer.getPixelRatio());
      this.renderer.render(this.scene, v.camera);

      // face cam in the bottom-left corner of this view
      const size = Math.round(Math.min(vh * 0.24, 190));
      const fx = Math.round(w * 0.022);
      const fy = Math.round(y + vh * 0.05);
      const head = this.karts.get(v.racer.id)!.driver.head;
      const hp = head.getWorldPosition(new THREE.Vector3());
      const kh = v.racer.kart.h;
      v.faceCam.position.set(hp.x + Math.cos(kh - 0.35) * 2.9, hp.y + 0.3, hp.z + Math.sin(kh - 0.35) * 2.9);
      v.faceCam.lookAt(hp.x, hp.y + 0.05, hp.z);
      this.renderer.setViewport(fx, fy, size, size);
      this.renderer.setScissor(fx, fy, size, size);
      this.renderer.render(this.scene, v.faceCam);
      Object.assign((v.hud.querySelector(".hud-face") as HTMLElement).style, {
        width: `${size}px`,
        height: `${size}px`,
        left: `${fx}px`,
        bottom: `${vh * 0.05}px`,
      });

      const r = v.racer;
      v.shake = Math.max(0, v.shake - dt * 1.5);
      this.renderItemSlot(v, now);
      v.els.petals.hidden = !(r.petalsUntil > this.race.time);
      // wind streaks at the screen edges when going fast
      const wind = v.finishedAt ? 0 : Math.max(0, Math.min(0.85, (r.kart.speed - 24) / 18 + (r.kart.boost > 0 ? 0.35 : 0)));
      v.els.wind.style.opacity = wind.toFixed(2);
      const place = this.race.place(r);
      if (v.els.place.dataset.place !== String(place)) {
        if (v.els.place.dataset.place) {
          v.els.place.classList.remove("bump");
          void v.els.place.offsetWidth;
          v.els.place.classList.add("bump");
        }
        v.els.place.dataset.place = String(place);
        v.els.place.innerHTML = `<b>${place}</b><i>°</i>`;
      }
      if (this.race.battle) {
        // balloons left instead of laps; the clock counts down
        (v.els.lap.querySelector(".lap-n") as HTMLElement).textContent = "♥".repeat(r.balloons) || "✕";
        (v.els.lap.querySelector(".lap-of") as HTMLElement).textContent = "";
        v.els.lap.classList.toggle("is-final", r.balloons === 1);
        v.els.time.textContent = formatTime(Math.max(0, BATTLE_TIME - this.race.time));
      } else {
        const lap = this.race.displayLap(r);
        (v.els.lap.querySelector(".lap-n") as HTMLElement).textContent = String(lap);
        (v.els.lap.querySelector(".lap-of") as HTMLElement).textContent = `/${this.race.totalLaps}`;
        v.els.lap.classList.toggle("is-final", lap === this.race.totalLaps && this.race.running);
        v.els.time.textContent = formatTime(r.finishTime ?? this.race.time);
      }
      for (const o of this.race.racers) {
        const dot = v.els.dots.get(o.id);
        dot?.setAttribute("cx", o.kart.x.toFixed(1));
        dot?.setAttribute("cy", o.kart.z.toFixed(1));
      }
      if (!v.els.banner.hidden && now > v.bannerUntil) v.els.banner.hidden = true;
    });

    if (this.race.done && !this.finished) {
      this.finished = true;
      audio.quietCars();
      // the photo finish in slow motion, then the standings slide in
      const replayMs = this.startReplay(now);
      setTimeout(() => this.opts.onFinish(this.race.results()), replayMs ? replayMs + 600 : 4500);
    }
  };

  private renderItemSlot(v: View, now: number) {
    const r = v.racer;
    const span = v.els.item.firstElementChild as HTMLElement;
    const kinds = Object.keys(ITEMS) as ItemKind[];
    if (r.rollUntil) {
      span.textContent = ITEMS[kinds[Math.floor(now / 90) % kinds.length]].icon;
    } else {
      span.textContent = r.item ? ITEMS[r.item].icon : "";
    }
    v.els.item.classList.toggle("is-rolling", !!r.rollUntil);
    v.els.item.hidden = r.finishTime !== null;
    v.els.item.classList.toggle("is-full", !!r.item);
  }

  private handleItems() {
    for (const e of this.race.items.events.splice(0)) {
      this.emotes.onItem(e);
      const r = this.race.racers.find((x) => x.id === e.id);
      if (!r) continue;
      const human = !r.bot;
      const k = r.kart;
      switch (e.type) {
        case "pickup":
          if (human) audio.sfx("pickup");
          break;
        case "got":
          if (human) audio.sfx("got");
          break;
        case "use":
          audio.sfx(
            e.item === "turbo" ? "boost" : e.item === "shield" ? "shield" : e.item === "petals" ? "petals" : e.item === "choco" ? "drop" : "fire",
          );
          if (e.item === "petals") {
            for (const o of this.race.racers) if (o !== r) burstHearts(this.particles, o.kart.x, o.kart.z, "#ffb3c8", 10);
          }
          break;
        case "boostpad":
          if (human) audio.sfx("boost");
          break;
        case "jump":
          if (human) audio.sfx("jump");
          break;
        case "blocked":
          audio.sfx("blocked");
          burstHearts(this.particles, k.x, k.z, "#ff8fb4", 8);
          break;
        case "hit": {
          audio.sfx("hit");
          for (let i = 0; i < 14; i++) {
            const a = (i / 14) * Math.PI * 2;
            this.particles.emit({
              x: k.x, y: 1.4, z: k.z, vx: Math.cos(a) * 5, vy: 3 + Math.random() * 3, vz: Math.sin(a) * 5,
              color: i % 2 ? "#ffc93c" : "#ffffff", size: 0.35, life: 0.7, gravity: 8, drag: 1.5,
            });
          }
          const v = this.views.find((x) => x.racer.id === e.id);
          if (v) {
            v.shake = 0.6;
            this.banner(
              v,
              ({ swan: "Il cigno!", bike: "La bici!", nessie: "Nessie!", sheep: "Le pecore!", cow: "La mucca!", egret: "L'airone!", reindeer: "La renna!" } as Record<string, string>)[e.cause] ?? "Colpito!",
              1000,
            );
          }
          if (human) this.opts.onHit?.(r.id);
          break;
        }
      }
    }
    // tell the phones when a slot changes
    for (const r of this.race.racers) {
      if (r.bot) continue;
      const key = `${r.item}|${!!r.rollUntil}`;
      if (this.itemState.get(r.id) !== key) {
        this.itemState.set(r.id, key);
        this.opts.onItemState?.(r.id, r.item, !!r.rollUntil);
      }
    }
  }

  /** Smoke, sparks and dust behind a kart; confetti fountain after finishing. */
  private effects(r: Racer, dt: number, now: number) {
    const k = r.kart;
    if (!this.race.running) return;
    const fx = Math.cos(k.h);
    const fz = Math.sin(k.h);
    const speed = Math.abs(k.speed);
    const rate = Math.min(1, dt * 60);
    for (const side of [-1, 1]) {
      const x = k.x - fx * 1.0 - fz * side * 0.9;
      const z = k.z - fz * 1.0 + fx * side * 0.9;
      if (k.offRoad && speed > 4 && Math.random() < 0.5 * rate) {
        this.particles.emit({ x, y: 0.3, z, vx: -k.vx * 0.1, vy: 1.2 + Math.random(), vz: -k.vz * 0.1,
          color: Math.random() < 0.5 ? "#9c8a5c" : "#6f9a4f", size: 0.7, grow: 1.4, life: 0.7, gravity: 2, drag: 2 });
      } else if (Math.abs(k.drift) > 0.35 && speed > 9) {
        if (Math.random() < (k.driftDir ? 0.25 : 0.6) * rate) {
          this.particles.emit({ x, y: 0.25, z, vy: 0.8, color: "#e9e2f5", size: k.driftDir ? 0.55 : 0.8, grow: 1.6, life: 0.6, drag: 2 });
        }
        if (Math.abs(k.drift) > 0.6 && Math.random() < 0.8 * rate) {
          this.particles.emit({ x, y: 0.2, z, vx: (Math.random() - 0.5) * 4 - k.vx * 0.15, vy: 2 + Math.random() * 2,
            vz: (Math.random() - 0.5) * 4 - k.vz * 0.15, color: r.color, size: 0.22, life: 0.35, gravity: 9 });
        }
      }
    }
    // snowflakes in Lapland: slow, big, drifting
    if (this.scenery.weather === "snow" && !r.bot) {
      for (let i = 0; i < 2; i++) {
        this.particles.emit({
          x: k.x + (Math.random() - 0.2) * 40 * fx + (Math.random() - 0.5) * 30 * -fz,
          y: 6 + Math.random() * 8,
          z: k.z + (Math.random() - 0.2) * 40 * fz + (Math.random() - 0.5) * 30 * fx,
          vx: (Math.random() - 0.5) * 1.5, vy: -2.2, vz: (Math.random() - 0.5) * 1.5,
          color: "#ffffff", size: 0.22, life: 3.2,
        });
      }
    }
    // drizzle on Skye: a few streaks around the camera of each human
    if (this.scenery.weather === "rain" && !r.bot && Math.random() < 0.9) {
      for (let i = 0; i < 3; i++) {
        this.particles.emit({
          x: k.x + (Math.random() - 0.3) * 30 * fx + (Math.random() - 0.5) * 24 * -fz,
          y: 8 + Math.random() * 6,
          z: k.z + (Math.random() - 0.3) * 30 * fz + (Math.random() - 0.5) * 24 * fx,
          vy: -26, color: "#c9d6e6", size: 0.09, life: 0.45,
        });
      }
    }

    // drift sparks: blue → orange → pink as the mini-turbo charges
    if (k.driftDir) {
      const lvl = driftLevel(k.driftCharge);
      if (lvl > 0) {
        const color = DRIFT_COLORS[lvl - 1];
        for (const side of [-1, 1]) {
          if (Math.random() > 0.7 * rate) continue;
          const x = k.x - fx * 1.1 - fz * side * 0.85;
          const z = k.z - fz * 1.1 + fx * side * 0.85;
          this.particles.emit({ x, y: 0.2, z, vx: (Math.random() - 0.5) * 3 - fx * 3, vy: 1.5 + Math.random() * 2.5,
            vz: (Math.random() - 0.5) * 3 - fz * 3, color, size: 0.18 + lvl * 0.06, life: 0.3, gravity: 10 });
        }
      }
    }
    // turbo flames
    if (k.boost > 0) {
      for (let i = 0; i < 2; i++) {
        this.particles.emit({
          x: k.x - fx * 1.5 + (Math.random() - 0.5) * 0.5, y: 0.7, z: k.z - fz * 1.5 + (Math.random() - 0.5) * 0.5,
          vx: -fx * 6, vy: 1, vz: -fz * 6, color: Math.random() < 0.5 ? "#ffc93c" : "#ff6f3c", size: 0.55, grow: -0.6, life: 0.3,
        });
      }
    }
    // dizzy stars while spinning out
    if (k.spin > 0 && Math.random() < 0.3) {
      this.particles.emit({
        x: k.x, y: 2.6, z: k.z, vx: (Math.random() - 0.5) * 2, vy: 1, vz: (Math.random() - 0.5) * 2,
        color: "#ffc93c", size: 0.3, life: 0.6,
      });
    }

    const next = this.confettiAt.get(r.id);
    if (next !== undefined && now > next && r.finishTime !== null && now - next < 6000) {
      burstHearts(this.particles, k.x, k.z, r.color, 5, 0.55);
      this.confettiAt.set(r.id, now + 700);
    }
  }

  private paused = false;

  // ---- finish replay
  private history: { time: number; karts: KartState[] }[] = [];
  private replay: { from: number; to: number; start: number; speed: number; cam: THREE.PerspectiveCamera; label: HTMLElement } | null =
    null;

  private recordHistory() {
    const last = this.history[this.history.length - 1];
    if (last && this.race.time - last.time < 1 / 40) return;
    this.history.push({ time: this.race.time, karts: this.race.racers.map((r) => ({ ...r.kart })) });
    // keep a little more than the replay window around the winner's finish
    const winner = this.race.racers.find((r) => r.finishTime !== null);
    const keepFrom = winner ? winner.finishTime! - 4 : this.race.time - 6;
    while (this.history.length > 2 && this.history[0].time < keepFrom) this.history.shift();
  }

  /** Start the slow-motion replay of the winner crossing the line. Returns its length (ms), or 0. */
  private startReplay(now: number): number {
    const winner = this.race.standings()[0];
    if (this.race.battle || winner?.finishTime == null || this.history.length < 10) return 0;
    const from = Math.max(this.history[0].time, winner.finishTime - 2.4);
    const to = Math.min(this.history[this.history.length - 1].time, winner.finishTime + 1.1);
    if (to - from < 1) return 0;
    const speed = 0.5;
    const cam = new THREE.PerspectiveCamera(42, 1, 0.3, 1500);
    const track = this.race.track;
    // on the verge a little before the line, clear of the arch's pillars
    const side = track.pointAt(track.length - 24, track.halfWidth + 6);
    cam.position.set(side.x, 1.8, side.z);
    const label = document.createElement("div");
    label.className = "replay-label mk";
    label.textContent = "Replay";
    this.hudLayer.classList.add("is-replay");
    this.opts.container.append(label);
    this.replay = { from, to, start: now, speed, cam, label };
    return ((to - from) / speed) * 1000;
  }

  private renderReplay(now: number, w: number, h: number, t: number) {
    const rp = this.replay!;
    const rt = Math.min(rp.to, rp.from + ((now - rp.start) / 1000) * rp.speed);
    // find the two snapshots around rt and blend
    let i = this.history.findIndex((s) => s.time >= rt);
    if (i <= 0) i = Math.max(1, this.history.length - 1);
    const a = this.history[i - 1];
    const b = this.history[i];
    const u = b.time > a.time ? Math.min(1, Math.max(0, (rt - a.time) / (b.time - a.time))) : 0;
    const winnerId = this.race.standings()[0].id;
    let focus = new THREE.Vector3();
    this.race.racers.forEach((r, j) => {
      const ka = a.karts[j];
      const kb = b.karts[j];
      let dh = kb.h - ka.h;
      dh = Math.atan2(Math.sin(dh), Math.cos(dh));
      const k: KartState = { ...kb, x: ka.x + (kb.x - ka.x) * u, z: ka.z + (kb.z - ka.z) * u, y: ka.y + (kb.y - ka.y) * u, h: ka.h + dh * u };
      this.karts.get(r.id)!.update(k, t, "race");
      if (r.id === winnerId) focus = new THREE.Vector3(k.x, 1, k.z);
    });
    rp.cam.aspect = w / h;
    rp.cam.updateProjectionMatrix();
    rp.cam.lookAt(focus);
    // a slow zoom as the winner goes by
    rp.cam.fov = 42 - Math.min(14, Math.max(0, 30 - rp.cam.position.distanceTo(focus)) * 0.6);
    rp.cam.updateProjectionMatrix();
    this.renderer.setViewport(0, 0, w, h);
    this.renderer.setScissor(0, 0, w, h);
    this.particles.setViewportHeight(h * this.renderer.getPixelRatio());
    this.renderer.render(this.scene, rp.cam);
  }

  /** (Re)build the see-through ghost kart for a record lap. */
  private showGhost(g: GhostLap | null) {
    if (this.ghostMesh) this.scene.remove(this.ghostMesh.root);
    this.ghostMesh = null;
    if (!g) return;
    const mesh = buildKart(g.look, `${g.name} ${formatTime(g.time)}`, "#c9c3e6");
    mesh.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.material) return;
      const mats = (Array.isArray(m.material) ? m.material : [m.material]).map((mat) => {
        const c = mat.clone();
        c.transparent = true;
        c.opacity = 0.4;
        c.depthWrite = false;
        return c;
      });
      m.material = Array.isArray(m.material) ? mats : mats[0];
      m.castShadow = false;
    });
    mesh.root.visible = false;
    this.scene.add(mesh.root);
    this.ghostMesh = mesh;
    this.ghostKart = { ...this.race.racers[0].kart };
  }

  /** Record laps, and move the ghost along with the first human's lap. */
  private updateGhosts(t: number) {
    for (const r of this.race.racers) {
      const rec = this.recorders.get(r.id);
      if (rec && r.lap >= 1 && r.finishTime === null) rec.sample(this.race.time - r.lapStart, r.kart.x, r.kart.z, r.kart.h);
    }
    if (!this.ghostMesh || !this.ghost || !this.ghostKart) return;
    const me = this.race.racers.find((r) => !r.bot);
    const pose = me && me.lap >= 1 && me.finishTime === null ? ghostPose(this.ghost, this.race.time - me.lapStart) : null;
    this.ghostMesh.root.visible = !!pose;
    if (!pose) return;
    const k = this.ghostKart;
    const prev = { x: k.x, z: k.z };
    Object.assign(k, pose);
    k.speed = Math.hypot(k.x - prev.x, k.z - prev.z) * 60;
    this.ghostMesh.update(k, t, "race");
  }

  /** A lap just ended for `r`: keep it if it beats the best ghost. */
  private lapDone(r: Racer) {
    const rec = this.recorders.get(r.id);
    if (!rec) return;
    const frames = rec.finishLap();
    const time = r.laps[r.laps.length - 1];
    if (time === undefined || frames.length < 30) return;
    if (this.ghost && this.ghost.time <= time) return;
    const g: GhostLap = { track: this.race.track.def.id, name: r.name, look: r.look, time, frames };
    const showing = !!this.ghostMesh || this.opts.ghost !== undefined;
    this.ghost = g;
    this.opts.onGhost?.(g);
    if (showing) this.showGhost(g);
  }

  /** Freeze the race (pause menu). */
  setPaused(on: boolean) {
    this.paused = on;
    if (on) audio.quietCars();
  }

  /** Double Dash: show the swap (seats, a puff of hearts, a banner). */
  swapSeats(id: number, swapped: boolean) {
    const mesh = this.karts.get(id);
    const r = this.race.racers.find((x) => x.id === id);
    if (!mesh || !r) return;
    if (this.seatsSwapped.get(id) !== swapped) {
      this.seatsSwapped.set(id, swapped);
      mesh.swapSeats();
    }
    burstHearts(this.particles, r.kart.x, r.kart.z, r.color, 10, 0.7);
    audio.sfx("got");
    const v = this.views.find((w) => w.racer.id === id);
    if (v) this.banner(v, "Cambio!", 900);
  }

  dispose() {
    this.intro?.dispose();
    audio.quietCars();
    this.particles.dispose();
    cancelAnimationFrame(this.raf);
    window.removeEventListener("resize", this.resize);
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.hudLayer.remove();
    this.replay?.label.remove();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      (Array.isArray(mat) ? mat : mat ? [mat] : []).forEach((x) => x.dispose());
    });
  }
}
