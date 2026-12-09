// Lago di Lesina (Foggia): the long lagoon on the edge of the Gargano. The road
// runs along the lagoon past the white houses of Lesina and its bell tower;
// across the water the dune of Bosco Isola with its pines, then the Adriatic
// with the trabucchi; eel fences of reeds in the lagoon, fishing boats,
// egrets crossing, olive groves, dry-stone walls and the Gargano hills.

import * as THREE from "three";
import type { Track } from "../sim/track";
import type { Scenery } from "./theme";
import { flat, mountain, rng } from "./scanno";
import { hill, polygonMesh, shorePolygon } from "./kit";
import { insidePolygon } from "../sim/scenery";
import { boat } from "./skye";
import { egret, type Creature } from "./animals";

/** A white house of the old town: a cube with a flat roof, sometimes an arch. */
function whiteHouse(rand: () => number): THREE.Group {
  const g = new THREE.Group();
  const w = 5 + rand() * 4;
  const h = 4 + rand() * 4;
  const d = 5 + rand() * 3;
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), flat(rand() < 0.8 ? "#f6f1e6" : "#efe2c4"));
  body.position.y = h / 2;
  g.add(body);
  const parapet = new THREE.Mesh(new THREE.BoxGeometry(w + 0.2, 0.4, d + 0.2), flat("#e2d8c4"));
  parapet.position.y = h + 0.2;
  g.add(parapet);
  const shutters = ["#3f7fae", "#4f8a5a", "#a8553a"][Math.floor(rand() * 3)];
  for (let i = 0; i < 2; i++) {
    const win = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.2, 0.12), flat(shutters));
    win.position.set(-w / 4 + i * (w / 2), h * 0.62, -d / 2 - 0.06);
    g.add(win);
  }
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.1, 2.1, 0.12), flat("#6b4a33"));
  door.position.set(0, 1.05, -d / 2 - 0.06);
  g.add(door);
  return g;
}

function bellTower(): THREE.Group {
  const g = new THREE.Group();
  const stone = flat("#e8dcc2");
  const tower = new THREE.Mesh(new THREE.BoxGeometry(4, 18, 4), stone);
  tower.position.y = 9;
  g.add(tower);
  const belfry = new THREE.Mesh(new THREE.BoxGeometry(4.6, 3.4, 4.6), flat("#d9c9a6"));
  belfry.position.y = 19.7;
  g.add(belfry);
  const arch = new THREE.Mesh(new THREE.BoxGeometry(4.8, 1.8, 1.2), flat("#3a3340"));
  arch.position.y = 19.6;
  g.add(arch);
  const cap = new THREE.Mesh(new THREE.ConeGeometry(2.9, 3.4, 4), flat("#b8613f"));
  cap.rotation.y = Math.PI / 4;
  cap.position.y = 23.1;
  g.add(cap);
  const church = new THREE.Mesh(new THREE.BoxGeometry(12, 8, 8), stone);
  church.position.set(-8, 4, 0);
  g.add(church);
  return g;
}

/** A trabucco: a wooden fishing machine on stilts with long arms and a net. */
function trabucco(): THREE.Group {
  const g = new THREE.Group();
  const wood = flat("#8a6a48");
  const deck = new THREE.Mesh(new THREE.BoxGeometry(8, 0.5, 6), wood);
  deck.position.y = 3;
  g.add(deck);
  for (const [x, z] of [
    [-3.5, -2.5],
    [3.5, -2.5],
    [-3.5, 2.5],
    [3.5, 2.5],
  ]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.15, 4, 5), wood);
    post.position.set(x, 1.4, z);
    g.add(post);
  }
  const hut = new THREE.Mesh(new THREE.BoxGeometry(3, 2.4, 3), flat("#a7865f"));
  hut.position.set(-1.5, 4.4, 0);
  g.add(hut);
  // the antennas reach out over the sea, the net hangs between them
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 22, 5), wood);
    arm.rotation.z = Math.PI / 2 - 0.25;
    arm.rotation.y = side * 0.3;
    arm.position.set(10, 6, side * 3);
    g.add(arm);
  }
  const net = new THREE.Mesh(
    new THREE.PlaneGeometry(9, 7),
    new THREE.MeshLambertMaterial({ color: "#d8d2c0", transparent: true, opacity: 0.5, side: THREE.DoubleSide }),
  );
  net.rotation.x = -Math.PI / 2;
  net.position.set(17, 1.2, 0);
  g.add(net);
  return g;
}

