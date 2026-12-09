// Loch Ness and Inverness: the dark loch to the north with the Great Glen's
// hills behind it, Urquhart Castle's ruined tower on its promontory, Nessie
// swimming out on the water, the River Ness passing under the road twice,
// Inverness with grey-stone terraces, the red sandstone castle and the
// cathedral's twin towers, heather on the moors and saltires at the start.

import * as THREE from "three";
import type { Track } from "../sim/track";
import type { Scenery } from "./theme";
import { flat, house, mountain, rng } from "./scanno";
import { distToPolyline, flagPole, heather, hill, polygonMesh, riverMesh, saltire, shorePolygon } from "./kit";
import { insidePolygon } from "../sim/scenery";
import { nessie } from "./animals";

const STONE = flat("#9a958a");
const DARK_STONE = flat("#7d786d");

/** Ruined tower house with broken battlements and a bit of curtain wall. */
function urquhart(rand: () => number): THREE.Group {
  const g = new THREE.Group();
  const land = hill(24, 6, "#5c7f45");
  g.add(land);
  const tower = new THREE.Mesh(new THREE.BoxGeometry(9, 15, 9), STONE);
  tower.position.set(0, 13, 0);
  g.add(tower);
  // jagged, broken top
  for (let i = 0; i < 7; i++) {
    const h = 1 + rand() * 4;
    const b = new THREE.Mesh(new THREE.BoxGeometry(2 + rand() * 2, h, 2 + rand() * 2), STONE);
    const a = (i / 7) * Math.PI * 2;
    b.position.set(Math.cos(a) * 3.6, 20.5 + h / 2, Math.sin(a) * 3.6);
    g.add(b);
  }
  for (let i = 0; i < 4; i++) {
    const w = new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.6, 1), flat("#2f2c30"));
    w.position.set(4.55, 9 + i * 3, (i % 2) * 2 - 1);
    g.add(w);
  }
  // broken curtain walls
  for (let i = 0; i < 5; i++) {
    const len = 6 + rand() * 6;
    const wall = new THREE.Mesh(new THREE.BoxGeometry(len, 2 + rand() * 3, 1.4), DARK_STONE);
    const a = (i / 5) * Math.PI * 2 + 0.4;
    wall.position.set(Math.cos(a) * 15, 6.5, Math.sin(a) * 15);
    wall.rotation.y = -a + Math.PI / 2;
    g.add(wall);
  }
  return g;
}

/** Inverness Castle: red sandstone, crenellated, on its mound. */
function invernessCastle(): THREE.Group {
  const g = new THREE.Group();
  const red = flat("#b5583f");
  g.add(hill(30, 9, "#5f8a4c"));
  const keep = new THREE.Mesh(new THREE.BoxGeometry(24, 10, 12), red);
  keep.position.y = 13;
  g.add(keep);
  for (let i = -5; i <= 5; i++) {
    const merlon = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.2, 12.4), red);
    merlon.position.set(i * 2.2, 18.6, 0);
    g.add(merlon);
  }
  for (const x of [-13, 13]) {
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(3.4, 3.6, 16, 10), red);
    tower.position.set(x, 16, 0);
    g.add(tower);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2;
      const m = new THREE.Mesh(new THREE.BoxGeometry(1, 1.2, 1), red);
      m.position.set(x + Math.cos(a) * 3.3, 24.6, Math.sin(a) * 3.3);
      g.add(m);
    }
  }
  return g;
}

/** St Andrew's Cathedral: nave and two square towers. */
function cathedral(): THREE.Group {
  const g = new THREE.Group();
  const stone = flat("#c9a98e");
  const nave = new THREE.Mesh(new THREE.BoxGeometry(12, 13, 30), stone);
  nave.position.set(0, 6.5, -6);
  g.add(nave);
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 8.6, 5, 4), flat("#4a4f57"));
  roof.rotation.y = Math.PI / 4;
  roof.scale.set(1, 1, 2.6);
  roof.position.set(0, 15.5, -6);
  g.add(roof);
  for (const x of [-5, 5]) {
    const tower = new THREE.Mesh(new THREE.BoxGeometry(5, 24, 5), stone);
    tower.position.set(x, 12, 10);
    g.add(tower);
    for (const [dx, dz] of [
      [-2, -2],
      [2, -2],
      [-2, 2],
      [2, 2],
    ]) {
      const pin = new THREE.Mesh(new THREE.ConeGeometry(0.5, 2.4, 4), stone);
      pin.position.set(x + dx, 25.2, 10 + dz);
      g.add(pin);
    }
  }
  return g;
}

