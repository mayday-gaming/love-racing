// Scenery inspired by Lago di Scanno (Abruzzo): the heart-shaped green lake,
// the Monti Marsicani all around, the stone village on the hillside, the
// little church of the Madonna del Lago on its rocky spur, the hermitage and
// the "Osservatorio del Cuore" viewpoint, the lakeside cycle path with
// cyclists (and a four-seat tandem) and swan pedal boats on the water.

import * as THREE from "three";
import type { Track } from "../sim/track";
import type { Scenery } from "./theme";
import { heartOutline, insidePolygon, lakeOutline, lakeTipDir } from "../sim/scenery";
import { toon } from "./driver";
import { HAIR_COLORS, HAIR_STYLES, OUTFIT_COLORS, SKIN_TONES, type Look } from "../../shared/look";


export function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export const flat = (color: string) => new THREE.MeshLambertMaterial({ color, flatShading: true });

// ---------------------------------------------------------------- mountains

export function mountain(rand: () => number, radius: number, height: number, snowy: boolean): THREE.Mesh {
  const geo = new THREE.ConeGeometry(radius, height, 11, 5, true);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors: number[] = [];
  const green = new THREE.Color("#4d7a43");
  const forest = new THREE.Color("#3b6338");
  const rock = new THREE.Color("#8b8677");
  const snow = new THREE.Color("#f3f0ea");
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const h = (y + height / 2) / height; // 0 bottom .. 1 top
    if (h > 0.02 && h < 0.98) {
      // rough it up
      const k = 1 + (rand() - 0.5) * 0.28;
      pos.setX(i, pos.getX(i) * k);
      pos.setZ(i, pos.getZ(i) * k);
      pos.setY(i, y + (rand() - 0.5) * height * 0.06);
    }
    const c = h < 0.3 ? forest : h < 0.55 ? green.clone().lerp(rock, (h - 0.3) / 0.25) : snowy && h > 0.78 ? snow : rock;
    colors.push(c.r, c.g, c.b);
  }
  geo.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  m.position.y = height / 2 - 2;
  return m;
}

// ---------------------------------------------------------------- buildings

export function house(rand: () => number, opts: { stone?: string; roof?: string; height?: number } = {}): THREE.Group {
  const g = new THREE.Group();
  const w = 5 + rand() * 4;
  const d = 5 + rand() * 3;
  const h = opts.height ?? 5 + rand() * 6;
  const stone = opts.stone ?? ["#d8c9ad", "#cbb999", "#e2d6bd", "#bfae92", "#d4c2a2"][Math.floor(rand() * 5)];
  const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), flat(stone));
  body.position.y = h / 2;
  g.add(body);
  // pitched roof in terracotta coppi
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.01, w * 0.72, 2.2, 4, 1), flat(opts.roof ?? (rand() < 0.5 ? "#b4553a" : "#a24a33")));
  roof.rotation.y = Math.PI / 4;
  roof.scale.set(1, 1, d / w);
  roof.position.y = h + 1.1;
  g.add(roof);
  // a couple of dark windows
  const win = flat("#3a3040");
  for (let i = 0; i < 2; i++) {
    const wnd = new THREE.Mesh(new THREE.BoxGeometry(0.1, 1.1, 0.8), win);
    wnd.position.set(w / 2 + 0.02, h * 0.6, (i - 0.5) * d * 0.45);
    g.add(wnd);
  }
  return g;
}

function belltower(): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(4, 18, 4), flat("#d6c7a8"));
  body.position.y = 9;
  g.add(body);
  const belfry = new THREE.Mesh(new THREE.BoxGeometry(4.4, 3, 4.4), flat("#cdbd9c"));
  belfry.position.y = 19;
  g.add(belfry);
  const spire = new THREE.Mesh(new THREE.ConeGeometry(3.2, 4, 4), flat("#a24a33"));
  spire.rotation.y = Math.PI / 4;
  spire.position.y = 22.5;
  g.add(spire);
  return g;
}

