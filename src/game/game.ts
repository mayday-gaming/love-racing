// Runs a race on the screen: simulation + Three.js rendering, one camera per
// human player (split-screen top/bottom with two humans).

import * as THREE from "three";
import { buildWorld, SKY_HORIZON } from "./render/world";
import { buildKart, type KartMesh } from "./render/kartMesh";
import { Race, formatTime, type Participant, type Racer, type Result } from "./sim/race";
import { HEART_LAKE, Track } from "./sim/track";
import type { KartInput } from "./sim/kart";

interface View {
  racer: Racer;
  camera: THREE.PerspectiveCamera;
  camPos: THREE.Vector3;
  camLook: THREE.Vector3;
  hud: HTMLElement;
  els: { place: HTMLElement; lap: HTMLElement; speed: HTMLElement; banner: HTMLElement; time: HTMLElement };
  bannerUntil: number;
}

export interface GameOptions {
  container: HTMLElement;
  participants: Participant[];
  laps?: number;
  input: (id: number) => KartInput;
  onFinish: (results: Result[]) => void;
  onEvent?: (e: { type: "lap" | "finish"; id: number; lap?: number; place?: number }) => void;
}

const ordinal = (n: number) => `${n}°`;

export class Game {
  readonly race: Race;
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private views: View[] = [];
  private karts = new Map<number, KartMesh>();
  private raf = 0;
  private last = performance.now();
  private finished = false;
  private hudLayer: HTMLElement;
  private fpsEl: HTMLElement | null = null;
  private fps = 60;

  constructor(private opts: GameOptions) {
    const track = new Track(HEART_LAKE);
    this.race = new Race(track, opts.participants, opts.laps ?? 3);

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

    this.scene.fog = new THREE.Fog(SKY_HORIZON, 120, 520);
    this.scene.add(buildWorld(track));

    for (const r of this.race.racers) {
      const mesh = buildKart(r.look, r.name, r.color);
      mesh.update(r.kart, 0, "grid");
      mesh.tag.layers.set(1 + r.id);
      this.scene.add(mesh.root);
      this.karts.set(r.id, mesh);
    }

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
    const hud = document.createElement("div");
    hud.className = "hud";
    hud.style.setProperty("--c", racer.color);
    hud.innerHTML = `
      <div class="hud-top">
        <span class="hud-name"></span>
        <span class="hud-place"></span>
        <span class="hud-lap"></span>
      </div>
      <div class="hud-banner" hidden></div>
      <div class="hud-bottom"><span class="hud-time"></span><span class="hud-speed"></span></div>`;
    (hud.querySelector(".hud-name") as HTMLElement).textContent = racer.name;
    this.hudLayer.append(hud);
    const q = (s: string) => hud.querySelector(s) as HTMLElement;
    const view: View = {
      racer,
      camera,
      camPos: new THREE.Vector3(),
      camLook: new THREE.Vector3(),
      hud,
      els: { place: q(".hud-place"), lap: q(".hud-lap"), speed: q(".hud-speed"), banner: q(".hud-banner"), time: q(".hud-time") },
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
    const back = 5.6 + speed * 0.045;
    const target = new THREE.Vector3(k.x - fx * back, 2.3 + speed * 0.012, k.z - fz * back);
    const look = new THREE.Vector3(k.x + fx * 6, 1.0, k.z + fz * 6);
    v.camPos.lerp(target, snap);
    v.camLook.lerp(look, snap);
    v.camera.position.copy(v.camPos);
    v.camera.lookAt(v.camLook);
    const fov = 60 + speed * 0.55;
    if (Math.abs(v.camera.fov - fov) > 0.1) {
      v.camera.fov += (fov - v.camera.fov) * snap;
      v.camera.updateProjectionMatrix();
    }
  }

  go() {
    this.race.start();
  }

  private banner(v: View, text: string, ms = 1600) {
    v.els.banner.textContent = text;
    v.els.banner.hidden = false;
    v.bannerUntil = performance.now() + ms;
  }

  private loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    const now = performance.now();
    const dt = Math.min(0.25, (now - this.last) / 1000);
    this.last = now;
    if (this.fpsEl && dt > 0) {
      this.fps += (1 / dt - this.fps) * 0.05;
      this.fpsEl.textContent = `${Math.round(this.fps)} fps`;
    }

    this.race.update(dt, this.opts.input);

    for (const e of this.race.events.splice(0)) {
      const r = this.race.racers.find((x) => x.id === e.id)!;
      const place = this.race.place(r);
      this.opts.onEvent?.({ ...e, place });
      const v = this.views.find((x) => x.racer.id === e.id);
      if (!v) continue;
      if (e.type === "finish") this.banner(v, `Arrivato! ${ordinal(place)}`, 60000);
      else if (e.lap === this.race.totalLaps) this.banner(v, "Ultimo giro!");
      else this.banner(v, `Giro ${e.lap}`);
    }

    const t = now / 1000;
    for (const r of this.race.racers) {
      const mood = !this.race.running ? "grid" : r.finishTime !== null ? "finish" : "race";
      this.karts.get(r.id)!.update(r.kart, t, mood);
    }

    const w = this.opts.container.clientWidth;
    const h = this.opts.container.clientHeight;
    const n = this.views.length;
    const snap = 1 - Math.exp(-dt * 6);
    this.views.forEach((v, i) => {
      this.placeCamera(v, snap);
      // WebGL viewports start at the bottom: first view goes on top
      const vh = h / n;
      const y = h - (i + 1) * vh;
      this.renderer.setViewport(0, y, w, vh);
      this.renderer.setScissor(0, y, w, vh);
      this.renderer.render(this.scene, v.camera);

      const r = v.racer;
      v.els.place.textContent = ordinal(this.race.place(r));
      v.els.lap.textContent = `Giro ${this.race.displayLap(r)}/${this.race.totalLaps}`;
      v.els.speed.textContent = `${Math.round(Math.max(0, r.kart.speed) * 3.6)} km/h`;
      v.els.time.textContent = formatTime(r.finishTime ?? this.race.time);
      if (!v.els.banner.hidden && now > v.bannerUntil) v.els.banner.hidden = true;
    });

    if (this.race.done && !this.finished) {
      this.finished = true;
      setTimeout(() => this.opts.onFinish(this.race.results()), 1200);
    }
  };

  dispose() {
    cancelAnimationFrame(this.raf);
    window.removeEventListener("resize", this.resize);
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.hudLayer.remove();
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      m.geometry?.dispose();
      const mat = m.material as THREE.Material | THREE.Material[] | undefined;
      (Array.isArray(mat) ? mat : mat ? [mat] : []).forEach((x) => x.dispose());
    });
  }
}
