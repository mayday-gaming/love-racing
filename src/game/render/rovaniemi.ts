// Rovaniemi, Lapland, at Christmas: snow everywhere, Santa Claus Village with
// its log cabins and fairy lights, the big Christmas tree, the Arctic Circle
// line across the road, reindeer, snowmen, a sleigh, the frozen Kemijoki with
// the Lumberjack's Candle bridge, snowy pines and the northern lights.

import * as THREE from "three";
import type { Track } from "../sim/track";
import type { Scenery } from "./theme";
import { flat, mountain, rng } from "./scanno";
import { hill, polygonMesh, shorePolygon } from "./kit";
import { insidePolygon } from "../sim/scenery";
import { reindeer, type Creature } from "./animals";

const LIGHTS = ["#ff4f4f", "#ffd34f", "#4fd1ff", "#7dff6a", "#ff7ad9"];

/** A log cabin with a thick snowy roof; its front faces −z. */
function cabin(rand: () => number, w = 9, d = 7, red = false): { g: THREE.Group; bulbs: THREE.Vector3[] } {
  const g = new THREE.Group();
  const logs = flat(red ? "#9b2f2a" : rand() < 0.5 ? "#7a5236" : "#6a452d");
  const h = 4 + rand() * 1.5;
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), logs);
  body.position.y = h / 2;
  g.add(body);
  // log ends at the corners
  for (const [x, z] of [
    [-w / 2, -d / 2],
    [w / 2, -d / 2],
    [-w / 2, d / 2],
    [w / 2, d / 2],
  ]) {
    const end = new THREE.Mesh(new THREE.BoxGeometry(0.7, h, 0.7), flat("#5a3a24"));
    end.position.set(x, h / 2, z);
    g.add(end);
  }
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.01, d * 0.8, 3.4, 4), flat("#f7fbff"));
  roof.rotation.y = Math.PI / 4;
  roof.scale.set(w / d, 1, 1);
  roof.position.y = h + 1.7;
  g.add(roof);
  const win = new THREE.MeshLambertMaterial({ color: "#ffd98a", emissive: "#ffb347", emissiveIntensity: 0.9 });
  for (const x of [-w / 4, w / 4]) {
    const wm = new THREE.Mesh(new THREE.BoxGeometry(1.3, 1.2, 0.12), win);
    wm.position.set(x, h * 0.55, -d / 2 - 0.06);
    g.add(wm);
  }
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.2, 2.2, 0.12), flat("#3a2418"));
  door.position.set(0, 1.1, -d / 2 - 0.06);
  g.add(door);
  // fairy lights along the eaves
  const bulbs: THREE.Vector3[] = [];
  for (let i = 0; i <= 10; i++) bulbs.push(new THREE.Vector3(-w / 2 + (i / 10) * w, h + 0.1, -d / 2 - 0.4));
  return { g, bulbs };
}

function christmasTree(): THREE.Group {
  const g = new THREE.Group();
  const green = flat("#1f5a3a");
  const snow = flat("#f7fbff");
  for (let i = 0; i < 4; i++) {
    const r = 7 - i * 1.5;
    const layer = new THREE.Mesh(new THREE.ConeGeometry(r, 7, 9), i % 2 ? green : flat("#24663f"));
    layer.position.y = 4 + i * 4.2;
    g.add(layer);
    const cap = new THREE.Mesh(new THREE.ConeGeometry(r * 0.5, 2, 9), snow);
    cap.position.y = 6.6 + i * 4.2;
    g.add(cap);
  }
  const star = new THREE.Mesh(
    new THREE.OctahedronGeometry(1.4, 0),
    new THREE.MeshLambertMaterial({ color: "#ffe066", emissive: "#ffcc00", emissiveIntensity: 1 }),
  );
  star.position.y = 22;
  star.name = "star";
  g.add(star);
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 1, 2, 8), flat("#5a3a24"));
  trunk.position.y = 1;
  g.add(trunk);
  for (let i = 0; i < 5; i++) {
    const gift = new THREE.Mesh(new THREE.BoxGeometry(1.4, 1.2, 1.4), flat(LIGHTS[i]));
    const a = i * 1.3;
    gift.position.set(Math.cos(a) * 3.2, 0.6, Math.sin(a) * 3.2);
    gift.rotation.y = a;
    g.add(gift);
  }
  return g;
}

