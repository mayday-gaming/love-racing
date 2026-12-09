// Meshes for items and hazards, kept in sync with the simulation.

import * as THREE from "three";
import type { Items } from "../sim/items";
import type { Racer } from "../sim/race";
import { toon } from "./driver";
import { buildBike } from "./scanno";
import { egret, highlandCow, nessie, reindeer, sheep, swan, type Creature } from "./animals";

function canvasTexture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function heartShape(size: number): THREE.Shape {
  const s = size / 2;
  const h = new THREE.Shape();
  h.moveTo(0, -s);
  h.bezierCurveTo(-s * 0.2, -s * 0.55, -s, -s * 0.2, -s, s * 0.35);
  h.bezierCurveTo(-s, s * 0.85, -s * 0.35, s * 1.05, 0, s * 0.55);
  h.bezierCurveTo(s * 0.35, s * 1.05, s, s * 0.85, s, s * 0.35);
  h.bezierCurveTo(s, -s * 0.2, s * 0.2, -s * 0.55, 0, -s);
  return h;
}

function heartMesh(size: number, color: string): THREE.Mesh {
  const geo = new THREE.ExtrudeGeometry(heartShape(size), {
    depth: size * 0.3,
    bevelEnabled: true,
    bevelSize: size * 0.06,
    bevelThickness: size * 0.06,
    bevelSegments: 2,
  });
  geo.center();
  return new THREE.Mesh(geo, new THREE.MeshToonMaterial({ color, emissive: color, emissiveIntensity: 0.25 }));
}

function giftBox(): THREE.Group {
  const g = new THREE.Group();
  const face = canvasTexture(128, 128, (ctx) => {
    ctx.fillStyle = "#ff6f98";
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = "#ffd6e3";
    ctx.fillRect(54, 0, 20, 128);
    ctx.fillRect(0, 54, 128, 20);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 76px Bungee, Impact, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 10;
    ctx.strokeStyle = "#c2185b";
    ctx.strokeText("?", 64, 70);
    ctx.fillText("?", 64, 70);
  });
  const box = new THREE.Mesh(
    new THREE.BoxGeometry(1.3, 1.3, 1.3),
    new THREE.MeshToonMaterial({ map: face, transparent: true, opacity: 0.92, emissive: "#ff4f7b", emissiveIntensity: 0.15 }),
  );
  g.add(box);
  const bow = heartMesh(0.55, "#ffffff");
  bow.position.y = 0.85;
  g.add(bow);
  return g;
}

function arrowMesh(): THREE.Group {
  const g = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.2, 8), toon("#f6efe6"));
  shaft.rotation.z = Math.PI / 2;
  g.add(shaft);
  const tip = heartMesh(0.6, "#ff2e63");
  tip.rotation.y = Math.PI / 2;
  tip.rotation.z = -Math.PI / 2; // heart point forward (+x)
  tip.position.x = 1.25;
  g.add(tip);
  for (const a of [0, Math.PI / 2]) {
    const f = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.02, 0.35), toon("#ff9ebc"));
    f.position.x = -1.0;
    f.rotation.x = a;
    g.add(f);
  }
  g.position.y = 1;
  return g;
}

function chocoMesh(): THREE.Group {
  const g = new THREE.Group();
  const box = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.45, 20), toon("#6b3a24"));
  box.position.y = 0.25;
  g.add(box);
  const ribbon = new THREE.Mesh(new THREE.BoxGeometry(1.55, 0.47, 0.18), toon("#ff4f7b"));
  ribbon.position.y = 0.26;
  g.add(ribbon);
  const ribbon2 = ribbon.clone();
  ribbon2.rotation.y = Math.PI / 2;
  g.add(ribbon2);
  const h = heartMesh(0.4, "#ff4f7b");
  h.position.y = 0.65;
  g.add(h);
  return g;
}

export class ItemsRender {
  readonly group = new THREE.Group();
  private boxes: THREE.Group[] = [];
  private projectiles = new Map<number, THREE.Object3D>();
  private traps = new Map<number, THREE.Object3D>();
  private crossers: Creature[] = [];
  private shields = new Map<number, THREE.Mesh>();
  private padMats: THREE.MeshBasicMaterial[] = [];

