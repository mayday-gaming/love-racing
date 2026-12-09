// The balloon-battle arena: a Highland Games field in a glen. A ring of
// tarmac around a heart-shaped fountain, striped tents, a grandstand,
// saltires in the wind and the mountains all around.

import * as THREE from "three";
import type { Track } from "../sim/track";
import { heartOutline } from "../sim/scenery";
import type { Scenery } from "./theme";
import { flat, mountain, rng } from "./scanno";
import { flagPole, saltire } from "./kit";

function tent(rand: () => number, colors: [string, string]): THREE.Group {
  const g = new THREE.Group();
  const r = 3 + rand() * 1.5;
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(r, r, 2.2, 12, 1, true), flat(colors[1]));
  wall.position.y = 1.1;
  const stripes = 12;
  const roofGeo = new THREE.ConeGeometry(r * 1.12, 2.6, stripes);
  const pos = roofGeo.attributes.position as THREE.BufferAttribute;
  const cols: number[] = [];
  const a = new THREE.Color(colors[0]);
  const b = new THREE.Color(colors[1]);
  for (let i = 0; i < pos.count; i++) {
    const ang = Math.atan2(pos.getZ(i), pos.getX(i));
    const k = Math.floor(((ang + Math.PI) / (2 * Math.PI)) * stripes) % 2;
    const c = k ? a : b;
    cols.push(c.r, c.g, c.b);
  }
  roofGeo.setAttribute("color", new THREE.Float32BufferAttribute(cols, 3));
  const roof = new THREE.Mesh(roofGeo, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  roof.position.y = 2.2 + 1.3;
  const pennant = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.7, 4), flat(colors[0]));
  pennant.position.y = 5.2;
  g.add(wall, roof, pennant);
  return g;
}

function grandstand(length: number): THREE.Group {
  const g = new THREE.Group();
  const wood = flat("#7a5a3c");
  for (let step = 0; step < 4; step++) {
    const s = new THREE.Mesh(new THREE.BoxGeometry(length, 0.6, 1.4), wood);
    s.position.set(0, 0.3 + step * 0.6, -step * 1.3);
    g.add(s);
  }
  // a crowd of little blobs in tartan colours
  const palette = ["#c8102e", "#005eb8", "#2f7d4a", "#ffc93c", "#f6efe6", "#ff4f7b"];
  const geo = new THREE.SphereGeometry(0.32, 6, 5);
  for (let step = 0; step < 4; step++) {
    for (let x = -length / 2 + 0.6; x < length / 2; x += 0.9) {
      if (((x * 7 + step * 3) | 0) % 5 === 0) continue;
      const m = new THREE.Mesh(geo, flat(palette[Math.abs((x * 3 + step) | 0) % palette.length]));
      m.position.set(x, 0.9 + step * 0.6, -step * 1.3 - 0.2);
      m.scale.y = 1.4;
      g.add(m);
    }
  }
  const roof = new THREE.Mesh(new THREE.BoxGeometry(length + 1, 0.25, 6.5), flat("#c8102e"));
  roof.position.set(0, 4.6, -2.2);
  g.add(roof);
  return g;
}

export function buildArena(track: Track): Scenery {
  const group = new THREE.Group();
  const rand = rng(1314);

  // the fountain in the middle: a heart pool with a jet
  const heart = new THREE.Shape(heartOutline(22, 80).map(([x, z]) => new THREE.Vector2(x, -z)));
  const rim = new THREE.Mesh(new THREE.ExtrudeGeometry(heart, { depth: 0.8, bevelEnabled: false }), flat("#d8cfb6"));
  rim.rotation.x = -Math.PI / 2;
  const water = new THREE.Mesh(
    new THREE.ShapeGeometry(new THREE.Shape(heartOutline(19, 80).map(([x, z]) => new THREE.Vector2(x, -z)))),
    new THREE.MeshLambertMaterial({ color: "#2f9e8f", emissive: "#0d4a44", emissiveIntensity: 0.3 }),
  );
  water.rotation.x = -Math.PI / 2;
  water.position.y = 0.85;
  const jet = new THREE.Mesh(
    new THREE.CylinderGeometry(0.25, 0.6, 5, 10, 1, true),
    new THREE.MeshBasicMaterial({ color: "#dff6ff", transparent: true, opacity: 0.6 }),
  );
  jet.position.y = 3.3;
  const fountain = new THREE.Group();
  fountain.add(rim, water, jet);
  fountain.userData.dynamic = true;
  group.add(fountain);

  // tents and the grandstand around the field
  const tentColors: [string, string][] = [
    ["#c8102e", "#f6efe6"],
    ["#005eb8", "#f6efe6"],
    ["#2f7d4a", "#ffc93c"],
    ["#ff4f7b", "#f6efe6"],
  ];
  const outer = track.limit + 8;
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + 0.3;
    if (Math.abs(Math.sin(a)) > 0.92 && Math.cos(a) < 0) continue; // the grandstand side
    const t = tent(rand, tentColors[i % tentColors.length]);
    const r = outer + 12 + rand() * 6;
    t.position.set(Math.cos(a) * r * 1.1, 0, Math.sin(a) * r);
    group.add(t);
  }
  const stand = grandstand(34);
  stand.position.set(0, 0, outer + 10);
  stand.rotation.y = Math.PI;
  group.add(stand);

  // saltires around the field
  const flags: ReturnType<typeof flagPole>[] = [];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const f = flagPole(saltire);
    f.root.position.set(Math.cos(a) * (outer + 3), 0, Math.sin(a) * (outer + 2));
    f.root.rotation.y = -a;
    f.root.userData.dynamic = true;
    group.add(f.root);
    flags.push(f);
  }

  // a glen: mountains in a ring
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2 + rand() * 0.2;
    const r = 240 + rand() * 80;
    const m = mountain(rand, 70 + rand() * 50, 60 + rand() * 70, rand() < 0.4);
    m.position.set(Math.cos(a) * r, 0, Math.sin(a) * r);
    group.add(m);
  }

  const blocked = (x: number, z: number) => Math.hypot(x / 1.1, z) < outer + 30;

  return {
    group,
    blocked,
    viewpoint: { pos: new THREE.Vector3(-90, 40, -95), look: new THREE.Vector3(0, 0, 0) },
    sky: { top: "#7fa6d6", horizon: "#e4ecf2" },
    light: { sky: "#f4f7fb", ground: "#6f8a4f", intensity: 1.9, sun: "#fff4e0" },
    ground: "#6f9a4f",
    edge: () => "fence",
    woods: { count: 90, pineShare: 0.7, pine: ["#2c5640", "#33604a"], broad: ["#5e8a45", "#6f9a4f"], area: [-200, -200, 400, 400] },
    update(t) {
      flags.forEach((f) => f.update(t));
      jet.scale.y = 1 + Math.sin(t * 4) * 0.08;
      (jet.material as THREE.MeshBasicMaterial).opacity = 0.5 + Math.sin(t * 7) * 0.1;
    },
  };
}
