// Isle of Skye and Tobermory: the harbour front with its row of brightly
// painted houses, the pier with the ferry, fishing boats and the lighthouse;
// then Skye's moors with dry-stone walls, sheep and Highland cows grazing,
// the Old Man of Storr, the Quiraing's cliffs, the Fairy Pools — and drizzle.

import * as THREE from "three";
import type { Track } from "../sim/track";
import type { Scenery } from "./theme";
import { flat, mountain, rng } from "./scanno";
import { distToPolyline, heather, hill, polygonMesh, riverMesh, shorePolygon } from "./kit";
import { insidePolygon } from "../sim/scenery";
import { highlandCow, sheep, type Creature } from "./animals";

const TOBERMORY = ["#c8413a", "#f2c14e", "#4a7fb5", "#e58fa8", "#f4f1ea", "#6aa36f", "#8a6bb5", "#f08a3c", "#5fb3c9"];

/** One painted house of the harbour front; its front faces −z. */
function harbourHouse(color: string, w: number, h: number, d: number, rand: () => number): { g: THREE.Group; windows: THREE.Vector3[] } {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), flat(color));
  body.position.y = h / 2;
  g.add(body);
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.01, d * 0.72, 2.6, 4), flat("#3f444c"));
  roof.rotation.y = Math.PI / 4;
  roof.scale.set(w / d, 1, 1);
  roof.position.y = h + 1.3;
  g.add(roof);
  for (const x of [-w / 2 + 0.8, w / 2 - 0.8]) {
    const chimney = new THREE.Mesh(new THREE.BoxGeometry(0.8, 2.2, 1.2), flat("#c9c2b4"));
    chimney.position.set(x, h + 1.8, 0);
    g.add(chimney);
  }
  const windows: THREE.Vector3[] = [];
  const floors = Math.round(h / 3.4);
  const cols = Math.max(2, Math.round(w / 2.6));
  for (let f = 0; f < floors; f++) {
    for (let c = 0; c < cols; c++) {
      if (f === 0 && c === Math.floor(cols / 2) && rand() < 0.8) continue; // door
      windows.push(new THREE.Vector3(-w / 2 + (c + 0.5) * (w / cols), 1.8 + f * 3.2, -d / 2 - 0.05));
    }
  }
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.2, 0.15), flat("#2f3a4a"));
  door.position.set(-w / 2 + (Math.floor(cols / 2) + 0.5) * (w / cols), 1.1, -d / 2 - 0.05);
  g.add(door);
  return { g, windows };
}

function ferry(): THREE.Group {
  const g = new THREE.Group();
  const hull = new THREE.Mesh(new THREE.BoxGeometry(36, 4.5, 9), flat("#1f1d22"));
  hull.position.y = 1.4;
  g.add(hull);
  const stripe = new THREE.Mesh(new THREE.BoxGeometry(36.1, 0.6, 9.1), flat("#c8413a"));
  stripe.position.y = 3.2;
  g.add(stripe);
  const upper = new THREE.Mesh(new THREE.BoxGeometry(24, 5, 8), flat("#f4f1ea"));
  upper.position.set(-2, 6, 0);
  g.add(upper);
  const bridge = new THREE.Mesh(new THREE.BoxGeometry(6, 2.4, 8.4), flat("#f4f1ea"));
  bridge.position.set(7, 9.7, 0);
  g.add(bridge);
  const funnel = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.5, 4, 10), flat("#c8413a"));
  funnel.position.set(-6, 10.5, 0);
  g.add(funnel);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(1.32, 1.32, 1, 10), flat("#1f1d22"));
  cap.position.set(-6, 12.9, 0);
  g.add(cap);
  return g;
}

function boat(color: string): THREE.Group {
  const g = new THREE.Group();
  const hull = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 0.9, 6, 8, 1, false, 0, Math.PI), flat(color));
  hull.rotation.z = Math.PI / 2;
  hull.rotation.y = Math.PI / 2;
  hull.position.y = 0.6;
  g.add(hull);
  const cabin = new THREE.Mesh(new THREE.BoxGeometry(1.8, 1.6, 1.8), flat("#f4f1ea"));
  cabin.position.set(-0.5, 1.6, 0);
  g.add(cabin);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 4, 6), flat("#6b4a33"));
  mast.position.set(1, 2.6, 0);
  g.add(mast);
  return g;
}