  constructor(private items: Items, racers: Racer[]) {
    for (const b of items.boxes) {
      const m = giftBox();
      m.position.set(b.x, 1.3, b.z);
      this.group.add(m);
      this.boxes.push(m);
    }

    // turbo pads: glowing chevrons on the road
    const chevrons = canvasTexture(256, 256, (ctx) => {
      ctx.fillStyle = "#ffc93c";
      ctx.fillRect(0, 0, 256, 256);
      ctx.fillStyle = "#ff4f7b";
      for (const y of [30, 110, 190]) {
        ctx.beginPath();
        ctx.moveTo(30, y + 60);
        ctx.lineTo(128, y);
        ctx.lineTo(226, y + 60);
        ctx.lineTo(226, y + 90);
        ctx.lineTo(128, y + 30);
        ctx.lineTo(30, y + 90);
        ctx.closePath();
        ctx.fill();
      }
    });
    for (const p of items.pads) {
      const mat = new THREE.MeshBasicMaterial({ map: chevrons, transparent: true, opacity: 0.95 });
      this.padMats.push(mat);
      const pad = new THREE.Mesh(new THREE.PlaneGeometry(6, 5), mat);
      pad.rotation.x = -Math.PI / 2;
      pad.rotation.z = -p.h - Math.PI / 2; // chevrons point along the track
      pad.position.set(p.x, 0.065, p.z);
      this.group.add(pad);
    }

    // jump ramps: a striped wedge across the road
    for (const r of items.ramps) {
      const ramp = rampMesh(r.half * 2 + 1, r.len, r.height, chevrons);
      ramp.position.set(r.x, 0, r.z);
      ramp.rotation.y = -r.h;
      this.group.add(ramp);
    }

    // mud puddles
    for (const p of items.puddles) {
      const mud = new THREE.Mesh(new THREE.CircleGeometry(p.r, 24), new THREE.MeshLambertMaterial({ color: "#6b4a2e" }));
      mud.rotation.x = -Math.PI / 2;
      mud.scale.set(1.3, 0.85, 1);
      mud.position.set(p.x, 0.07, p.z);
      this.group.add(mud);
      for (let i = 0; i < 4; i++) {
        const blob = new THREE.Mesh(new THREE.CircleGeometry(p.r * 0.25, 12), new THREE.MeshLambertMaterial({ color: "#4e3420" }));
        blob.rotation.x = -Math.PI / 2;
        blob.position.set(p.x + Math.cos(i * 1.7) * p.r * 0.5, 0.075, p.z + Math.sin(i * 1.7) * p.r * 0.4);
        this.group.add(blob);
      }
    }

    let seed = 99;
    const rand = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (const c of items.crossers) {
      let creature: Creature;
      if (c.kind === "bike") {
        const bike = buildBike(rand, 1);
        creature = { root: bike.root, update: (t, moving) => bike.update(t, moving) };
      } else {
        creature = { swan, sheep, cow: highlandCow, nessie, egret, reindeer }[c.kind]();
      }
      this.group.add(creature.root);
      this.crossers.push(creature);
    }

    for (const r of racers) {
      const bubble = new THREE.Mesh(
        new THREE.SphereGeometry(2.3, 24, 16),
        new THREE.MeshBasicMaterial({ color: "#ff8fb4", transparent: true, opacity: 0.22, depthWrite: false }),
      );
      bubble.visible = false;
      this.group.add(bubble);
      this.shields.set(r.id, bubble);
    }
  }

