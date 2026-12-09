// Small shared builders for scenery.

import * as THREE from "three";
import type { Track } from "../sim/track";
import { flat } from "./scanno";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/**
 * A body of water on one side of the track, as a polygon: for each x, the
 * shore sits `clearance` metres beyond the nearest road point on that side.
 * `side` = -1 for water at smaller z (north), +1 for larger z.
 */
export function shorePolygon(
  track: Track,
  opts: { side: -1 | 1; x0: number; x1: number; far: number; clearance: number; open: number },
): [number, number][] {
  const pts: [number, number][] = [];
  for (let x = opts.x0; x <= opts.x1; x += 8) {
    let edge = opts.side < 0 ? opts.open : -opts.open;
    for (const p of track.samples) {
      if (Math.abs(p.x - x) > track.limit + opts.clearance) continue;
      const dz = Math.sqrt(Math.max(0, (track.limit + opts.clearance) ** 2 - (p.x - x) ** 2));
      edge = opts.side < 0 ? Math.min(edge, p.z - dz) : Math.max(edge, p.z + dz);
    }
    pts.push([x, edge]);
  }
  // smooth the shore a little
  const sm = pts.map(([x], i) => {
    let z = 0;
    let n = 0;
    for (let k = -2; k <= 2; k++) {
      const q = pts[Math.min(pts.length - 1, Math.max(0, i + k))];
      z += q[1];
      n++;
    }
    return [x, opts.side < 0 ? Math.min(z / n, pts[i][1]) : Math.max(z / n, pts[i][1])] as [number, number];
  });
  sm.push([opts.x1, opts.far], [opts.x0, opts.far]);
  return sm;
}

/** A flat mesh from a polygon in world XZ. */
export function polygonMesh(poly: [number, number][], material: THREE.Material, y: number): THREE.Mesh {
  const shape = new THREE.Shape(poly.map(([x, z]) => new THREE.Vector2(x, -z)));
  const m = new THREE.Mesh(new THREE.ShapeGeometry(shape), material);
  m.rotation.x = -Math.PI / 2;
  m.position.y = y;
  return m;
}

/** A rounded green hill (dome). */
export function hill(radius: number, height: number, color: string): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.SphereGeometry(radius, 12, 7, 0, Math.PI * 2, 0, Math.PI / 2), flat(color));
  m.scale.y = height / radius;
  return m;
}

/** A flag on a pole; `draw` paints the 128×80 cloth. */
export function flagPole(draw: (ctx: CanvasRenderingContext2D) => void): { root: THREE.Group; update(t: number): void } {
  const root = new THREE.Group();
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.1, 7, 8), flat("#e8e4dc"));
  pole.position.y = 3.5;
  root.add(pole);
  const c = document.createElement("canvas");
  c.width = 128;
  c.height = 80;
  draw(c.getContext("2d")!);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const geo = new THREE.PlaneGeometry(2.4, 1.5, 8, 1);
  const cloth = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: tex, side: THREE.DoubleSide }));
  cloth.position.set(1.2, 6.2, 0);
  root.add(cloth);
  const base = geo.attributes.position.array.slice();
  return {
    root,
    update(t) {
      const pos = geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const x = base[i * 3];
        pos.setZ(i, Math.sin(t * 6 - x * 2) * 0.12 * (x + 1.2));
      }
      pos.needsUpdate = true;
    },
  };
}

export function saltire(ctx: CanvasRenderingContext2D) {
  ctx.fillStyle = "#005eb8";
  ctx.fillRect(0, 0, 128, 80);
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 14;
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(128, 80);
  ctx.moveTo(128, 0);
  ctx.lineTo(0, 80);
  ctx.stroke();
}