function snowman(): THREE.Group {
  const g = new THREE.Group();
  const snow = flat("#f7fbff");
  for (const [y, r] of [
    [0.9, 1.1],
    [2.4, 0.8],
    [3.5, 0.55],
  ]) {
    const b = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), snow);
    b.position.y = y;
    g.add(b);
  }
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.6, 6), flat("#ff8a3c"));
  nose.rotation.z = -Math.PI / 2;
  nose.position.set(0.75, 3.5, 0);
  g.add(nose);
  const scarf = new THREE.Mesh(new THREE.TorusGeometry(0.6, 0.15, 6, 12), flat("#d9283a"));
  scarf.rotation.x = Math.PI / 2;
  scarf.position.y = 3.05;
  g.add(scarf);
  const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.45, 0.7, 10), flat("#1d1a2e"));
  hat.position.y = 4.25;
  g.add(hat);
  return g;
}

function sleigh(): THREE.Group {
  const g = new THREE.Group();
  const red = flat("#c8202f");
  const gold = flat("#e8b84a");
  const body = new THREE.Mesh(new THREE.BoxGeometry(4, 1.6, 2.2), red);
  body.position.y = 1.4;
  g.add(body);
  const back = new THREE.Mesh(new THREE.BoxGeometry(0.6, 1.6, 2.2), red);
  back.position.set(-1.8, 2.6, 0);
  g.add(back);
  for (const z of [-1.1, 1.1]) {
    const runner = new THREE.Mesh(new THREE.TorusGeometry(2.4, 0.1, 6, 16, Math.PI * 0.6), gold);
    runner.position.set(0.3, 2.4, z);
    runner.rotation.z = Math.PI + 0.3;
    g.add(runner);
  }
  const sack = new THREE.Mesh(new THREE.SphereGeometry(0.9, 10, 8), flat("#8b6a44"));
  sack.position.set(-0.8, 2.6, 0);
  g.add(sack);
  return g;
}

/** The Arctic Circle: a painted line across the road and a signpost. */
function arcticCircle(track: Track, s: number): THREE.Group {
  const g = new THREE.Group();
  const a = track.at(s);
  const h = Math.atan2(a.tz, a.tx);
  const line = new THREE.Mesh(
    new THREE.PlaneGeometry(1.2, track.def.width + 30),
    new THREE.MeshBasicMaterial({ color: "#e8f6ff" }),
  );
  line.rotation.x = -Math.PI / 2;
  line.rotation.z = -h;
  line.position.set(a.x, 0.07, a.z);
  g.add(line);
  const blue = new THREE.Mesh(
    new THREE.PlaneGeometry(0.4, track.def.width + 30),
    new THREE.MeshBasicMaterial({ color: "#2a7fd4" }),
  );
  blue.rotation.x = -Math.PI / 2;
  blue.rotation.z = -h;
  blue.position.set(a.x, 0.075, a.z);
  g.add(blue);
  // signpost with a little globe, beside the road
  const side = track.pointAt(s, track.limit + 2);
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.25, 6, 8), flat("#2a7fd4"));
  post.position.set(side.x, 3, side.z);
  const globe = new THREE.Mesh(
    new THREE.SphereGeometry(1.1, 14, 10),
    new THREE.MeshLambertMaterial({ color: "#7fc4ff", emissive: "#1d5fa8", emissiveIntensity: 0.5 }),
  );
  globe.position.set(side.x, 6.8, side.z);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(1.5, 0.08, 6, 24), flat("#ffe066"));
  ring.position.copy(globe.position);
  ring.rotation.x = Math.PI / 2;
  g.add(post, globe, ring);
  return g;
}

/** Jätkänkynttilä: the Lumberjack's Candle bridge, a pylon with a flame on top. */
function candleBridge(length: number): THREE.Group {
  const g = new THREE.Group();
  const deck = new THREE.Mesh(new THREE.BoxGeometry(length, 1.4, 10), flat("#9aa3ad"));
  deck.position.y = 8;
  g.add(deck);
  for (const x of [-length / 2 + 6, length / 2 - 6]) {
    const pier = new THREE.Mesh(new THREE.BoxGeometry(4, 8, 8), flat("#8a929b"));
    pier.position.set(x, 4, 0);
    g.add(pier);
  }
  const pylon = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.8, 30, 8), flat("#c9ced3"));
  pylon.position.y = 23;
  g.add(pylon);
  const flame = new THREE.Mesh(
    new THREE.ConeGeometry(1.6, 4.5, 10),
    new THREE.MeshLambertMaterial({ color: "#ffb347", emissive: "#ff7a1a", emissiveIntensity: 1 }),
  );
  flame.position.y = 40.5;
  flame.name = "flame";
  g.add(flame);
  return g;
}