  update(t: number, raceTime: number, racers: Racer[]) {
    this.items.boxes.forEach((b, i) => {
      const m = this.boxes[i];
      const present = b.respawnAt <= raceTime;
      m.visible = present;
      m.rotation.y = t * 1.6 + i;
      m.rotation.x = Math.sin(t * 1.3 + i) * 0.25;
      m.position.y = 1.3 + Math.sin(t * 2.4 + i) * 0.18;
      // pop back in when respawning
      const since = raceTime - b.respawnAt;
      const sc = present ? Math.min(1, 0.2 + Math.max(0, since) * 3) : 0;
      m.scale.setScalar(sc || 1);
    });

    // projectiles: create, move, remove
    const alive = new Set<number>();
    for (const p of this.items.projectiles) {
      alive.add(p.id);
      let m = this.projectiles.get(p.id);
      if (!m) {
        m = p.kind === "arrow" ? arrowMesh() : heartMesh(1.1, "#ff2e63");
        this.group.add(m);
        this.projectiles.set(p.id, m);
      }
      m.position.set(p.x, p.kind === "arrow" ? 1.1 + Math.sin(t * 12) * 0.08 : 0.9 + Math.abs(Math.sin(t * 9)) * 0.6, p.z);
      if (p.kind === "arrow") m.rotation.y = -p.h;
      else m.rotation.set(0, t * 6, 0);
    }
    for (const [id, m] of this.projectiles) {
      if (!alive.has(id)) {
        this.group.remove(m);
        this.projectiles.delete(id);
      }
    }

    const trapsAlive = new Set<number>();
    for (const tr of this.items.traps) {
      trapsAlive.add(tr.id);
      let m = this.traps.get(tr.id);
      if (!m) {
        m = chocoMesh();
        m.position.set(tr.x, 0, tr.z);
        this.group.add(m);
        this.traps.set(tr.id, m);
      }
      m.rotation.y = t * 0.8;
      const drop = Math.min(1, tr.age * 4);
      m.position.y = (1 - drop) * 1.2;
    }
    for (const [id, m] of this.traps) {
      if (!trapsAlive.has(id)) {
        this.group.remove(m);
        this.traps.delete(id);
      }
    }

    this.items.crossers.forEach((c, i) => {
      const m = this.crossers[i];
      m.root.position.set(c.x, 0, c.z);
      m.root.rotation.y = -c.h;
      m.update(t, c.moving);
    });

    for (const r of racers) {
      const s = this.shields.get(r.id)!;
      s.visible = r.kart.shield > 0;
      if (s.visible) {
        s.position.set(r.kart.x, 1.2, r.kart.z);
        const flicker = r.kart.shield < 1.5 ? (Math.sin(t * 30) > 0 ? 1 : 0.3) : 1;
        (s.material as THREE.MeshBasicMaterial).opacity = 0.22 * flicker;
        s.scale.setScalar(1 + Math.sin(t * 5) * 0.03);
      }
    }

    // pads shimmer
    const glow = 0.75 + Math.sin(t * 8) * 0.2;
    this.padMats.forEach((m) => (m.opacity = glow));
  }
}

/** Wedge rising along +x from (−len, 0) to (0, height); the top carries the texture. */
function rampMesh(width: number, len: number, height: number, tex: THREE.Texture) {
  const g = new THREE.Group();
  const hw = width / 2;
  const top = new THREE.BufferGeometry();
  // two triangles on the slope; uv repeats the chevrons across the width
  const rep = Math.round(width / 4);
  top.setAttribute("position", new THREE.Float32BufferAttribute([
    -len, 0.02, -hw, 0, height, -hw, 0, height, hw,
    -len, 0.02, -hw, 0, height, hw, -len, 0.02, hw,
  ], 3));
  // u runs across the road (repeated), v up the slope so the chevrons point at the lip
  top.setAttribute("uv", new THREE.Float32BufferAttribute([0, 0, 0, 1, rep, 1, 0, 0, rep, 1, rep, 0], 2));
  top.computeVertexNormals();
  const t = tex.clone();
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.needsUpdate = true;
  g.add(new THREE.Mesh(top, new THREE.MeshLambertMaterial({ map: t, side: THREE.DoubleSide })));
  // vertical face at the lip and the two side triangles
  const sides = new THREE.BufferGeometry();
  sides.setAttribute("position", new THREE.Float32BufferAttribute([
    0, 0, -hw, 0, height, -hw, 0, height, hw,
    0, 0, -hw, 0, height, hw, 0, 0, hw,
    -len, 0, -hw, 0, 0, -hw, 0, height, -hw,
    -len, 0, hw, 0, height, hw, 0, 0, hw,
  ], 3));
  sides.computeVertexNormals();
  g.add(new THREE.Mesh(sides, new THREE.MeshLambertMaterial({ color: "#ff4f7b", side: THREE.DoubleSide })));
  // a white lip so you can see where to take off
  const lip = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.12, width), new THREE.MeshLambertMaterial({ color: "#ffffff" }));
  lip.position.set(-0.18, height + 0.02, 0);
  g.add(lip);
  return g;
}