/** A small Scottish piper by the start line (kilt and bagpipes). */
function piper(): THREE.Group {
  const g = new THREE.Group();
  const tartan = flat("#b02a35");
  const kilt = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.55, 0.7, 10), tartan);
  kilt.position.y = 0.75;
  g.add(kilt);
  const jacket = new THREE.Mesh(new THREE.CapsuleGeometry(0.33, 0.4, 4, 8), flat("#1f2a44"));
  jacket.position.y = 1.4;
  g.add(jacket);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.42, 12, 10), flat("#f2c9a4"));
  head.position.y = 2.15;
  g.add(head);
  const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.46, 0.25, 12), flat("#1f2a44"));
  hat.position.y = 2.5;
  g.add(hat);
  const bag = new THREE.Mesh(new THREE.SphereGeometry(0.35, 10, 8), tartan);
  bag.position.set(0.25, 1.5, 0.35);
  g.add(bag);
  for (let i = 0; i < 3; i++) {
    const drone = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 1.1, 6), flat("#2a2638"));
    drone.position.set(0.1 + i * 0.12, 2.1, 0.45);
    drone.rotation.x = -0.4;
    g.add(drone);
  }
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.45, 6), flat("#f4f1ea"));
    leg.position.set(0, 0.22, side * 0.15);
    g.add(leg);
  }
  return g;
}