/** Curtains of green and pink light high in the sky. */
function aurora(): { group: THREE.Group; update(t: number): void } {
  const group = new THREE.Group();
  const curtains: { mesh: THREE.Mesh; base: Float32Array; phase: number }[] = [];
  const colors = ["#4dffb0", "#7affd6", "#ff7ad9"];
  for (let i = 0; i < 4; i++) {
    const geo = new THREE.PlaneGeometry(800, 110, 40, 1);
    const mat = new THREE.MeshBasicMaterial({
      color: colors[i % colors.length],
      transparent: true,
      opacity: i === 3 ? 0.18 : 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      fog: false,
    });
    const mesh = new THREE.Mesh(geo, mat);
    // two curtains to the north over the river, two to the south over the fells
    const north = i < 2;
    mesh.position.set(-100 + i * 90, 210 + i * 18, north ? -600 + i * 60 : 700 - (i - 2) * 60);
    mesh.rotation.y = 0.15 * (i - 1.5);
    mesh.rotation.x = -0.2;
    mesh.userData.dynamic = true;
    group.add(mesh);
    curtains.push({ mesh, base: (geo.attributes.position.array as Float32Array).slice(), phase: i * 1.7 });
  }
  return {
    group,
    update(t) {
      for (const c of curtains) {
        const pos = c.mesh.geometry.attributes.position as THREE.BufferAttribute;
        for (let v = 0; v < pos.count; v++) {
          const x = c.base[v * 3];
          pos.setZ(v, Math.sin(x * 0.012 + t * 0.4 + c.phase) * 40 + Math.sin(x * 0.031 - t * 0.7) * 12);
        }
        pos.needsUpdate = true;
        (c.mesh.material as THREE.MeshBasicMaterial).opacity = 0.18 + Math.sin(t * 0.5 + c.phase) * 0.1;
      }
    },
  };
}

