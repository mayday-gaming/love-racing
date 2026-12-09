// The 3D backdrop behind the lobby menu: a slow flyover of the track being
// chosen, and on the grid page the drivers' karts on the start line with the
// camera circling them.

import * as THREE from "three";
import { Track } from "./sim/track";
import { trackById } from "./sim/tracks";
import { createKart } from "./sim/kart";
import { buildWorld, type World } from "./render/world";
import { buildKart, type KartMesh } from "./render/kartMesh";
import type { Participant } from "./sim/race";

export class MenuScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.PerspectiveCamera(50, 1, 0.5, 1800);
  private worlds = new Map<string, { world: World; track: Track }>();
  private current: { world: World; track: Track } | null = null;
  private karts: { mesh: KartMesh; kart: ReturnType<typeof createKart> }[] = [];
  private raf = 0;
  private active = true;
  private showcase = false;
  private start = performance.now();
  private lastFrame = 0;

  constructor(private container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1));
    this.renderer.domElement.className = "backdrop-canvas";
    container.append(this.renderer.domElement);
    window.addEventListener("resize", this.resize);
    this.resize();
    this.loop();
  }

  /** Show a track (built once, then cached). */
  setTrack(id: string) {
    const def = trackById(id);
    if (this.current?.track.def.id === def.id) return;
    if (this.current) this.scene.remove(this.current.world.group);
    let entry = this.worlds.get(def.id);
    if (!entry) {
      const track = new Track(def);
      entry = { world: buildWorld(track), track };
      this.worlds.set(def.id, entry);
    }
    this.current = entry;
    this.scene.add(entry.world.group);
    this.scene.fog = new THREE.Fog(new THREE.Color(entry.world.scenery.sky.horizon), 160, 950);
    this.start = performance.now();
    this.placeKarts();
  }

  /** On the grid page: the racers' karts on the line, camera close. null = flyover. */
  setShowcase(participants: Participant[] | null) {
    for (const k of this.karts) this.scene.remove(k.mesh.root);
    this.karts = [];
    this.showcase = !!participants;
    for (const p of participants ?? []) {
      const mesh = buildKart(p.look, p.name, p.color, p.partner);
      mesh.tag.visible = false; // names are on the page already
      this.scene.add(mesh.root);
      this.karts.push({ mesh, kart: createKart(this.current?.track ?? new Track(trackById("scanno")), 0, 0) });
    }
    this.placeKarts();
  }

  private placeKarts() {
    const track = this.current?.track;
    if (!track) return;
    this.karts.forEach((k, i) => {
      const n = this.karts.length;
      Object.assign(k.kart, createKart(track, track.length - 6, (i - (n - 1) / 2) * 4.2));
    });
  }

  /** Stop drawing while a race is on screen. */
  setActive(on: boolean) {
    this.active = on;
    this.container.hidden = !on;
    if (on) this.resize();
  }

  private resize = () => {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  };

  private loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    const now = performance.now();
    // ~30 fps is plenty for a backdrop and keeps the PC cool
    if (!this.active || !this.current || now - this.lastFrame < 33) return;
    this.lastFrame = now;
    const t = (now - this.start) / 1000;
    const { world, track } = this.current;
    world.scenery.update(now / 1000);

    if (this.showcase && this.karts.length) {
      // circle the karts on the grid
      const c = this.karts.reduce((a, k) => a.add(new THREE.Vector3(k.kart.x, 0, k.kart.z)), new THREE.Vector3());
      c.divideScalar(this.karts.length);
      // swing in front of the karts and back; aim low so they sit above the driver cards
      const ahead = Math.atan2(this.karts[0].kart.vz || Math.sin(this.karts[0].kart.h), Math.cos(this.karts[0].kart.h));
      const a = ahead + Math.sin(t * 0.3) * 0.9;
      this.camera.position.set(c.x + Math.cos(a) * 12, 3.6 + Math.sin(t * 0.4) * 0.4, c.z + Math.sin(a) * 12);
      this.camera.lookAt(c.x, -1.8, c.z);
      for (const k of this.karts) k.mesh.update(k.kart, now / 1000, "grid");
    } else {
      // a slow lap above the track, looking a little ahead
      const s = (t * 14) % track.length;
      const p = track.pointAt(s, 0);
      const q = track.pointAt((s + 60) % track.length, 0);
      const vp = world.scenery.viewpoint;
      const mix = 0.25; // lean the camera towards the scenery's best view
      this.camera.position.set(p.x * (1 - mix) + vp.pos.x * mix, 22 + Math.sin(t * 0.2) * 4, p.z * (1 - mix) + vp.pos.z * mix);
      this.camera.lookAt(q.x, 2, q.z);
    }
    this.renderer.render(this.scene, this.camera);
  };

  dispose() {
    cancelAnimationFrame(this.raf);
    window.removeEventListener("resize", this.resize);
    this.renderer.dispose();
  }
}
