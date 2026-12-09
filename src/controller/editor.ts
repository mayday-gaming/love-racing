// Driver editor: option rows + a live 3D preview of the kart and chibi.

import * as THREE from "three";
import { buildKart, type KartMesh } from "../game/render/kartMesh";
import { loadKarts } from "../game/render/models";
import type { KartState } from "../game/sim/kart";
import {
  BEARDS,
  GLASSES,
  HAIR_COLORS,
  HAIR_STYLES,
  KARTS,
  OUTFIT_COLORS,
  SKIN_TONES,
  type Look,
} from "../shared/look";

const COLOR_NAMES: Record<string, string> = {
  "#1f1a1c": "nero",
  "#4a2f24": "castano scuro",
  "#7a4b2a": "castano",
  "#c98d4b": "castano chiaro",
  "#e8c36a": "biondo",
  "#b8462e": "rosso",
  "#9a9aa6": "grigio",
  "#ff7fa8": "rosa",
  "#ff4f7b": "fragola",
  "#2fd3c5": "menta",
  "#ffc93c": "sole",
  "#7b6cff": "lavanda",
  "#3f8cff": "blu",
  "#43c46e": "verde",
  "#ff8a3c": "arancio",
  "#f6efe6": "panna",
  "#2a2638": "notte",
};

type Key = keyof Omit<Look, "wings">;

type Option = string | { id: string; label: string; color?: string };

interface Row {
  key: Key;
  label: string;
  kind: "chips" | "swatches";
  options: readonly Option[];
}

const ROWS: Row[] = [
  { key: "hair", label: "Capelli", kind: "chips", options: HAIR_STYLES },
  { key: "hairColor", label: "Colore capelli", kind: "swatches", options: HAIR_COLORS },
  { key: "skin", label: "Carnagione", kind: "swatches", options: SKIN_TONES },
  { key: "glasses", label: "Occhiali", kind: "chips", options: GLASSES },
  { key: "beard", label: "Barba", kind: "chips", options: BEARDS },
  { key: "suit", label: "Tuta", kind: "swatches", options: OUTFIT_COLORS },
  { key: "kart", label: "Kart", kind: "swatches", options: KARTS },
];

export interface Editor {
  el: HTMLElement;
  look(): Look;
  /** start/stop rendering (pause when hidden to save battery) */
  setActive(on: boolean): void;
}

