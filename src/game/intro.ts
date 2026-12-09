// Pre-race presentation, Mario Kart style:
//   1. flyover of the track with the title card
//   2. the camera circles each kart on the grid while its driver is introduced
//   3. a swoop down behind the grid into the race cameras

import * as THREE from "three";
import type { KartMesh } from "./render/kartMesh";
import type { Race, Racer } from "./sim/race";
import { INTRO_SECONDS } from "../shared/protocol";
import { KARTS } from "../shared/look";

const FLY = 3.2;
const SWOOP = 1.3;

const ease = (x: number) => (x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2);

export class Intro {
  readonly camera = new THREE.PerspectiveCamera(55, 1, 0.3, 1500);
  readonly duration = INTRO_SECONDS;
  private el: HTMLElement;
  private title: HTMLElement;
  private card: HTMLElement;
  private perDriver: number;
  private introduced = -1;
  private look = new THREE.Vector3();

  constructor(
    private race: Race,
    private karts: Map<number, KartMesh>,
    container: HTMLElement,
    private endPose: () => { pos: THREE.Vector3; look: THREE.Vector3 },
    /** first shot: the heart-shaped lake seen from the viewpoint */
    private viewpoint: { pos: THREE.Vector3; look: THREE.Vector3 },
  ) {
    this.perDriver = (INTRO_SECONDS - FLY - SWOOP) / race.racers.length;
    this.el = document.createElement("div");
    this.el.className = "intro";
    this.el.innerHTML = `
      <div class="intro-title">
        <p class="intro-track"></p>
        <p class="intro-laps"></p>
      </div>
      <div class="intro-card" hidden>
        <span class="intro-num"></span>
        <span class="intro-name"></span>
        <span class="intro-sub"></span>
      </div>
      <p class="intro-skip">Dal telefono puoi saltare la presentazione</p>`;
    this.title = this.el.querySelector(".intro-title") as HTMLElement;
    this.card = this.el.querySelector(".intro-card") as HTMLElement;
    (this.el.querySelector(".intro-track") as HTMLElement).textContent = race.track.def.name;
    (this.el.querySelector(".intro-laps") as HTMLElement).textContent = `${race.totalLaps} giri · ${race.racers.length} piloti`;
    container.append(this.el);
  }

  resize(w: number, h: number) {
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private showCard(r: Racer, i: number) {
    this.card.hidden = false;
    this.card.style.setProperty("--c", r.color);
    (this.card.querySelector(".intro-num") as HTMLElement).textContent = String(i + 1);
    (this.card.querySelector(".intro-name") as HTMLElement).textContent = r.name;
    const kart = KARTS.find((k) => k.id === r.look.kart)?.label ?? "";
    (this.card.querySelector(".intro-sub") as HTMLElement).textContent = r.bot
      ? `il bot dell'amore · kart ${kart}`
      : `kart ${kart}`;
    // restart the slide-in animation
    this.card.classList.remove("in");
    void this.card.offsetWidth;
    this.card.classList.add("in");
    const mesh = this.karts.get(r.id)!;
    mesh.react("happy", r.bot ? "kiss" : (["wave", "cheer", "fist"] as const)[i % 3], this.perDriver);
  }

  /** Position the camera for time t (seconds since the intro started). */
  update(t: number) {
    const track = this.race.track;
    const L = track.length;
    const cam = this.camera;

    if (t < FLY) {
      // from the Osservatorio del Cuore, the lake shows its heart; then fly
      // down towards the start line
      const hold = 1.4;
      const f = t < hold ? 0 : ease((t - hold) / (FLY - hold));
      const startP = track.pointAt(L - 40, 0);
      const startLook = track.pointAt(0, 0);
      const vp = this.viewpoint;
      const drift = Math.min(1, t / hold) * 0.06; // slow push-in while holding
      const from = vp.pos.clone().lerp(vp.look, drift);
      cam.position.copy(from.lerp(new THREE.Vector3(startP.x, 14, startP.z), f));
      cam.lookAt(vp.look.clone().lerp(new THREE.Vector3(startLook.x, 2, startLook.z), f));
      this.title.classList.toggle("in", t > 0.3);
      this.title.hidden = false;
      return;
    }
    this.title.hidden = true;

    const tDrivers = t - FLY;
    const total = this.perDriver * this.race.racers.length;
    if (tDrivers < total) {
      const i = Math.min(this.race.racers.length - 1, Math.floor(tDrivers / this.perDriver));
      const r = this.race.racers[i];
      if (this.introduced !== i) {
        this.introduced = i;
        this.showCard(r, i);
      }
      // orbit in front of the kart
      const local = (tDrivers - i * this.perDriver) / this.perDriver;
      const k = r.kart;
      const a = k.h + (-0.7 + local * 1.4);
      const dist = 5.2 - local * 0.8;
      cam.position.set(k.x + Math.cos(a) * dist, 2.1, k.z + Math.sin(a) * dist);
      this.look.set(k.x, 1.3, k.z);
      cam.lookAt(this.look);
      return;
    }
    this.card.hidden = true;

    // swoop from in front of the grid, up and over, to the chase camera
    const f = ease(Math.min(1, (tDrivers - total) / SWOOP));
    const lead = this.race.racers[0].kart;
    const fx = Math.cos(lead.h);
    const fz = Math.sin(lead.h);
    const from = new THREE.Vector3(lead.x + fx * 22, 9, lead.z + fz * 22);
    const end = this.endPose();
    const mid = new THREE.Vector3(lead.x, 16, lead.z);
    // quadratic Bézier through a high point above the grid
    const p = from.clone().multiplyScalar((1 - f) ** 2).add(mid.multiplyScalar(2 * (1 - f) * f)).add(end.pos.clone().multiplyScalar(f * f));
    cam.position.copy(p);
    const gridLook = new THREE.Vector3(lead.x, 1, lead.z);
    cam.lookAt(gridLook.lerp(end.look, f));
  }

  dispose() {
    this.el.remove();
  }
}
