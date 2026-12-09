// The 3D world around the track: ground, road, curbs, hedge, lake, trees,
// and the heart arch over the start line.

import * as THREE from "three";
import type { CrosserDef, Track } from "../sim/track";
import { buildScanno } from "./scanno";
import { buildLochNess } from "./lochness";
import { buildSkye } from "./skye";
import { buildArena } from "./arena";
import { buildTobermory } from "./tobermory";
import { buildLesina } from "./lesina";
import { buildRovaniemi } from "./rovaniemi";
import type { Scenery } from "./theme";
import { mergeStatic } from "./kit";


const ROAD = "#3b3552";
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

function skyDome(top: THREE.Color, horizon: THREE.Color): THREE.Mesh {
  const geo = new THREE.SphereGeometry(900, 24, 12);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: { top: { value: top }, horizon: { value: horizon } },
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

  const builders = {
    scanno: buildScanno,
    lochness: buildLochNess,
    tobermory: buildTobermory,
    skye: buildSkye,
    lesina: buildLesina,
    rovaniemi: buildRovaniemi,
    arena: buildArena,
  };
  const scenery = builders[track.def.theme](track);
  world.add(scenery.group);
  mergeStatic(scenery.group); // hundreds of static boxes → a few draw calls
  world.add(skyDome(new THREE.Color(scenery.sky.top), new THREE.Color(scenery.sky.horizon)));

  // ground
  const ground = new THREE.Mesh(new THREE.CircleGeometry(900, 48), lambert(scenery.ground));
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

  // gaps in the roadside wherever something crosses the road
  const n = track.samples.length;
  const crossIdx = track.def.crossers.flatMap((c: CrosserDef) =>
    c.offsets.map((ds) => Math.round(((track.length * c.at + ds) % track.length) / track.step)),
  );
  const gap = (i: number) => crossIdx.some((c) => Math.min(Math.abs(i - c), n - Math.abs(i - c)) < 4);

  // the road's edges: hedges, wooden fences or dry-stone walls
  const hedgeMat = new THREE.MeshLambertMaterial({ color: HEDGE, side: THREE.DoubleSide });
  const woodMat = new THREE.MeshLambertMaterial({ color: "#8a5f3c", side: THREE.DoubleSide });
  const stoneMat = new THREE.MeshLambertMaterial({ color: "#8c877b", side: THREE.DoubleSide, flatShading: true });
  for (const side of [1, -1] as const) {
    const off = side * (track.limit + 0.6);
    const style = scenery.edge(side);
    if (style === "hedge") {
      world.add(new THREE.Mesh(wall(track, off, 1.3, 1.2, gap), hedgeMat));
    } else if (style === "snow") {
      // a ploughed snow bank
      world.add(new THREE.Mesh(wall(track, off, 1.0, 1.8, gap), new THREE.MeshLambertMaterial({ color: "#f4f8fb", side: THREE.DoubleSide })));
    } else if (style === "wall") {
      world.add(new THREE.Mesh(wall(track, off, 0.95, 0.8, gap), stoneMat));
      world.add(new THREE.Mesh(wall(track, off, 0.12, 0.95, gap, 0.95), new THREE.MeshLambertMaterial({ color: "#6f6a60", side: THREE.DoubleSide })));
    } else {
      for (const y of [0.45, 0.9]) world.add(new THREE.Mesh(wall(track, off, 0.12, 0.12, gap, y), woodMat));
      const postGeo = new THREE.BoxGeometry(0.18, 1.15, 0.18);
      const posts: THREE.Vector3[] = [];
      for (let i = 0; i < n; i += 3) {
        if (gap(i)) continue;
        const p = track.samples[i];
        posts.push(new THREE.Vector3(p.x - p.tz * off, 0.57, p.z + p.tx * off));
      }
      const postMesh = new THREE.InstancedMesh(postGeo, woodMat, posts.length);
      posts.forEach((p, i) => postMesh.setMatrixAt(i, new THREE.Matrix4().makeTranslation(p.x, p.y, p.z)));
      world.add(postMesh);
    }
  }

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
  const W = scenery.woods;
  for (let tries = 0; spots.length < W.count && tries < W.count * 25; tries++) {
    const x = W.area[0] + rand() * W.area[2];
    const z = W.area[1] + rand() * W.area[3];
    if (scenery.blocked(x, z)) continue;
    spots.push(new THREE.Vector3(x, 0, z));
  }
  const trunkGeo = new THREE.CylinderGeometry(0.35, 0.5, 2.4, 6);
  const pineGeo = new THREE.ConeGeometry(2.4, 7, 7);
  const beechGeo = new THREE.IcosahedronGeometry(3, 0);
  const isPine = spots.map(() => rand() < W.pineShare);
  const pines = spots.filter((_, i) => isPine[i]);
  const beeches = spots.filter((_, i) => !isPine[i]);
  const trunks = new THREE.InstancedMesh(trunkGeo, lambert("#6e4e3a"), spots.length);
  const pineMesh = new THREE.InstancedMesh(pineGeo, new THREE.MeshLambertMaterial({ color: "#ffffff", flatShading: true }), pines.length);
  const beechMesh = new THREE.InstancedMesh(beechGeo, new THREE.MeshLambertMaterial({ color: "#ffffff", flatShading: true }), beeches.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const pineColors = W.pine.map((c) => new THREE.Color(c));
  const beechColors = W.broad.map((c) => new THREE.Color(c));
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
    beechMesh.setColorAt(i, beechColors[Math.floor(rand() * beechColors.length)]);
  });
  world.add(trunks, pineMesh, beechMesh);

  // light
  world.add(new THREE.HemisphereLight(scenery.light.sky, scenery.light.ground, scenery.light.intensity));
  const sun = new THREE.DirectionalLight(scenery.light.sun, 1.6);
  sun.position.set(-120, 160, -60);
  world.add(sun);

  return { group: world, scenery };
}