export function createEditor(initial: Look, onChange?: (look: Look) => void): Editor {
  let look = { ...initial };

  const el = document.createElement("div");
  el.className = "editor";
  el.innerHTML = `<div class="preview"><canvas aria-label="Anteprima del pilota"></canvas><p class="preview-hint">Trascina per girarlo</p></div><div class="editor-rows"></div>`;
  const rowsEl = el.querySelector(".editor-rows") as HTMLElement;

  for (const row of ROWS) {
    const group = document.createElement("fieldset");
    group.className = "editor-row";
    group.innerHTML = `<legend>${row.label}</legend><div class="editor-options ${row.kind}"></div>`;
    const opts = group.querySelector(".editor-options") as HTMLElement;
    for (const o of row.options) {
      const value = typeof o === "string" ? o : o.id;
      const swatchColor = typeof o === "string" ? o : (o.color ?? value);
      const name = typeof o === "string" ? (COLOR_NAMES[value] ?? value) : o.label;
      const b = document.createElement("button");
      b.type = "button";
      b.dataset.value = value;
      if (row.kind === "swatches") {
        b.className = "swatch";
        b.style.setProperty("--sw", swatchColor);
        b.setAttribute("aria-label", `${row.label}: ${name}`);
      } else {
        b.className = "chip";
        b.textContent = name;
      }
      b.addEventListener("click", () => {
        look = { ...look, [row.key]: value };
        faceFront();
        sync();
        rebuild();
        onChange?.(look);
      });
      opts.append(b);
    }
    rowsEl.append(group);
  }

  const sync = () => {
    rowsEl.querySelectorAll<HTMLElement>(".editor-row").forEach((g, i) => {
      const key = ROWS[i].key;
      g.querySelectorAll<HTMLButtonElement>("button").forEach((b) =>
        b.setAttribute("aria-pressed", String(b.dataset.value === look[key])),
      );
    });
  };
  sync();

  // --- 3D preview ---------------------------------------------------------
  const canvas = el.querySelector("canvas") as HTMLCanvasElement;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const scene = new THREE.Scene();
  scene.add(new THREE.HemisphereLight("#ffe6ef", "#6b5f8f", 2.2));
  const sun = new THREE.DirectionalLight("#fff1dc", 1.4);
  sun.position.set(3, 5, 4);
  scene.add(sun);
  const disc = new THREE.Mesh(new THREE.CircleGeometry(2.4, 40), new THREE.MeshBasicMaterial({ color: "#282340" }));
  disc.rotation.x = -Math.PI / 2;
  scene.add(disc);
  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  camera.position.set(3.9, 2.4, 3.9);
  camera.lookAt(-0.1, 0.95, 0);

  const kartState: KartState = {
    x: 0, z: 0, h: 0, vx: 0, vz: 0, speed: 0, hint: 0, s: 0, lateral: 0,
    offRoad: false, steerVis: 0, drift: 0, wheelSpin: 0, power: 1,
    spin: 0, boost: 0, shield: 0, spinVis: 0, mud: false, driftDir: 0, driftCharge: 0, miniTurbo: 0, turbos: 0, cc: 1, y: 0, vy: 0, air: false, onRamp: false, tricked: false, trickTime: 0, tricks: 0, driftHeld: false,
  };
  const turntable = new THREE.Group();
  scene.add(turntable);
  let mesh: KartMesh | null = null;

  const rebuild = () => {
    if (mesh) {
      turntable.remove(mesh.root);
      mesh.root.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    }
    mesh = buildKart(look, "", "#ffffff");
    mesh.tag.visible = false;
    turntable.add(mesh.root);
  };
  rebuild();
  loadKarts().then(rebuild); // swap in the Kenney kart once it has loaded

  // turntable angle at which the driver looks at the camera
  const FRONT = -Math.PI / 4 - 0.25;
  let angle = FRONT;
  let target: number | null = null;
  let dragX: number | null = null;
  let idle = 0;
  function faceFront() {
    // nearest equivalent of FRONT to the current angle
    target = FRONT + Math.round((angle - FRONT) / (Math.PI * 2)) * Math.PI * 2;
    idle = 0;
  }
  canvas.addEventListener("pointerdown", (e) => {
    dragX = e.clientX;
    canvas.setPointerCapture(e.pointerId);
  });
  canvas.addEventListener("pointermove", (e) => {
    if (dragX === null) return;
    angle += (e.clientX - dragX) * 0.012;
    target = null;
    dragX = e.clientX;
    idle = 0;
  });
  const endDrag = () => (dragX = null);
  canvas.addEventListener("pointerup", endDrag);
  canvas.addEventListener("pointercancel", endDrag); // the page took over to scroll

  let raf = 0;
  let last = performance.now();
  const frame = (now: number) => {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (w && h && (canvas.width !== Math.round(w * renderer.getPixelRatio()) || canvas.height !== Math.round(h * renderer.getPixelRatio()))) {
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    }
    idle += dt;
    if (target !== null) {
      angle += (target - angle) * Math.min(1, dt * 8);
      if (Math.abs(target - angle) < 0.001) target = null;
    } else if (dragX === null && idle > 4) {
      angle += dt * 0.45;
    }
    turntable.rotation.y = angle;
    mesh?.update(kartState, now / 1000, "grid");
    renderer.render(scene, camera);
  };

  return {
    el,
    look: () => ({ ...look }),
    setActive(on) {
      cancelAnimationFrame(raf);
      if (on) {
        last = performance.now();
        raf = requestAnimationFrame(frame);
      }
    },
  };
}