/** Scanno: stone houses stacked on a hillside, with a bell tower. */
function village(rand: () => number): THREE.Group {
  const g = new THREE.Group();
  const hill = new THREE.Mesh(new THREE.SphereGeometry(70, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), flat("#5f8a4e"));
  hill.scale.set(1, 0.42, 1);
  g.add(hill);
  for (let i = 0; i < 46; i++) {
    const a = rand() * Math.PI * 2;
    const r = 8 + Math.sqrt(rand()) * 52;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    // height of the hill surface at this point
    const y = 29.4 * Math.sqrt(Math.max(0, 1 - (r / 70) ** 2)) - 0.5;
    const h = house(rand);
    h.position.set(x, y, z);
    h.rotation.y = Math.round(a / (Math.PI / 2)) * (Math.PI / 2) + (rand() - 0.5) * 0.3;
    g.add(h);
  }
  const tower = belltower();
  tower.position.set(4, 28, -6);
  g.add(tower);
  return g;
}

/** Madonna del Lago: a small church on a rock above the shore, with a double stair. */
function lakeChurch(): THREE.Group {
  const g = new THREE.Group();
  const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(7, 0), flat("#9b968a"));
  rock.scale.set(1.3, 0.6, 1);
  rock.position.y = 1.5;
  g.add(rock);
  const nave = new THREE.Mesh(new THREE.BoxGeometry(6, 5.5, 8), flat("#efe6d3"));
  nave.position.set(0, 7, 0);
  g.add(nave);
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 4.6, 2.6, 3), flat("#a8503a"));
  roof.rotation.set(Math.PI / 2, 0, 0);
  roof.scale.set(1, 3.2, 1);
  roof.position.set(0, 10.6, 0);
  g.add(roof);
  // little bell gable on the facade
  const gable = new THREE.Mesh(new THREE.BoxGeometry(2, 2.4, 0.6), flat("#efe6d3"));
  gable.position.set(0, 12.3, 4);
  g.add(gable);
  const bell = new THREE.Mesh(new THREE.SphereGeometry(0.45, 8, 6, 0, Math.PI * 2, 0, Math.PI / 2), flat("#b08a3c"));
  bell.position.set(0, 11.9, 4);
  g.add(bell);
  const door = new THREE.Mesh(new THREE.BoxGeometry(1.4, 2.4, 0.2), flat("#6b4a33"));
  door.position.set(0, 5.4, 4.05);
  g.add(door);
  // the double staircase up the rock
  for (const side of [-1, 1]) {
    const stair = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.5, 6), flat("#d9cfba"));
    stair.position.set(side * 2.6, 2.6, 6);
    stair.rotation.x = -0.5;
    g.add(stair);
  }
  return g;
}

/** The hermitage and the wooden "Osservatorio del Cuore" deck with a heart frame. */
function viewpointHill(): THREE.Group {
  const g = new THREE.Group();
  const hill = new THREE.Mesh(new THREE.SphereGeometry(60, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), flat("#557f47"));
  hill.scale.set(1, 0.75, 1);
  g.add(hill);
  const top = 45;
  const eremo = new THREE.Group();
  const nave = new THREE.Mesh(new THREE.BoxGeometry(5, 4, 7), flat("#c9b994"));
  nave.position.y = 2;
  eremo.add(nave);
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(0.01, 4, 2, 4), flat("#8f4a35"));
  roof.rotation.y = Math.PI / 4;
  roof.scale.set(1, 1, 1.4);
  roof.position.y = 5;
  eremo.add(roof);
  eremo.position.set(-10, top - 1, -6);
  g.add(eremo);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(10, 0.5, 6), flat("#8a5f3c"));
  deck.position.set(0, top, 8);
  g.add(deck);
  // big heart frame for photos
  const shape = new THREE.Shape();
  const s = 2;
  shape.moveTo(0, -s);
  shape.bezierCurveTo(-s * 0.2, -s * 0.55, -s, -s * 0.2, -s, s * 0.35);
  shape.bezierCurveTo(-s, s * 0.85, -s * 0.35, s * 1.05, 0, s * 0.55);
  shape.bezierCurveTo(s * 0.35, s * 1.05, s, s * 0.85, s, s * 0.35);
  shape.bezierCurveTo(s, -s * 0.2, s * 0.2, -s * 0.55, 0, -s);
  const hole = new THREE.Path(shape.getPoints(24).map((p) => p.multiplyScalar(0.78)));
  shape.holes.push(hole);
  const frame = new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.3, bevelEnabled: false }), toon("#ff4f7b"));
  frame.position.set(0, top + 3.2, 10.5);
  g.add(frame);
  return g;
}