export function buildRovaniemi(track: Track): Scenery {
  const group = new THREE.Group();
  const rand = rng(1985); // Santa Claus Village opened in 1985

  // --- the frozen Kemijoki to the north, with the candle bridge across it
  const river = shorePolygon(track, { side: -1, x0: -520, x1: 520, far: -200, clearance: 10, open: -40 });
  group.add(polygonMesh(river, new THREE.MeshLambertMaterial({ color: "#d4e8f3", emissive: "#5f8fb0", emissiveIntensity: 0.15 }), 0.03));
  const bridge = candleBridge(260);
  bridge.position.set(80, 0, -150);
  group.add(bridge);
  const flame = bridge.getObjectByName("flame") as THREE.Mesh;
  bridge.userData.dynamic = true;

  // --- Santa Claus Village inside the loop
  const bulbs: { p: THREE.Vector3; c: number }[] = [];
  const village: THREE.Box2[] = [];
  const place = (g: THREE.Group, x: number, z: number, r: number, rot = 0) => {
    g.position.set(x, 0, z);
    g.rotation.y = rot;
    group.add(g);
    village.push(new THREE.Box2(new THREE.Vector2(x - r, z - r), new THREE.Vector2(x + r, z + r)));
  };
  // the main house (post office), red and bigger
  {
    const { g, bulbs: b } = cabin(rand, 18, 12, true);
    const sx = -20;
    const sz = 75;
    place(g, sx, sz, 11, 0);
    b.forEach((p, i) => bulbs.push({ p: p.add(new THREE.Vector3(sx, 0, sz)), c: i % LIGHTS.length }));
  }
  for (let tries = 0, n = 0; n < 14 && tries < 500; tries++) {
    const hx = -140 + rand() * 260;
    const hz = 20 + rand() * 140;
    if (Math.abs(track.project(hx, hz).lateral) < track.limit + 8) continue;
    if (village.some((b) => hx > b.min.x - 5 && hx < b.max.x + 5 && hz > b.min.y - 5 && hz < b.max.y + 5)) continue;
    const rot = Math.round(rand() * 4) * (Math.PI / 2);
    const { g, bulbs: b } = cabin(rand, 7 + rand() * 4, 6 + rand() * 2);
    place(g, hx, hz, 6, rot);
    const m = new THREE.Matrix4().makeRotationY(rot);
    b.forEach((p, i) => bulbs.push({ p: p.applyMatrix4(m).add(new THREE.Vector3(hx, 0, hz)), c: (i + n) % LIGHTS.length }));
    n++;
  }
  const tree = christmasTree();
  place(tree, 40, 95, 9);
  const star = tree.getObjectByName("star") as THREE.Mesh;
  tree.userData.dynamic = true;
  const sl = sleigh();
  place(sl, -50, 60, 4, 0.4);
  for (let i = 0; i < 6; i++) {
    const s = snowman();
    let x = 0;
    let z = 0;
    for (let k = 0; k < 40; k++) {
      x = -160 + rand() * 320;
      z = 10 + rand() * 170;
      if (Math.abs(track.project(x, z).lateral) > track.limit + 5) break;
    }
    place(s, x, z, 2, rand() * 6);
  }
  // all fairy lights in one instanced mesh per colour
  const bulbGeo = new THREE.SphereGeometry(0.18, 6, 5);
  LIGHTS.forEach((col, ci) => {
    const mine = bulbs.filter((b) => b.c === ci);
    const mesh = new THREE.InstancedMesh(bulbGeo, new THREE.MeshBasicMaterial({ color: col }), mine.length);
    mine.forEach((b, i) => mesh.setMatrixAt(i, new THREE.Matrix4().makeTranslation(b.p.x, b.p.y, b.p.z)));
    group.add(mesh);
  });

  // reindeer resting by the village
  const herd: Creature[] = [];
  for (let i = 0; i < 6; i++) {
    const r = reindeer();
    r.root.position.set(-90 + i * 6 + rand() * 3, 0, 130 + rand() * 10);
    r.root.rotation.y = rand() * Math.PI * 2;
    r.root.userData.dynamic = true;
    group.add(r.root);
    herd.push(r);
  }
  const fence = flat("#6a452d");
  for (let i = 0; i < 12; i++) {
    const p = new THREE.Mesh(new THREE.BoxGeometry(0.25, 1.4, 0.25), fence);
    p.position.set(-96 + i * 4, 0.7, 124);
    group.add(p);
  }

  // the Arctic Circle crosses the road on the back straight
  group.add(arcticCircle(track, track.length * 0.5));

  // --- snowy fells all around
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    const m = mountain(rand, 130 + rand() * 70, 70 + rand() * 60, true);
    m.position.set(Math.cos(a) * 620, m.position.y, 60 + Math.sin(a) * 560);
    group.add(m);
  }
  for (let i = 0; i < 7; i++) {
    const h = hill(40 + rand() * 30, 12 + rand() * 8, "#eef4f8");
    h.position.set(-280 + i * 90 + rand() * 20, 0, 260 + rand() * 60);
    group.add(h);
  }

  const lights = aurora();
  group.add(lights.group);

  function blocked(bx: number, bz: number): boolean {
    if (insidePolygon(bx, bz, river)) return true;
    if (Math.abs(track.project(bx, bz).lateral) < track.limit + 3) return true;
    if (village.some((b) => bx > b.min.x - 3 && bx < b.max.x + 3 && bz > b.min.y - 3 && bz < b.max.y + 3)) return true;
    if (bx > -100 && bx < -40 && bz > 120 && bz < 150) return true; // the reindeer pen
    return false;
  }

  return {
    group,
    blocked,
    viewpoint: { pos: new THREE.Vector3(-60, 40, -120), look: new THREE.Vector3(20, 12, 90) },
    sky: { top: "#1c2a5a", horizon: "#8fa6cf" },
    light: { sky: "#cfe0ff", ground: "#e9f1f7", intensity: 1.5, sun: "#ffd9b0" },
    ground: "#eef4f8",
    edge: () => "snow",
    weather: "snow",
    woods: {
      count: 360,
      pineShare: 0.85,
      // snow-laden spruces and birches
      pine: ["#1f4a37", "#2a5a44", "#dfeae8"],
      broad: ["#e8eef2", "#d7e2e6"],
      area: [-330, -60, 660, 380],
    },
    update(t) {
      lights.update(t);
      herd.forEach((r) => r.update(t, false));
      star.rotation.y = t * 0.8;
      (star.material as THREE.MeshLambertMaterial).emissiveIntensity = 0.8 + Math.sin(t * 3) * 0.3;
      flame.scale.y = 1 + Math.sin(t * 9) * 0.08;
    },
  };
}