export function buildLochNess(track: Track): Scenery {
  const group = new THREE.Group();
  const rand = rng(565); // St Columba met the beast in AD 565

  // --- the loch, north of the shore road
  const loch = shorePolygon(track, { side: -1, x0: -480, x1: 540, far: -720, clearance: 7, open: -32 });
  group.add(polygonMesh(loch, new THREE.MeshLambertMaterial({ color: "#2c4659", emissive: "#0d1e2a", emissiveIntensity: 0.4 }), 0.03));
  // a darker deep channel down the middle
  group.add(
    polygonMesh(
      loch.map(([x, z]) => [x, z - 40] as [number, number]),
      new THREE.MeshLambertMaterial({ color: "#223a4b", emissive: "#09161f", emissiveIntensity: 0.4 }),
      0.035,
    ),
  );

  // --- Urquhart Castle on a promontory into the loch
  const castlePos = new THREE.Vector3(150, 0, -82);
  const urq = urquhart(rand);
  urq.position.copy(castlePos);
  group.add(urq);

  // --- the River Ness, flowing out of the loch, under the road twice
  const river: [number, number][] = [
    [-64, -90],
    [-60, -20],
    [-58, 20],
    [-55, 60],
    [-66, 100],
    [-72, 140],
    [-80, 200],
    [-95, 330],
  ];
  group.add(riverMesh(river, 13, new THREE.MeshLambertMaterial({ color: "#3a6177", emissive: "#0d2533", emissiveIntensity: 0.35 }), 0.025));
  // stone parapets where the road crosses the river
  for (const s of track.samples) {
    if (distToPolyline(s.x, s.z, river) > 6.5) continue;
    for (const side of [-1, 1]) {
      const off = side * (track.halfWidth + 1.2);
      const p = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.1, 0.7), flat("#a19a8c"));
      p.position.set(s.x - s.tz * off, 0.55, s.z + s.tx * off);
      p.rotation.y = -Math.atan2(s.tz, s.tx);
      group.add(p);
    }
  }

  // --- Inverness: terraces along the city streets, castle, cathedral
  const city: THREE.Vector3[] = [];
  const cityStart = track.project(22, 104).index;
  const cityEnd = track.project(-180, 62).index;
  const n = track.samples.length;
  const inCity = (i: number) => (cityStart <= cityEnd ? i >= cityStart && i <= cityEnd : i >= cityStart || i <= cityEnd);
  const occupied = (x: number, z: number) => city.some((c) => Math.hypot(c.x - x, c.z - z) < 9);
  for (let i = 0; i < n; i += 9) {
    if (!inCity(i)) continue;
    const s = track.samples[i];
    for (const side of [-1, 1]) {
      const off = side * (track.limit + 7 + rand() * 3);
      const x = s.x - s.tz * off;
      const z = s.z + s.tx * off;
      if (distToPolyline(x, z, river) < 12 || occupied(x, z)) continue;
      const h = house(rand, {
        stone: ["#9d9a93", "#b3aca0", "#8f8c86", "#c2b8a5", "#a7a39b"][Math.floor(rand() * 5)],
        roof: "#4a4f57",
        height: 8 + rand() * 5,
      });
      h.position.set(x, 0, z);
      h.rotation.y = -Math.atan2(s.tz, s.tx) + (side > 0 ? Math.PI / 2 : -Math.PI / 2);
      group.add(h);
      city.push(new THREE.Vector3(x, 0, z));
    }
  }
  const castle = invernessCastle();
  const castlePos2 = new THREE.Vector3(-18, 0, 186);
  castle.position.copy(castlePos2);
  group.add(castle);
  const cath = cathedral();
  const cathPos = new THREE.Vector3(-112, 0, 178);
  cath.position.copy(cathPos);
  cath.rotation.y = 0.2;
  group.add(cath);

  // --- the Great Glen: hills and mountains beyond the loch, moors to the south
  for (let i = 0; i < 16; i++) {
    const x = -520 + i * 70 + rand() * 30;
    const m = mountain(rand, 110 + rand() * 70, 120 + rand() * 120, false);
    m.position.x = x;
    m.position.z = -470 - rand() * 120;
    group.add(m);
  }
  for (let i = 0; i < 12; i++) {
    const a = Math.PI * 0.15 + (i / 11) * Math.PI * 0.7;
    const m = mountain(rand, 100 + rand() * 60, 90 + rand() * 90, false);
    m.position.set(10 + Math.cos(a) * 520, m.position.y, 120 + Math.sin(a) * 460);
    group.add(m);
  }
  for (let i = 0; i < 9; i++) {
    const h = hill(50 + rand() * 30, 18 + rand() * 12, rand() < 0.5 ? "#55744a" : "#4d6b44");
    h.position.set(-260 + i * 70 + rand() * 30, 0, 300 + rand() * 60);
    group.add(h);
  }

  // --- heather on the moors
  const spots: THREE.Vector3[] = [];
  for (let tries = 0; spots.length < 420 && tries < 9000; tries++) {
    const x = -320 + rand() * 720;
    const z = -20 + rand() * 420;
    if (blocked(x, z)) continue;
    spots.push(new THREE.Vector3(x, 0, z));
  }
  group.add(heather(spots, rand));

  // --- saltires at the start, a piper playing them in
  const start = track.at(0);
  const flags = [-1, 1].map((side) => {
    const f = flagPole(saltire);
    f.root.userData.dynamic = true;
    const off = side * (track.limit + 2.5);
    f.root.position.set(start.x - start.tz * off - start.tx * 6, 0, start.z + start.tx * off - start.tz * 6);
    group.add(f.root);
    return f;
  });
  const pip = piper();
  pip.userData.dynamic = true;
  const off = -(track.limit + 3.5);
  pip.position.set(start.x - start.tz * off + start.tx * 4, 0, start.z + start.tx * off + start.tz * 4);
  pip.rotation.y = Math.atan2(start.tz, start.tx) + Math.PI / 2;
  group.add(pip);

  // --- Nessie out on the loch
  const monster = nessie();
  monster.root.scale.setScalar(1.6);
  monster.root.userData.dynamic = true;
  group.add(monster.root);

  function blocked(x: number, z: number): boolean {
    if (insidePolygon(x, z, loch)) return true;
    if (Math.abs(track.project(x, z).lateral) < track.limit + 3) return true;
    if (distToPolyline(x, z, river) < 10) return true;
    if (city.some((c) => Math.hypot(c.x - x, c.z - z) < 8)) return true;
    if (Math.hypot(x - castlePos2.x, z - castlePos2.z) < 34) return true;
    if (Math.hypot(x - cathPos.x, z - cathPos.z) < 24) return true;
    return false;
  }

  return {
    group,
    blocked,
    viewpoint: { pos: new THREE.Vector3(320, 64, -170), look: new THREE.Vector3(110, 0, -30) },
    sky: { top: "#6d86ad", horizon: "#e2e4e3" },
    light: { sky: "#e8eef6", ground: "#4f6a48", intensity: 1.75, sun: "#fff0d6" },
    ground: "#5f8a4c",
    edge: () => "wall",
    woods: {
      count: 380,
      pineShare: 0.7,
      pine: ["#21453a", "#28503f", "#1d3d33"],
      broad: ["#8db35b", "#a3c36c", "#78a050"],
      area: [-320, -40, 720, 440],
    },
    update(t) {
      flags.forEach((f) => f.update(t));
      // Nessie glides along the loch, now and then diving
      const x = -200 + ((t * 5) % 600);
      monster.root.position.set(x, -0.6 + Math.sin(t * 0.5) * 0.5, -170 + Math.sin(t * 0.13) * 30);
      monster.root.rotation.y = 0;
      monster.update(t, true);
      pip.rotation.z = Math.sin(t * 4) * 0.03;
    },
  };
}