// ---------------------------------------------------------------- bikes

const riderGeo = {
  body: new THREE.CapsuleGeometry(0.2, 0.25, 4, 8),
  head: new THREE.SphereGeometry(0.3, 12, 10),
  hair: new THREE.SphereGeometry(0.32, 12, 8, 0, Math.PI * 2, 0, 1.3),
  arm: new THREE.CapsuleGeometry(0.06, 0.32, 3, 6),
};

/** A cheap chibi for background cyclists: body, head, hair, arms (5 meshes). */
function liteRider(look: Look): THREE.Group {
  const g = new THREE.Group();
  const suit = toon(look.suit);
  const body = new THREE.Mesh(riderGeo.body, suit);
  body.position.y = 0.3;
  g.add(body);
  const head = new THREE.Mesh(riderGeo.head, toon(look.skin));
  head.position.y = 0.82;
  g.add(head);
  const hair = new THREE.Mesh(riderGeo.hair, toon(look.hairColor));
  hair.position.y = 0.84;
  hair.rotation.z = 0.4;
  g.add(hair);
  for (const side of [-1, 1]) {
    const arm = new THREE.Mesh(riderGeo.arm, suit);
    arm.position.set(0.22, 0.42, side * 0.18);
    arm.rotation.z = -1.1;
    g.add(arm);
  }
  return g;
}

function randomLook(rand: () => number): Look {
  const pick = <T,>(a: readonly T[]) => a[Math.floor(rand() * a.length)];
  return {
    hair: pick(HAIR_STYLES).id,
    hairColor: pick(HAIR_COLORS),
    skin: pick(SKIN_TONES),
    glasses: rand() < 0.2 ? "round" : "none",
    beard: rand() < 0.15 ? "stubble" : "none",
    suit: pick(OUTFIT_COLORS),
    kart: "oodi",
  };
}

export interface BikeMesh {
  root: THREE.Group;
  update(t: number, moving: boolean): void;
}