function lighthouse(): THREE.Group {
  const g = new THREE.Group();
  const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(12, 0), flat("#6e6a62"));
  rock.scale.set(1.4, 0.5, 1.2);
  g.add(rock);
  const tower = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 2.4, 12, 14), flat("#f4f1ea"));
  tower.position.y = 10;
  g.add(tower);
  const gallery = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.5, 0.5, 14), flat("#1f1d22"));
  gallery.position.y = 16.2;
  g.add(gallery);
  const lantern = new THREE.Mesh(
    new THREE.CylinderGeometry(1.3, 1.3, 2, 12),
    new THREE.MeshLambertMaterial({ color: "#ffe9a8", emissive: "#ffcc55", emissiveIntensity: 0.8 }),
  );
  lantern.position.y = 17.5;
  g.add(lantern);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1.4, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), flat("#1f1d22"));
  dome.position.y = 18.5;
  g.add(dome);
  return g;
}

/** The Old Man of Storr: a tall leaning pinnacle beneath a cliff ridge. */
function oldManOfStorr(rand: () => number): THREE.Group {
  const g = new THREE.Group();
  const ridge = mountain(rand, 130, 170, false);
  ridge.scale.set(1.6, 1, 0.7);
  ridge.position.z = -60;
  g.add(ridge);
  const rock = new THREE.MeshLambertMaterial({ color: "#6b665d", flatShading: true });
  for (const [x, h, r, lean] of [
    [0, 70, 6, 0.08],
    [-18, 34, 4, -0.05],
    [14, 26, 3.5, 0.1],
  ]) {
    const geo = new THREE.CylinderGeometry(r * 0.45, r, h, 7, 4);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      pos.setX(i, pos.getX(i) * (0.85 + rand() * 0.3));
      pos.setZ(i, pos.getZ(i) * (0.85 + rand() * 0.3));
    }
    geo.computeVertexNormals();
    const pin = new THREE.Mesh(geo, rock);
    pin.position.set(x, h / 2 + 20, 20);
    pin.rotation.z = lean;
    g.add(pin);
  }
  const slope = hill(60, 26, "#7f9156");
  slope.position.z = 20;
  g.add(slope);
  return g;
}

/** The Quiraing: a line of steep cliffs with green tops. */
function quiraing(rand: () => number): THREE.Group {
  const g = new THREE.Group();
  for (let i = 0; i < 9; i++) {
    const h = 60 + rand() * 50;
    const geo = new THREE.CylinderGeometry(40 + rand() * 20, 55 + rand() * 20, h, 9, 3);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    const colors: number[] = [];
    const top = new THREE.Color("#6f8a4c");
    const cliff = new THREE.Color("#7a7468");
    for (let v = 0; v < pos.count; v++) {
      const y = pos.getY(v);
      const k = 0.85 + rand() * 0.3;
      pos.setX(v, pos.getX(v) * k);
      pos.setZ(v, pos.getZ(v) * k);
      const c = y > h / 2 - 1 ? top : cliff;
      colors.push(c.r, c.g, c.b);
    }
    geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
    m.position.set(i * 75 + rand() * 20, h / 2 - 2, rand() * 40);
    g.add(m);
  }
  return g;
}

