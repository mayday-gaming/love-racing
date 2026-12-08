// The 3D world around the track: ground, road, curbs, hedge, lake, trees,
// and the heart arch over the start line.

import * as THREE from "three";
import type { Track } from "../sim/track";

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
function wall(track: Track, lateral: number, height: number, thickness: number): THREE.BufferGeometry {
  const n = track.samples.length;
  const verts: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= n; i++) {
    const p = track.samples[i % n];
    for (const off of [lateral - thickness / 2, lateral + thickness / 2]) {
      const x = p.x - p.tz * off;
      const z = p.z + p.tx * off;
      verts.push(x, 0, z, x, height, z);
    }
  }
  for (let i = 0; i < n; i++) {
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

export function buildWorld(track: Track): THREE.Group {
  const world = new THREE.Group();
  const lambert = (color: string) => new THREE.MeshLambertMaterial({ color });

  world.add(skyDome());

  // ground
  const ground = new THREE.Mesh(new THREE.CircleGeometry(700, 48), lambert(GRASS));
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

  // hedges at the edge of the world
  const hedgeMat = new THREE.MeshLambertMaterial({ color: HEDGE, side: THREE.DoubleSide });
  world.add(new THREE.Mesh(wall(track, track.limit + 0.6, 1.3, 1.2), hedgeMat));
  world.add(new THREE.Mesh(wall(track, -track.limit - 0.6, 1.3, 1.2), hedgeMat));

  // heart-shaped lake in the infield
  const lakeShape = heartShape(70);
  const lake = new THREE.Mesh(
    new THREE.ShapeGeometry(lakeShape, 24),
    new THREE.MeshLambertMaterial({ color: "#5ab8e6", emissive: "#1d4f7a", emissiveIntensity: 0.35 }),
  );
  lake.rotation.x = -Math.PI / 2;
  lake.position.set(10, 0.02, 95);
  world.add(lake);
  const shore = new THREE.Mesh(new THREE.ShapeGeometry(heartShape(78), 24), lambert("#e8d7a8"));
  shore.rotation.x = -Math.PI / 2;
  shore.position.set(10, 0.01, 95.5);
  world.add(shore);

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

  // trees: instanced, outside the hedge and away from the lake
  const rand = rng(7);
  const spots: THREE.Vector3[] = [];
  for (let tries = 0; spots.length < 260 && tries < 6000; tries++) {
    const x = -220 + rand() * 470;
    const z = -110 + rand() * 410;
    const proj = track.project(x, z);
    if (Math.abs(proj.lateral) < track.limit + 4) continue;
    if (Math.hypot(x - 10, z - 95) < 48) continue;
    spots.push(new THREE.Vector3(x, 0, z));
  }
  const trunkGeo = new THREE.CylinderGeometry(0.35, 0.5, 2.4, 6);
  const crownGeo = new THREE.ConeGeometry(2.6, 6.5, 7);
  const trunks = new THREE.InstancedMesh(trunkGeo, lambert("#7a5640"), spots.length);
  const crowns = new THREE.InstancedMesh(crownGeo, lambert("#2f8a5a"), spots.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const crownColors = ["#2f8a5a", "#3e9e5f", "#ff9eb8", "#2b7a55"].map((c) => new THREE.Color(c));
  spots.forEach((p, i) => {
    const s = 0.8 + rand() * 0.8;
    m.compose(new THREE.Vector3(p.x, 1.2 * s, p.z), q, new THREE.Vector3(s, s, s));
    trunks.setMatrixAt(i, m);
    m.compose(new THREE.Vector3(p.x, (2.4 + 3.2) * s, p.z), q, new THREE.Vector3(s, s, s));
    crowns.setMatrixAt(i, m);
    // a few cherry-blossom pink trees
    crowns.setColorAt(i, crownColors[rand() < 0.18 ? 2 : Math.floor(rand() * 2) === 0 ? 0 : 1]);
  });
  world.add(trunks, crowns);

  // light
  world.add(new THREE.HemisphereLight("#ffe6ef", "#5f8f4a", 1.9));
  const sun = new THREE.DirectionalLight("#fff1dc", 1.6);
  sun.position.set(-120, 160, -60);
  world.add(sun);

  return world;
}
