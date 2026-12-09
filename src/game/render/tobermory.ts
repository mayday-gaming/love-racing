// Tobermory, Isle of Mull: the harbour front with its row of brightly painted
// houses, the pier with the ferry, fishing boats and the lighthouse; then up
// the hill past the upper town and the distillery, through the woods of Aros
// Park, with the hills of Mull behind — in the drizzle.

import * as THREE from "three";
import type { Track } from "../sim/track";
import type { Scenery } from "./theme";
import { flat, house, mountain, rng } from "./scanno";
import { hill, polygonMesh, shorePolygon, flagPole, saltire } from "./kit";
import { insidePolygon } from "../sim/scenery";
import { TOBERMORY, boat, ferry, harbourHouse, lighthouse } from "./skye";

/** The distillery: long whitewashed buildings, dark roofs, two pagoda vents. */
function distillery(): THREE.Group {
  const g = new THREE.Group();
  const white = flat("#f1ede4");
  const roof = flat("#34373d");
  for (const [x, z, w, d, h] of [
    [0, 0, 26, 10, 7],
    [-4, 12, 18, 9, 6],
  ]) {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), white);
    b.position.set(x, h / 2, z);
    g.add(b);
    const r = new THREE.Mesh(new THREE.CylinderGeometry(0.01, d * 0.72, 3, 4), roof);
    r.rotation.y = Math.PI / 4;
    r.scale.set(w / d, 1, 1);
    r.position.set(x, h + 1.5, z);
    g.add(r);
  }
  for (const x of [-6, 6]) {
    const vent = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 2.6, 3.4, 4), roof);
    vent.rotation.y = Math.PI / 4;
    vent.position.set(x, 11.5, 0);
    g.add(vent);
    const base = new THREE.Mesh(new THREE.BoxGeometry(3, 2, 3), white);
    base.position.set(x, 9.6, 0);
    g.add(base);
  }
  // casks stacked by the door
  const cask = new THREE.CylinderGeometry(0.6, 0.6, 1.4, 10);
  for (let i = 0; i < 6; i++) {
    const c = new THREE.Mesh(cask, flat("#7a4e2c"));
    c.rotation.z = Math.PI / 2;
    c.position.set(-8 + (i % 3) * 1.5, 0.6 + Math.floor(i / 3) * 1.15, -6.2);
    g.add(c);
  }
  return g;
}

export function buildTobermory(track: Track): Scenery {
  const group = new THREE.Group();
  const rand = rng(1788); // Tobermory was founded as a fishing port in 1788
  const flags: ReturnType<typeof flagPole>[] = [];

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

  // --- up the hill: the upper town, the distillery, the hills of Mull
  const upper: THREE.Box2[] = [];
  for (let tries = 0; upper.length < 16 && tries < 400; tries++) {
    const hx = -150 + rand() * 300;
    const hz = 60 + rand() * 120;
    if (Math.abs(track.project(hx, hz).lateral) < track.limit + 7) continue;
    if (upper.some((b) => hx > b.min.x - 4 && hx < b.max.x + 4 && hz > b.min.y - 4 && hz < b.max.y + 4)) continue;
    const h = house(rand, { stone: rand() < 0.6 ? "#e9e4da" : "#b9b2a3", roof: "#3f444c", height: 5 + rand() * 3 });
    h.position.set(hx, 0, hz);
    h.rotation.y = rand() * Math.PI;
    group.add(h);
    upper.push(new THREE.Box2(new THREE.Vector2(hx - 5, hz - 5), new THREE.Vector2(hx + 5, hz + 5)));
  }
  const still = distillery();
  const stillPos = new THREE.Vector3(118, 0, 92);
  still.position.copy(stillPos);
  still.rotation.y = 0.4;
  group.add(still);
  for (let i = 0; i < 12; i++) {
    const a = Math.PI * 0.08 + (i / 11) * Math.PI * 0.84;
    const m = mountain(rand, 120 + rand() * 60, 110 + rand() * 90, false);
    m.position.set(Math.cos(a) * 560, m.position.y, 160 + Math.sin(a) * 430);
    group.add(m);
  }
  // Calve Island across the bay
  const calve = hill(70, 16, "#55803f");
  calve.scale.z = 0.4;
  calve.position.set(120, 0, -330);
  group.add(calve);
  for (const [fx, fz] of [
    [-30, -14],
    [40, -14],
  ]) {
    const f = flagPole(saltire);
    f.root.position.set(fx, 0, fz);
    f.root.userData.dynamic = true;
    group.add(f.root);
    flags.push(f);
  }

  function blocked(bx: number, bz: number): boolean {
    if (insidePolygon(bx, bz, bay)) return true;
    if (Math.abs(track.project(bx, bz).lateral) < track.limit + 3) return true;
    if (houses.some((b) => bx > b.min.x - 3 && bx < b.max.x + 3 && bz > b.min.y - 3 && bz < b.max.y + 4)) return true;
    if (upper.some((b) => bx > b.min.x && bx < b.max.x && bz > b.min.y && bz < b.max.y)) return true;
    if (Math.hypot(bx - stillPos.x, bz - stillPos.z) < 22) return true;
    if (Math.hypot(bx - lightPos.x, bz - lightPos.z) < 20) return true;
    return false;
  }

  return {
    group,
    blocked,
    viewpoint: { pos: new THREE.Vector3(40, 34, -120), look: new THREE.Vector3(-70, 6, 24) },
    sky: { top: "#8696ab", horizon: "#e5e8ea" },
    light: { sky: "#eef1f5", ground: "#6f7d55", intensity: 1.7, sun: "#f6f2ea" },
    ground: "#6f8f4f",
    edge: (side) => (side === -1 ? "fence" : "wall"),
    weather: "rain",
    woods: {
      count: 260,
      pineShare: 0.35,
      pine: ["#2c5640", "#33604a"],
      broad: ["#4f7a3c", "#5e8a45", "#6f9a4f"],
      area: [-280, 20, 560, 300],
    },
    update(t) {
      boats.forEach((b, i) => {
        b.position.y = Math.sin(t * 1.2 + i) * 0.15;
        b.rotation.z = Math.sin(t * 0.9 + i) * 0.05;
      });
      flags.forEach((f) => f.update(t));
      void front;
    },
  };
}