export function buildSkye(track: Track): Scenery {
  const group = new THREE.Group();
  const rand = rng(1788); // Tobermory was founded as a fishing port in 1788

  // --- the bay, north of the harbour front
  const bay = shorePolygon(track, { side: -1, x0: -460, x1: 460, far: -720, clearance: 5, open: -26 });
  group.add(polygonMesh(bay, new THREE.MeshLambertMaterial({ color: "#3d6f86", emissive: "#0f2a38", emissiveIntensity: 0.35 }), 0.03));

  // --- the harbour front: a row of painted houses facing the water
  const front = track.at(0);
  const rowZ = track.limit + 4;
  const windows: THREE.Vector3[] = [];
  const houses: THREE.Box2[] = [];
  let x = -172;
  let ci = 0;
  while (x < 44) {
    const w = 6 + rand() * 3;
    const h = 8 + rand() * 4;
    const d = 8;
    // follow the road: find its z at this x
    const p = track.project(x + w / 2, 10);
    const s = track.samples[p.index];
    const z = s.z + rowZ + d / 2;
    const { g, windows: wins } = harbourHouse(TOBERMORY[ci % TOBERMORY.length], w, h, d, rand);
    g.position.set(x + w / 2, 0, z);
    group.add(g);
    for (const wv of wins) windows.push(wv.clone().add(g.position));
    houses.push(new THREE.Box2(new THREE.Vector2(x, z - d / 2), new THREE.Vector2(x + w, z + d / 2)));
    x += w + 0.1;
    ci += 1 + Math.floor(rand() * 2);
  }
  // all windows in two instanced meshes: white frames and dark panes
  const frameGeo = new THREE.BoxGeometry(1.3, 1.6, 0.12);
  const paneGeo = new THREE.BoxGeometry(0.95, 1.25, 0.14);
  const frames = new THREE.InstancedMesh(frameGeo, flat("#f8f6f0"), windows.length);
  const panes = new THREE.InstancedMesh(paneGeo, flat("#2e3b4e"), windows.length);
  windows.forEach((wv, i) => {
    frames.setMatrixAt(i, new THREE.Matrix4().makeTranslation(wv.x, wv.y, wv.z));
    panes.setMatrixAt(i, new THREE.Matrix4().makeTranslation(wv.x, wv.y, wv.z - 0.02));
  });
  group.add(frames, panes);
  // wooded knolls inside the loop, kept clear of the road
  for (let tries = 0, placed = 0; placed < 6 && tries < 300; tries++) {
    const r = 22 + rand() * 18;
    const hx = -150 + rand() * 290;
    const hz = 40 + rand() * 150;
    if (Math.abs(track.project(hx, hz).lateral) < track.limit + r + 6) continue;
    const k = hill(r, r * 0.45, rand() < 0.5 ? "#55803f" : "#4f7a42");
    k.position.set(hx, 0, hz);
    group.add(k);
    placed++;
  }

  // --- pier, ferry, boats, lighthouse
  const pier = new THREE.Mesh(new THREE.BoxGeometry(6, 1.2, 46), flat("#8a8275"));
  pier.position.set(58, 0.5, -46);
  group.add(pier);
  const boatOfIsles = ferry();
  boatOfIsles.position.set(76, 0, -62);
  boatOfIsles.rotation.y = Math.PI / 2;
  group.add(boatOfIsles);
  const boats = Array.from({ length: 7 }, (_, i) => {
    const b = boat(TOBERMORY[(i * 2) % TOBERMORY.length]);
    b.userData.dynamic = true;
    b.position.set(-150 + i * 32 + rand() * 10, 0, -48 - rand() * 30);
    b.rotation.y = rand() * Math.PI;
    group.add(b);
    return b;
  });
  const lightPos = new THREE.Vector3(185, 0, -78);
  const light = lighthouse();
  light.position.copy(lightPos);
  group.add(light);

  // --- Skye: the Cuillin, the Old Man of Storr, the Quiraing
  for (let i = 0; i < 14; i++) {
    const a = Math.PI * 0.05 + (i / 13) * Math.PI * 0.9;
    const m = mountain(rand, 110 + rand() * 70, 140 + rand() * 120, rand() < 0.25);
    m.position.set(Math.cos(a) * 560 - 10, m.position.y, 120 + Math.sin(a) * 470);
    group.add(m);
  }
  const storr = oldManOfStorr(rand);
  storr.position.set(360, 0, 250);
  storr.rotation.y = -0.6;
  group.add(storr);
  const quir = quiraing(rand);
  quir.position.set(-340, 0, 430);
  group.add(quir);
  for (let i = 0; i < 8; i++) {
    const h = hill(40 + rand() * 30, 10 + rand() * 10, rand() < 0.5 ? "#7d8d52" : "#708149");
    h.position.set(-250 + i * 65 + rand() * 20, 0, 290 + rand() * 40);
    group.add(h);
  }

  // --- the Fairy Pools: a stream of turquoise pools and little waterfalls
  const stream: [number, number][] = [
    [96, 360],
    [92, 320],
    [86, 286],
    [82, 254],
    [78, 228],
    [74, 206],
  ];
  group.add(riverMesh(stream, 3, new THREE.MeshLambertMaterial({ color: "#7cc9d6", emissive: "#1d6b78", emissiveIntensity: 0.3 }), 0.05));
  const pools = stream.slice(0, -1).map(([px, pz], i) => {
    const pool = new THREE.Mesh(
      new THREE.CircleGeometry(5 + (i % 2) * 2, 20),
      new THREE.MeshLambertMaterial({ color: "#4fc3d6", emissive: "#13687a", emissiveIntensity: 0.4 }),
    );
    pool.rotation.x = -Math.PI / 2;
    pool.scale.set(1.3, 1, 1);
    pool.position.set(px, 0.06, pz);
    group.add(pool);
    const fall = new THREE.Mesh(new THREE.PlaneGeometry(3, 1.6), new THREE.MeshBasicMaterial({ color: "#eefaff", transparent: true, opacity: 0.8 }));
    fall.userData.dynamic = true;
    fall.position.set(px, 0.8, pz - 6);
    group.add(fall);
    for (let k = 0; k < 4; k++) {
      const r = new THREE.Mesh(new THREE.DodecahedronGeometry(1 + rand() * 1.4, 0), flat("#6e6a62"));
      const a = rand() * Math.PI * 2;
      r.position.set(px + Math.cos(a) * 7, 0.4, pz + Math.sin(a) * 6);
      group.add(r);
    }
    return fall;
  });

  function blocked(bx: number, bz: number): boolean {
    if (insidePolygon(bx, bz, bay)) return true;
    if (Math.abs(track.project(bx, bz).lateral) < track.limit + 3) return true;
    if (houses.some((b) => bx > b.min.x - 3 && bx < b.max.x + 3 && bz > b.min.y - 3 && bz < b.max.y + 4)) return true;
    if (distToPolyline(bx, bz, stream) < 10) return true;
    if (Math.hypot(bx - lightPos.x, bz - lightPos.z) < 20) return true;
    return false;
  }

  // --- moorland: rocks, heather, grazing sheep and Highland cows
  const free = (count: number, x0: number, z0: number, w: number, d: number) => {
    const out: THREE.Vector3[] = [];
    for (let tries = 0; out.length < count && tries < count * 40; tries++) {
      const px = x0 + rand() * w;
      const pz = z0 + rand() * d;
      if (!blocked(px, pz)) out.push(new THREE.Vector3(px, 0, pz));
    }
    return out;
  };
  group.add(heather(free(380, -320, 20, 700, 420), rand));
  for (const p of free(60, -320, 20, 700, 420)) {
    const r = new THREE.Mesh(new THREE.DodecahedronGeometry(1.2 + rand() * 2.5, 0), flat(rand() < 0.5 ? "#7d786d" : "#8f8a7e"));
    r.position.set(p.x, 0.5, p.z);
    r.rotation.set(rand(), rand() * 6, rand());
    group.add(r);
  }
  const grazers: Creature[] = [];
  for (const p of free(18, -300, 40, 660, 320)) {
    const c = rand() < 0.75 ? sheep() : highlandCow();
    c.root.userData.dynamic = true;
    c.root.position.copy(p);
    c.root.rotation.y = rand() * Math.PI * 2;
    group.add(c.root);
    grazers.push(c);
  }

  return {
    group,
    blocked,
    viewpoint: { pos: new THREE.Vector3(40, 34, -120), look: new THREE.Vector3(-70, 6, 24) },
    sky: { top: "#8696ab", horizon: "#e5e8ea" },
    light: { sky: "#eef1f5", ground: "#6f7d55", intensity: 1.7, sun: "#f6f2ea" },
    ground: "#7f9156",
    edge: () => "wall",
    weather: "rain",
    woods: {
      count: 140,
      pineShare: 0.6,
      pine: ["#2c5640", "#33604a"],
      broad: ["#5e8a45", "#6f9a4f"],
      area: [-260, 30, 320, 120],
    },
    update(t) {
      boats.forEach((b, i) => {
        b.position.y = Math.sin(t * 1.2 + i) * 0.15;
        b.rotation.z = Math.sin(t * 0.9 + i) * 0.05;
      });
      pools.forEach((f, i) => ((f.material as THREE.MeshBasicMaterial).opacity = 0.65 + Math.sin(t * 6 + i) * 0.15));
      grazers.forEach((g) => g.update(t, false));
      void front;
    },
  };
}