/** A bicycle (or a tandem with `seats` riders) facing +x, with pedalling chibis. */
export function buildBike(rand: () => number, seats = 1): BikeMesh {
  const root = new THREE.Group();
  const frameColor = ["#ff4f7b", "#2fd3c5", "#ffc93c", "#3f8cff", "#43c46e"][Math.floor(rand() * 5)];
  const frame = toon(frameColor);
  const dark = toon("#2a2638");
  const span = 1.1 + (seats - 1) * 1.0; // wheelbase
  const wheelGeo = new THREE.TorusGeometry(0.42, 0.06, 6, 18);
  const wheels: THREE.Mesh[] = [];
  for (const x of [span / 2, -span / 2]) {
    const w = new THREE.Mesh(wheelGeo, dark);
    w.position.set(x, 0.45, 0);
    root.add(w);
    wheels.push(w);
  }
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, span, 6), frame);
  tube.rotation.z = Math.PI / 2;
  tube.position.y = 0.85;
  root.add(tube);
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.6, 6), dark);
  bar.rotation.x = Math.PI / 2;
  bar.position.set(span / 2 - 0.05, 1.2, 0);
  root.add(bar);
  const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.8, 6), frame);
  fork.position.set(span / 2, 0.85, 0);
  root.add(fork);

  const legs: THREE.Group[] = [];
  const riders: THREE.Group[] = [];
  for (let i = 0; i < seats; i++) {
    const sx = span / 2 - 0.45 - i * 1.0;
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.5, 6), frame);
    post.position.set(sx - 0.1, 0.95, 0);
    root.add(post);
    const d = liteRider(randomLook(rand));
    d.position.set(sx - 0.15, 1.05, 0);
    root.add(d);
    riders.push(d);
    for (const side of [-1, 1]) {
      const leg = new THREE.Group();
      leg.position.set(sx - 0.1, 1.05, side * 0.14);
      const shin = new THREE.Mesh(new THREE.CapsuleGeometry(0.07, 0.45, 3, 6), toon("#2a2638"));
      shin.position.y = -0.3;
      leg.add(shin);
      leg.userData.phase = side > 0 ? 0 : Math.PI;
      root.add(leg);
      legs.push(leg);
    }
  }
  const phase = rand() * 10;
  return {
    root,
    update(t, moving) {
      const spin = moving ? t * 9 + phase : 0;
      for (const w of wheels) w.rotation.z = -spin;
      for (const l of legs) l.rotation.z = moving ? Math.sin(spin + (l.userData.phase as number)) * 0.6 : 0;
      riders.forEach((r, i) => (r.position.y = 1.05 + (moving ? Math.abs(Math.sin(spin + i)) * 0.03 : 0)));
    },
  };
}

function swanBoat(): THREE.Group {
  const g = new THREE.Group();
  const white = toon("#ffffff");
  const hull = new THREE.Mesh(new THREE.SphereGeometry(1.4, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), white);
  hull.scale.set(1.5, 0.7, 1);
  hull.rotation.x = Math.PI;
  hull.position.y = 0.5;
  g.add(hull);
  const deck = new THREE.Mesh(new THREE.CylinderGeometry(1.35, 1.35, 0.25, 14), white);
  deck.scale.set(1.5, 1, 1);
  deck.position.y = 0.5;
  g.add(deck);
  const neck = new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 1.6, 4, 8), white);
  neck.position.set(1.8, 1.5, 0);
  neck.rotation.z = -0.3;
  g.add(neck);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.42, 10, 8), white);
  head.position.set(2.05, 2.45, 0);
  g.add(head);
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.5, 8), toon("#ff8a3c"));
  beak.rotation.z = -Math.PI / 2;
  beak.position.set(2.5, 2.4, 0);
  g.add(beak);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(1, 0.6, 1.8), toon("#ff9ebc"));
  seat.position.set(-0.3, 0.9, 0);
  g.add(seat);
  return g;
}

// ---------------------------------------------------------------- world

