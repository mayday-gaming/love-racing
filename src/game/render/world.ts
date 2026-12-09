// The 3D world around the track: ground, road, curbs, hedge, lake, trees,
// and the heart arch over the start line.

import * as THREE from "three";
import type { Track } from "../sim/track";
import { buildScanno, type Scenery } from "./scanno";
import { BIKE_CROSSING } from "../sim/items";

export const SKY_TOP = new THREE.Color("#7f8cff");
export const SKY_HORIZON = new THREE.Color("#ffc6d3");

const ROAD = "#3b3552";
const GRASS = "#78b860";
const HEDGE = "#3f7f45";
const CURB_A = "#ff4f7b";
const CURB_B = "#f6efe6";

/** A ribbon following the track between two lateral offsets. */
function ribbon(track: Track, from: number, to: number, y: number, colors?: (i: number) => THREE.Color): THREE.BufferGeometry {
  const n = track.samples.length;
  const pos = new Float32Array((n + 1) * 2 * 3);
  const col = colors ? new Float32Array((n + 1) * 2 * 3) : null;
  for (let i = 0; i <= n; i++) {
    const p = track.samples[i % n];
    const a = { x: p.x - p.tz * from, z: p.z + p.tx * from };
    const b = { x: p.x - p.tz * to, z: p.z + p.tx * to };
    pos.set([a.x, y, a.z, b.x, y, b.z], i * 6);
    if (col && colors) {
      const c = colors(i);
      col.set([c.r, c.g, c.b, c.r, c.g, c.b], i * 6);
    }
  }
  const idx: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = i * 2;
    // counter-clockwise seen from above, so the face points up (+y)
    idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.BufferAttribute(pos, 3));
  if (col) g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** A vertical wall following the track at a lateral offset. */
function wall(
  track: Track,
  lateral: number,
  height: number,
  thickness: number,
  gap: (i: number) => boolean = () => false,
  base = 0,
): THREE.BufferGeometry {
  const n = track.samples.length;
  const verts: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= n; i++) {
    const p = track.samples[i % n];
    for (const off of [lateral - thickness / 2, lateral + thickness / 2]) {
      const x = p.x - p.tz * off;
      const z = p.z + p.tx * off;
      verts.push(x, base, z, x, base + height, z);
    }
  }
  for (let i = 0; i < n; i++) {
    if (gap(i)) continue;
    const a = i * 4;
    const b = a + 4;
    // inner face, outer face, top
    idx.push(a, b, a + 1, a + 1, b, b + 1);
    idx.push(a + 2, a + 3, b + 2, a + 3, b + 3, b + 2);
    idx.push(a + 1, b + 1, a + 3, a + 3, b + 1, b + 3);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function heartShape(size: number): THREE.Shape {
  // classic two-bezier heart, point at the bottom (−y)
  const s = size / 2;
  const h = new THREE.Shape();
  h.moveTo(0, -s);
  h.bezierCurveTo(-s * 0.2, -s * 0.55, -s, -s * 0.2, -s, s * 0.35);
  h.bezierCurveTo(-s, s * 0.85, -s * 0.35, s * 1.05, 0, s * 0.55);
  h.bezierCurveTo(s * 0.35, s * 1.05, s, s * 0.85, s, s * 0.35);
  h.bezierCurveTo(s, -s * 0.2, s * 0.2, -s * 0.55, 0, -s);
  return h;
}

function checkerTexture(): THREE.Texture {
  const c = document.createElement("canvas");
  c.width = 64;
  c.height = 16;
  const ctx = c.getContext("2d")!;
  for (let x = 0; x < 16; x++)
    for (let y = 0; y < 4; y++) {
      ctx.fillStyle = (x + y) % 2 ? "#1d1a2e" : "#f6efe6";
      ctx.fillRect(x * 4, y * 4, 4, 4);
    }
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function skyDome(): THREE.Mesh {
  const geo = new THREE.SphereGeometry(900, 24, 12);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: { top: { value: SKY_TOP }, horizon: { value: SKY_HORIZON } },
    vertexShader: `varying vec3 vPos; void main(){ vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 top; uniform vec3 horizon; varying vec3 vPos;
      void main(){ float h = clamp(normalize(vPos).y * 2.2, 0.0, 1.0); gl_FragColor = vec4(mix(horizon, top, h), 1.0); }`,
  });
  return new THREE.Mesh(geo, mat);
}