export function buildLesina(track: Track): Scenery {
  const group = new THREE.Group();
  const rand = rng(1250);

  // --- the lagoon to the north, then the dune of Bosco Isola, then the sea
  const lagoon = shorePolygon(track, { side: -1, x0: -520, x1: 560, far: -230, clearance: 6, open: -30 });
  group.add(
    polygonMesh(lagoon, new THREE.MeshLambertMaterial({ color: "#5fa9a3", emissive: "#14504c", emissiveIntensity: 0.3 }), 0.03),
  );
  const dune: [number, number][] = [
    [-520, -230],
    [560, -230],
    [560, -275],
    [-520, -275],
  ];
  group.add(polygonMesh(dune, flat("#e9d9a6"), 0.04));
  const sea: [number, number][] = [
    [-900, -275],
    [900, -275],
    [900, -950],
    [-900, -950],
  ];
  group.add(polygonMesh(sea, new THREE.MeshLambertMaterial({ color: "#2f78b8", emissive: "#0b2e52", emissiveIntensity: 0.35 }), 0.02));
  // umbrella pines along the dune
  const pineTop = flat("#3f6b3c");
  const trunk = flat("#7a5a3c");
  for (let i = 0; i < 36; i++) {
    const x = -500 + i * 30 + rand() * 12;
    const z = -240 - rand() * 28;
    const t = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.6, 7, 6), trunk);
    t.position.set(x, 3.5, z);
    t.rotation.z = (rand() - 0.5) * 0.3;
    const top = new THREE.Mesh(new THREE.SphereGeometry(4.5, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), pineTop);
    top.scale.y = 0.55;
    top.position.set(x, 7, z);
    group.add(t, top);
  }
  for (const x of [-180, 140, 380]) {
    const tr = trabucco();
    tr.position.set(x, 0, -285);
    tr.rotation.y = Math.PI / 2;
    group.add(tr);
  }

  // --- eel fences: rows of reeds in the lagoon
  const reedGeo = new THREE.CylinderGeometry(0.06, 0.08, 2.4, 4);
  const reedSpots: THREE.Vector3[] = [];
  for (let row = 0; row < 7; row++) {
    const x0 = -380 + row * 120 + rand() * 30;
    const z0 = -120 - rand() * 70;
    const a = rand() * Math.PI;
    for (let i = 0; i < 40; i++) {
      const px = x0 + Math.cos(a) * i * 1.1;
      const pz = z0 + Math.sin(a) * i * 1.1;
      if (insidePolygon(px, pz, lagoon)) reedSpots.push(new THREE.Vector3(px, 0.9, pz));
    }
  }
  const reeds = new THREE.InstancedMesh(reedGeo, flat("#8b7a4f"), reedSpots.length);
  reedSpots.forEach((p, i) => reeds.setMatrixAt(i, new THREE.Matrix4().makeTranslation(p.x, p.y, p.z)));
  group.add(reeds);
  const boats = Array.from({ length: 6 }, (_, i) => {
    const b = boat(["#3f7fae", "#f6f1e6", "#c8413a", "#4f8a5a"][i % 4]);
    b.userData.dynamic = true;
    b.scale.setScalar(0.8);
    b.position.set(-300 + i * 110 + rand() * 30, 0, -70 - rand() * 100);
    if (!insidePolygon(b.position.x, b.position.z, lagoon)) b.position.z = -150;
    b.rotation.y = rand() * Math.PI;
    group.add(b);
    return b;
  });

  // --- Lesina: white houses and the bell tower on the lagoon shore (west)
  const town: THREE.Box2[] = [];
  for (let tries = 0; town.length < 22 && tries < 600; tries++) {
    const hx = -330 + rand() * 140;
    const hz = -60 + rand() * 120;
    if (Math.abs(track.project(hx, hz).lateral) < track.limit + 6) continue;
    if (insidePolygon(hx, hz, lagoon)) continue;
    if (town.some((b) => hx > b.min.x - 3 && hx < b.max.x + 3 && hz > b.min.y - 3 && hz < b.max.y + 3)) continue;
    const h = whiteHouse(rand);
    h.position.set(hx, 0, hz);
    h.rotation.y = Math.round(rand() * 4) * (Math.PI / 2);
    group.add(h);
    town.push(new THREE.Box2(new THREE.Vector2(hx - 5, hz - 5), new THREE.Vector2(hx + 5, hz + 5)));
  }
  const towerPos = new THREE.Vector3(-260, 0, 70);
  const tower = bellTower();
  tower.position.copy(towerPos);
  group.add(tower);

  // --- the Gargano: green-grey hills to the south and east
  for (let i = 0; i < 13; i++) {
    const a = Math.PI * 0.05 + (i / 12) * Math.PI * 0.9;
    const m = mountain(rand, 120 + rand() * 80, 90 + rand() * 90, false);
    m.position.set(Math.cos(a) * 600 + 80, m.position.y, 180 + Math.sin(a) * 420);
    group.add(m);
  }
  for (let i = 0; i < 6; i++) {
    const h = hill(50 + rand() * 30, 14 + rand() * 10, rand() < 0.5 ? "#9aa366" : "#8d9a5e");
    h.position.set(-260 + i * 110 + rand() * 30, 0, 300 + rand() * 60);
    group.add(h);
  }

  // --- egrets wading along the shore
  const waders: Creature[] = [];
  for (let i = 0; i < 8; i++) {
    const e = egret();
    const x = -250 + rand() * 500;
    const p = track.project(x, -20);
    const s = track.samples[p.index];
    e.root.position.set(x, 0, s.z - track.limit - 4 - rand() * 3);
    e.root.rotation.y = rand() * Math.PI * 2;
    e.root.userData.dynamic = true;
    group.add(e.root);
    waders.push(e);
  }

  function blocked(bx: number, bz: number): boolean {
    if (bz < -225) return true; // lagoon edge, dune, sea
    if (insidePolygon(bx, bz, lagoon)) return true;
    if (Math.abs(track.project(bx, bz).lateral) < track.limit + 3) return true;
    if (town.some((b) => bx > b.min.x - 2 && bx < b.max.x + 2 && bz > b.min.y - 2 && bz < b.max.y + 2)) return true;
    if (Math.hypot(bx - towerPos.x, bz - towerPos.z) < 18) return true;
    return false;
  }

  return {
    group,
    blocked,
    viewpoint: { pos: new THREE.Vector3(-120, 46, -170), look: new THREE.Vector3(60, 0, 80) },
    sky: { top: "#4f9fe0", horizon: "#f4ead2" },
    light: { sky: "#fff6e2", ground: "#a59a62", intensity: 2.0, sun: "#fff1d0" },
    ground: "#b7b06a",
    edge: () => "wall",
    woods: {
      count: 320,
      pineShare: 0.12,
      pine: ["#3f6b3c", "#4a7445"],
      // olive groves: silvery green
      broad: ["#8d9b6c", "#9aa77a", "#7f8f60"],
      area: [-320, 20, 640, 320],
    },
    update(t) {
      boats.forEach((b, i) => {
        b.position.y = Math.sin(t * 1.1 + i) * 0.1;
        b.rotation.z = Math.sin(t * 0.8 + i) * 0.04;
      });
      waders.forEach((w) => w.update(t, false));
    },
  };
}