export function buildScanno(track: Track): Scenery {
  const group = new THREE.Group();
  const rand = rng(1702); // the year the lake church was built
  const def = track.def;
  const lakeDef = def.lake!;
  const lake = lakeOutline(def, 200);
  const [tx, tz] = lakeTipDir(def);
  const cx = lakeDef.x;
  const cz = lakeDef.z;
  // the side of the road the lake is on (+1 right of travel, -1 left)
  const inner = Math.sign(track.project(cx, cz).lateral) || 1;

  // --- the lake: deep green water, a pebble shore, a darker deep centre
  const heartShape = (size: number) => {
    const pts = heartOutline(size, 120).map(([x, z]) => new THREE.Vector2(x, -z));
    return new THREE.Shape(pts);
  };
  const lakeGroup = new THREE.Group();
  lakeGroup.position.set(cx, 0, cz);
  lakeGroup.rotation.y = -lakeDef.rot;
  const layer = (size: number, color: string, y: number, emissive?: string) => {
    const m = new THREE.Mesh(
      new THREE.ShapeGeometry(heartShape(size), 32),
      new THREE.MeshLambertMaterial({ color, emissive: emissive ?? "#000000", emissiveIntensity: 0.3 }),
    );
    m.rotation.x = -Math.PI / 2;
    m.position.y = y;
    lakeGroup.add(m);
    return m;
  };
  layer(lakeDef.size + 7, "#d8cfb6", 0.02);
  layer(lakeDef.size, "#2f9e8f", 0.04, "#0d4a44");
  layer(lakeDef.size * 0.72, "#23857a", 0.05, "#0b3d38");
  group.add(lakeGroup);

  // --- cycle path on the lake side, with a dashed centre line
  const ribbon = (from: number, to: number, y: number, color: (i: number) => THREE.Color) => {
    const n = track.samples.length;
    const pos: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= n; i++) {
      const p = track.samples[i % n];
      for (const off of [from, to]) pos.push(p.x - p.tz * off, y, p.z + p.tx * off);
      const c = color(i);
      col.push(c.r, c.g, c.b, c.r, c.g, c.b);
    }
    for (let i = 0; i < n; i++) {
      const a = i * 2;
      if (inner * (to - from) > 0) idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
      else idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    return new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }));
  };
  const pathIn = track.limit + 2.2;
  const pathOut = track.limit + 5.4;
  const red = new THREE.Color("#b95a43");
  group.add(ribbon(inner * pathIn, inner * pathOut, 0.04, () => red));
  const mid = (pathIn + pathOut) / 2;
  const white = new THREE.Color("#f6efe6");
  group.add(ribbon(inner * (mid - 0.08), inner * (mid + 0.08), 0.05, (i) => (Math.floor(i / 2) % 2 ? red : white)));

  // --- the bike crossing painted across the road
  const L = track.length;
  const cs = L * (def.crossers.find((c) => c.kind === "bike")?.at ?? 0.57);
  const cp = track.at(cs);
  const crossTex = (() => {
    const c = document.createElement("canvas");
    c.width = 64;
    c.height = 256;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#b95a43";
    ctx.fillRect(0, 0, 64, 256);
    ctx.fillStyle = "#f6efe6";
    for (let y = 0; y < 256; y += 32) {
      ctx.fillRect(0, y, 8, 16);
      ctx.fillRect(56, y, 8, 16);
    }
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    return t;
  })();
  const crossing = new THREE.Mesh(
    new THREE.PlaneGeometry(3.2, (track.limit + 4) * 2),
    new THREE.MeshLambertMaterial({ map: crossTex }),
  );
  crossing.rotation.x = -Math.PI / 2;
  crossing.rotation.z = -Math.atan2(cp.tz, cp.tx);
  crossing.position.set(cp.x, 0.055, cp.z);
  group.add(crossing);

  // --- mountains all around (Monti Marsicani)
  const centre = new THREE.Vector3(20, 0, 95);
  for (let i = 0; i < 18; i++) {
    const a = (i / 18) * Math.PI * 2 + rand() * 0.2;
    const r = 430 + rand() * 140;
    const h = 150 + rand() * 140;
    const m = mountain(rand, 120 + rand() * 80, h, h > 230);
    m.position.x = centre.x + Math.cos(a) * r;
    m.position.z = centre.z + Math.sin(a) * r;
    group.add(m);
  }
  // nearer wooded hills
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 + 0.3;
    const r = 300 + rand() * 50;
    const hill = new THREE.Mesh(new THREE.SphereGeometry(60 + rand() * 30, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), flat(rand() < 0.5 ? "#3f6b3b" : "#4a7a42"));
    hill.scale.y = 0.45 + rand() * 0.2;
    hill.position.set(centre.x + Math.cos(a) * r, -1, centre.z + Math.sin(a) * r);
    group.add(hill);
  }

  // --- the village of Scanno on its hill, to the side of the lake
  const perp = new THREE.Vector2(tz, -tx); // perpendicular to the heart's axis
  const villagePos = new THREE.Vector3(cx + perp.x * 235, 0, cz + perp.y * 235);
  const vil = village(rand);
  vil.position.copy(villagePos);
  vil.rotation.y = Math.atan2(perp.x, perp.y);
  group.add(vil);

  // --- Madonna del Lago at the heart's point, on the shore
  const tip = new THREE.Vector3(cx + tx * (lakeDef.size / 2 - 2), 0, cz + tz * (lakeDef.size / 2 - 2));
  const church = lakeChurch();
  church.position.copy(tip);
  church.rotation.y = Math.atan2(-tx, -tz); // facade towards the water
  church.scale.setScalar(0.9);
  group.add(church);

  // --- Osservatorio del Cuore: up on a hill beyond the point, looking back at the heart
  const vpBase = new THREE.Vector3(cx + tx * 215, 0, cz + tz * 215);
  const vp = viewpointHill();
  vp.position.copy(vpBase);
  vp.rotation.y = Math.atan2(-tx, -tz);
  group.add(vp);
  const viewpoint = {
    pos: new THREE.Vector3(cx + tx * 175, 58, cz + tz * 175),
    look: new THREE.Vector3(cx - tx * 10, 0, cz - tz * 10),
  };

  // --- cyclists on the path (one of them a four-seat tandem)
  const riders = Array.from({ length: 8 }, (_, i) => {
    const seats = i === 0 ? 4 : i === 3 ? 2 : 1;
    const b = buildBike(rand, seats);
    b.root.userData.dynamic = true;
    group.add(b.root);
    return { b, s: rand() * L, dir: rand() < 0.5 ? 1 : -1, speed: 4 + rand() * 3, lane: 0 };
  });
  riders.forEach((r) => (r.lane = inner * (mid + (r.dir > 0 ? -0.8 : 0.8))));

  // --- swan pedal boats on the lake
  const boats = Array.from({ length: 4 }, (_, i) => {
    const m = swanBoat();
    m.userData.dynamic = true;
    group.add(m);
    return { m, a: (i / 4) * Math.PI * 2, r: 12 + i * 6, speed: 0.04 + rand() * 0.03 };
  });

  const villageR = 75;
  const blocked = (x: number, z: number) => {
    if (insidePolygon(x, z, lake)) return true;
    if (Math.hypot(x - villagePos.x, z - villagePos.z) < villageR) return true;
    if (Math.hypot(x - vpBase.x, z - vpBase.z) < 62) return true;
    if (Math.hypot(x - tip.x, z - tip.z) < 14) return true;
    const p = track.project(x, z);
    return Math.abs(p.lateral) < pathOut + 2;
  };

  return {
    group,
    viewpoint,
    blocked,
    sky: { top: "#7f8cff", horizon: "#ffc6d3" },
    light: { sky: "#ffe6ef", ground: "#5f8f4a", intensity: 1.9, sun: "#fff1dc" },
    ground: "#78b860",
    // a low wooden fence on the lake side, so you can see the cyclists
    edge: (side) => (side === inner ? "fence" : "hedge"),
    woods: {
      count: 520,
      pineShare: 0.45,
      pine: ["#2b5e3f", "#336b45", "#264f37"],
      broad: ["#4f8a3c", "#5e9944", "#6aa34a", "#8fae46", "#c9a23e"],
      area: [-300, -200, 640, 560],
    },
    update(t) {
      for (const r of riders) {
        const s = r.s + r.dir * r.speed * t;
        const p = track.pointAt(s, r.lane);
        const a = track.at(s);
        r.b.root.position.set(p.x, 0, p.z);
        r.b.root.rotation.y = -(Math.atan2(a.tz, a.tx) + (r.dir < 0 ? Math.PI : 0));
        r.b.update(t, true);
      }
      for (const b of boats) {
        const a = b.a + t * b.speed;
        // circle around the lake's deep centre, gently bobbing
        b.m.position.set(cx + Math.cos(a) * b.r - tx * 8, Math.sin(t * 1.4 + b.a) * 0.08, cz + Math.sin(a) * b.r * 0.8 - tz * 8);
        b.m.rotation.y = -(a + Math.PI / 2);
      }
    },
  };
}