/** Deterministic pseudo-random so the scenery is the same every race. */
function rng(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

export interface World {
  group: THREE.Group;
  scenery: Scenery;
}

export function buildWorld(track: Track): World {
  const world = new THREE.Group();
  const lambert = (color: string) => new THREE.MeshLambertMaterial({ color });

  world.add(skyDome());

  // ground
  const ground = new THREE.Mesh(new THREE.CircleGeometry(900, 48), lambert(GRASS));
  ground.rotation.x = -Math.PI / 2;
  world.add(ground);

  // road + curbs + centre line
  world.add(new THREE.Mesh(ribbon(track, -track.halfWidth, track.halfWidth, 0.03), lambert(ROAD)));
  const curbColor = (i: number) => new THREE.Color(Math.floor(i / 3) % 2 ? CURB_A : CURB_B);
  const curbMat = new THREE.MeshLambertMaterial({ vertexColors: true });
  world.add(new THREE.Mesh(ribbon(track, track.halfWidth, track.halfWidth + 1.1, 0.05, curbColor), curbMat));
  world.add(new THREE.Mesh(ribbon(track, -track.halfWidth - 1.1, -track.halfWidth, 0.05, curbColor), curbMat));
  const dash = (i: number) => new THREE.Color(Math.floor(i / 4) % 2 ? ROAD : "#8d86a8");
  world.add(
    new THREE.Mesh(ribbon(track, -0.15, 0.15, 0.04, dash), new THREE.MeshLambertMaterial({ vertexColors: true })),
  );

  // Scanno: lake, mountains, village, church, viewpoint, cycle path
  const scenery = buildScanno(track);
  world.add(scenery.group);
  const inner = Math.sign(track.project(track.def.lake.x, track.def.lake.z).lateral) || 1;

  // gaps where the cycle path crosses the road
  const crossIdx = Math.round((track.length * BIKE_CROSSING) / track.step);
  const gap = (i: number) => Math.abs(i - crossIdx) < 4 || Math.abs(i - crossIdx - track.samples.length) < 4;

  // outer edge: a hedge; lake side: a low wooden fence so you can see the cyclists
  const hedgeMat = new THREE.MeshLambertMaterial({ color: HEDGE, side: THREE.DoubleSide });
  world.add(new THREE.Mesh(wall(track, -inner * (track.limit + 0.6), 1.3, 1.2, gap), hedgeMat));
  const woodMat = new THREE.MeshLambertMaterial({ color: "#8a5f3c", side: THREE.DoubleSide });
  for (const y of [0.45, 0.9]) {
    world.add(new THREE.Mesh(wall(track, inner * (track.limit + 0.6), 0.12, 0.12, gap, y), woodMat));
  }
  const postGeo = new THREE.BoxGeometry(0.18, 1.15, 0.18);
  const posts: THREE.Vector3[] = [];
  for (let i = 0; i < track.samples.length; i += 3) {
    if (gap(i)) continue;
    const p = track.samples[i];
    const off = inner * (track.limit + 0.6);
    posts.push(new THREE.Vector3(p.x - p.tz * off, 0.57, p.z + p.tx * off));
  }
  const postMesh = new THREE.InstancedMesh(postGeo, woodMat, posts.length);
  posts.forEach((p, i) => postMesh.setMatrixAt(i, new THREE.Matrix4().makeTranslation(p.x, p.y, p.z)));
  world.add(postMesh);

  // start/finish line and heart arch
  const start = track.at(0);
  const heading = Math.atan2(start.tz, start.tx);
  const line = new THREE.Mesh(
    new THREE.PlaneGeometry(2.4, track.def.width, 1, 1),
    new THREE.MeshLambertMaterial({ map: checkerTexture() }),
  );
  line.rotation.x = -Math.PI / 2;
  line.rotation.z = -heading;
  line.position.set(start.x, 0.06, start.z);
  world.add(line);

  const arch = new THREE.Group();
  const post = new THREE.CylinderGeometry(0.45, 0.55, 8, 10);
  const postMat = lambert("#f6efe6");
  for (const side of [-1, 1]) {
    const m = new THREE.Mesh(post, postMat);
    m.position.set(0, 4, side * (track.halfWidth + 2));
    arch.add(m);
  }
  const beam = new THREE.Mesh(new THREE.BoxGeometry(0.8, 1.6, track.def.width + 4.8), new THREE.MeshLambertMaterial({ map: checkerTexture() }));
  beam.position.y = 8;
  arch.add(beam);
  const heart = new THREE.Mesh(
    new THREE.ExtrudeGeometry(heartShape(7), { depth: 1.2, bevelEnabled: true, bevelSize: 0.25, bevelThickness: 0.25, bevelSegments: 2 }),
    new THREE.MeshLambertMaterial({ color: CURB_A, emissive: "#7a1030", emissiveIntensity: 0.4 }),
  );
  heart.rotation.y = Math.PI / 2;
  heart.position.set(-0.6, 12.3, 0);
  arch.add(heart);
  arch.position.set(start.x, 0, start.z);
  arch.rotation.y = -heading;
  world.add(arch);

  // woods of beech and pine, avoiding the lake, path, village and viewpoint
  const rand = rng(7);
  const spots: THREE.Vector3[] = [];
  for (let tries = 0; spots.length < 520 && tries < 12000; tries++) {
    const x = -300 + rand() * 640;
    const z = -200 + rand() * 560;
    if (scenery.blocked(x, z)) continue;
    spots.push(new THREE.Vector3(x, 0, z));
  }
  const trunkGeo = new THREE.CylinderGeometry(0.35, 0.5, 2.4, 6);
  const pineGeo = new THREE.ConeGeometry(2.4, 7, 7);
  const beechGeo = new THREE.IcosahedronGeometry(3, 0);
  const isPine = spots.map(() => rand() < 0.45);
  const pines = spots.filter((_, i) => isPine[i]);
  const beeches = spots.filter((_, i) => !isPine[i]);
  const trunks = new THREE.InstancedMesh(trunkGeo, lambert("#6e4e3a"), spots.length);
  const pineMesh = new THREE.InstancedMesh(pineGeo, new THREE.MeshLambertMaterial({ color: "#ffffff", flatShading: true }), pines.length);
  const beechMesh = new THREE.InstancedMesh(beechGeo, new THREE.MeshLambertMaterial({ color: "#ffffff", flatShading: true }), beeches.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const pineColors = ["#2b5e3f", "#336b45", "#264f37"].map((c) => new THREE.Color(c));
  const beechColors = ["#4f8a3c", "#5e9944", "#6aa34a", "#8fae46", "#c9a23e"].map((c) => new THREE.Color(c));
  spots.forEach((p, i) => {
    const s = 0.8 + rand() * 0.9;
    m.compose(new THREE.Vector3(p.x, 1.2 * s, p.z), q, new THREE.Vector3(s, s, s));
    trunks.setMatrixAt(i, m);
  });
  pines.forEach((p, i) => {
    const s = 0.9 + rand() * 0.9;
    m.compose(new THREE.Vector3(p.x, 5.6 * s, p.z), q, new THREE.Vector3(s, s * (1 + rand() * 0.3), s));
    pineMesh.setMatrixAt(i, m);
    pineMesh.setColorAt(i, pineColors[i % pineColors.length]);
  });
  beeches.forEach((p, i) => {
    const s = 0.8 + rand() * 0.7;
    const rot = new THREE.Quaternion().setFromEuler(new THREE.Euler(rand(), rand() * 6, rand()));
    m.compose(new THREE.Vector3(p.x, 4.6 * s, p.z), rot, new THREE.Vector3(s * 1.1, s, s * 1.1));
    beechMesh.setMatrixAt(i, m);
    // mostly green, a few early-autumn yellows
    beechMesh.setColorAt(i, beechColors[rand() < 0.12 ? 4 : Math.floor(rand() * 4)]);
  });
  world.add(trunks, pineMesh, beechMesh);

  // light
  world.add(new THREE.HemisphereLight("#ffe6ef", "#5f8f4a", 1.9));
  const sun = new THREE.DirectionalLight("#fff1dc", 1.6);
  sun.position.set(-120, 160, -60);
  world.add(sun);

  return { group: world, scenery };
}