/** Purple heather tufts, instanced. */
export function heather(spots: THREE.Vector3[], rand: () => number): THREE.InstancedMesh {
  const geo = new THREE.IcosahedronGeometry(1, 0);
  const mesh = new THREE.InstancedMesh(geo, new THREE.MeshLambertMaterial({ color: "#ffffff", flatShading: true }), spots.length);
  const colors = ["#8e5a9e", "#a46cb0", "#7a4e8a", "#b689b8"].map((c) => new THREE.Color(c));
  const m = new THREE.Matrix4();
  spots.forEach((p, i) => {
    const s = 0.6 + rand() * 1.2;
    m.compose(new THREE.Vector3(p.x, 0.2 * s, p.z), new THREE.Quaternion(), new THREE.Vector3(s * 1.4, s * 0.5, s * 1.2));
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, colors[i % colors.length]);
  });
  return mesh;
}

/** Distance from a point to a polyline. */
export function distToPolyline(x: number, z: number, line: [number, number][]): number {
  let best = Infinity;
  for (let i = 0; i < line.length - 1; i++) {
    const [ax, az] = line[i];
    const [bx, bz] = line[i + 1];
    const dx = bx - ax;
    const dz = bz - az;
    const t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, Math.hypot(x - (ax + dx * t), z - (az + dz * t)));
  }
  return best;
}

/** A ribbon of water following a polyline (a river). */
export function riverMesh(line: [number, number][], width: number, material: THREE.Material, y: number): THREE.Mesh {
  const pos: number[] = [];
  const idx: number[] = [];
  line.forEach(([x, z], i) => {
    const [px, pz] = line[Math.max(0, i - 1)];
    const [nx, nz] = line[Math.min(line.length - 1, i + 1)];
    const dx = nx - px;
    const dz = nz - pz;
    const len = Math.hypot(dx, dz) || 1;
    const ox = (-dz / len) * (width / 2);
    const oz = (dx / len) * (width / 2);
    pos.push(x - ox, y, z - oz, x + ox, y, z + oz);
    if (i > 0) {
      const a = (i - 1) * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return new THREE.Mesh(g, material);
}

/**
 * Merge every static mesh under `root` into one mesh per material look, so a
 * town of hundreds of boxes costs a handful of draw calls. Subtrees marked
 * with `userData.dynamic = true` (things that move) are left alone, as are
 * instanced meshes.
 */
export function mergeStatic(root: THREE.Object3D): void {
  root.updateMatrixWorld(true);
  const inverse = new THREE.Matrix4().copy(root.matrixWorld).invert();
  const buckets = new Map<string, { material: THREE.Material; geos: THREE.BufferGeometry[] }>();
  const remove: THREE.Mesh[] = [];

  const visit = (o: THREE.Object3D) => {
    if (o.userData.dynamic) return;
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh && !(o as THREE.InstancedMesh).isInstancedMesh && !Array.isArray(mesh.material)) {
      const m = mesh.material as THREE.MeshLambertMaterial & { map?: THREE.Texture | null };
      const key = [
        m.type,
        m.color?.getHexString(),
        m.emissive?.getHexString(),
        (m as THREE.MeshLambertMaterial).emissiveIntensity,
        m.flatShading,
        m.vertexColors,
        m.transparent,
        m.opacity,
        m.side,
        m.map?.uuid ?? "",
        (m as unknown as { gradientMap?: THREE.Texture }).gradientMap?.uuid ?? "",
      ].join("|");
      let g = mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone();
      // keep only what the material needs, so all geometries in a bucket match
      for (const name of Object.keys(g.attributes)) {
        if (name === "position" || name === "normal") continue;
        if (name === "color" && m.vertexColors) continue;
        if (name === "uv" && m.map) continue;
        g.deleteAttribute(name);
      }
      if (!g.attributes.normal) g.computeVertexNormals();
      g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse, mesh.matrixWorld));
      const b = buckets.get(key) ?? { material: m, geos: [] };
      b.geos.push(g);
      buckets.set(key, b);
      remove.push(mesh);
    }
    for (const c of [...o.children]) visit(c);
  };
  for (const c of [...root.children]) visit(c);

  for (const mesh of remove) mesh.removeFromParent();
  for (const { material, geos } of buckets.values()) {
    const merged = mergeGeometries(geos, false);
    if (!merged) continue;
    root.add(new THREE.Mesh(merged, material));
  }
}
