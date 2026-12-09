// Creatures that cross (or graze next to) the road. All face +x.

import * as THREE from "three";
import { toon } from "./driver";

export interface Creature {
  root: THREE.Group;
  /** t = seconds, moving = walking right now */
  update(t: number, moving: boolean): void;
}

const eyeMat = () => new THREE.MeshBasicMaterial({ color: "#1d1a2e" });

export function swan(): Creature {
  const g = new THREE.Group();
  const white = toon("#ffffff");
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.7, 16, 12), white);
  body.scale.set(1.35, 0.8, 0.95);
  body.position.y = 0.6;
  g.add(body);
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.35, 0.7, 8), white);
  tail.rotation.z = Math.PI / 2 + 0.6;
  tail.position.set(-0.95, 0.85, 0);
  g.add(tail);
  const neck = new THREE.Mesh(new THREE.CapsuleGeometry(0.14, 0.9, 4, 8), white);
  neck.position.set(0.6, 1.25, 0);
  neck.rotation.z = -0.25;
  g.add(neck);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 12, 10), white);
  head.position.set(0.75, 1.75, 0);
  g.add(head);
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.09, 0.32, 8), toon("#ff8a3c"));
  beak.rotation.z = -Math.PI / 2;
  beak.position.set(1.02, 1.72, 0);
  g.add(beak);
  const wings: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 6, 6), eyeMat());
    eye.position.set(0.86, 1.8, side * 0.15);
    g.add(eye);
    const wing = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 8), white);
    wing.scale.set(1.2, 0.45, 0.5);
    wing.position.set(-0.15, 0.85, side * 0.55);
    wing.userData.side = side;
    g.add(wing);
    wings.push(wing);
  }
  const phase = Math.random() * 10;
  return {
    root: g,
    update(t, moving) {
      g.position.y = moving ? Math.abs(Math.sin(t * 8 + phase)) * 0.08 : 0;
      g.rotation.z = moving ? Math.sin(t * 8 + phase) * 0.08 : 0;
      wings.forEach((w) => (w.rotation.x = Math.sin(t * 3 + phase) * 0.2 * (w.userData.side as number)));
    },
  };
}

/** A fluffy Skye sheep: cloud of wool, black face and legs. */
export function sheep(): Creature {
  const g = new THREE.Group();
  const wool = toon("#f4f1ea");
  const black = toon("#2a2638");
  const body = new THREE.Group();
  g.add(body);
  for (const [x, y, z, r] of [
    [0, 0.85, 0, 0.55],
    [0.35, 0.9, 0.18, 0.38],
    [0.35, 0.9, -0.18, 0.38],
    [-0.38, 0.88, 0.18, 0.4],
    [-0.38, 0.88, -0.18, 0.4],
    [0, 1.15, 0, 0.4],
  ]) {
    const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), wool);
    puff.position.set(x, y, z);
    body.add(puff);
  }
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), black);
  head.scale.set(1.3, 1, 0.9);
  head.position.set(0.72, 1.0, 0);
  body.add(head);
  for (const side of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.SphereGeometry(0.1, 6, 6), black);
    ear.scale.set(0.5, 0.4, 1.4);
    ear.position.set(0.62, 1.12, side * 0.22);
    body.add(ear);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 6), new THREE.MeshBasicMaterial({ color: "#ffffff" }));
    eye.position.set(0.88, 1.06, side * 0.11);
    body.add(eye);
  }
  const legs: THREE.Mesh[] = [];
  for (const [x, z] of [
    [0.3, 0.2],
    [0.3, -0.2],
    [-0.3, 0.2],
    [-0.3, -0.2],
  ]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.55, 6), black);
    leg.position.set(x, 0.28, z);
    g.add(leg);
    legs.push(leg);
  }
  const phase = Math.random() * 10;
  return {
    root: g,
    update(t, moving) {
      const k = moving ? t * 12 + phase : 0;
      legs.forEach((l, i) => (l.rotation.z = moving ? Math.sin(k + (i % 2) * Math.PI) * 0.5 : 0));
      body.position.y = moving ? Math.abs(Math.sin(k)) * 0.06 : Math.sin(t * 2 + phase) * 0.01;
      // grazing nod when standing
      head.position.y = moving ? 1.0 : 0.9 + Math.sin(t * 1.5 + phase) * 0.08;
    },
  };
}

/** A Highland cow: shaggy ginger coat, fringe over the eyes, long horns. */
export function highlandCow(): Creature {
  const g = new THREE.Group();
  const coat = new THREE.MeshLambertMaterial({ color: "#c46a2c", flatShading: true });
  const dark = toon("#6e3a1a");
  const horn = toon("#f1e6c8");
  const body = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), coat);
  body.scale.set(1.5, 0.95, 0.85);
  body.position.y = 1.35;
  g.add(body);
  const head = new THREE.Group();
  head.position.set(1.55, 1.45, 0);
  g.add(head);
  const skull = new THREE.Mesh(new THREE.IcosahedronGeometry(0.5, 1), coat);
  skull.scale.set(1.2, 0.95, 0.9);
  head.add(skull);
  const fringe = new THREE.Mesh(new THREE.IcosahedronGeometry(0.42, 1), new THREE.MeshLambertMaterial({ color: "#d9843d", flatShading: true }));
  fringe.scale.set(0.7, 0.8, 1.15);
  fringe.position.set(0.25, 0.22, 0);
  head.add(fringe);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), dark);
  nose.scale.set(0.8, 0.7, 1);
  nose.position.set(0.52, -0.15, 0);
  head.add(nose);
  for (const side of [-1, 1]) {
    const h = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.11, 0.9, 6), horn);
    h.position.set(0.05, 0.32, side * 0.6);
    h.rotation.x = side * 1.2;
    h.rotation.z = -0.3;
    head.add(h);
    const tip = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.3, 6), horn);
    tip.position.set(0.0, 0.62, side * 0.95);
    tip.rotation.x = side * 0.3;
    head.add(tip);
  }
  const legs: THREE.Mesh[] = [];
  for (const [x, z] of [
    [0.85, 0.42],
    [0.85, -0.42],
    [-0.85, 0.42],
    [-0.85, -0.42],
  ]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.13, 0.9, 6), coat);
    leg.position.set(x, 0.45, z);
    g.add(leg);
    legs.push(leg);
  }
  const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.06, 0.6, 3, 6), coat);
  tail.position.set(-1.5, 1.2, 0);
  tail.rotation.z = 0.4;
  g.add(tail);
  const phase = Math.random() * 10;
  return {
    root: g,
    update(t, moving) {
      const k = moving ? t * 6 + phase : 0;
      legs.forEach((l, i) => (l.rotation.z = moving ? Math.sin(k + (i % 2) * Math.PI) * 0.35 : 0));
      body.position.y = 1.35 + (moving ? Math.abs(Math.sin(k)) * 0.05 : 0);
      head.rotation.z = moving ? Math.sin(k) * 0.08 : -0.35 + Math.sin(t * 1.2 + phase) * 0.12; // grazing
      tail.rotation.x = Math.sin(t * 3 + phase) * 0.4;
    },
  };
}

/** Nessie: a long green neck, a small head, humps and a tail. */
export function nessie(): Creature {
  const g = new THREE.Group();
  const skin = new THREE.MeshLambertMaterial({ color: "#3f7d5a", flatShading: true });
  const belly = toon("#a8d08d");
  const humps: THREE.Mesh[] = [];
  for (let i = 0; i < 3; i++) {
    const hmp = new THREE.Mesh(new THREE.SphereGeometry(1.0 - i * 0.15, 14, 10, 0, Math.PI * 2, 0, Math.PI / 2), skin);
    hmp.scale.set(1.5, 1.2, 1);
    hmp.position.set(-0.6 - i * 2.2, 0, 0);
    g.add(hmp);
    humps.push(hmp);
  }
  const neck = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 2.6, 6, 10), skin);
  neck.position.set(1.0, 1.7, 0);
  neck.rotation.z = -0.35;
  g.add(neck);
  const head = new THREE.Group();
  head.position.set(1.75, 3.35, 0);
  g.add(head);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.55, 14, 10), skin);
  skull.scale.set(1.5, 0.9, 1);
  head.add(skull);
  const chin = new THREE.Mesh(new THREE.SphereGeometry(0.4, 10, 8), belly);
  chin.scale.set(1.4, 0.6, 0.9);
  chin.position.set(0.3, -0.28, 0);
  head.add(chin);
  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), new THREE.MeshBasicMaterial({ color: "#ffffff" }));
    eye.position.set(0.35, 0.25, side * 0.32);
    head.add(eye);
    const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), eyeMat());
    pupil.position.set(0.47, 0.25, side * 0.34);
    head.add(pupil);
    const fin = new THREE.Mesh(new THREE.SphereGeometry(0.6, 10, 6), skin);
    fin.scale.set(1.2, 0.15, 0.6);
    fin.position.set(0.2, 0.3, side * 1.2);
    fin.rotation.x = side * 0.4;
    g.add(fin);
  }
  const tail = new THREE.Mesh(new THREE.ConeGeometry(0.5, 2.6, 8), skin);
  tail.rotation.z = Math.PI / 2;
  tail.position.set(-6.6, 0.3, 0);
  g.add(tail);
  const phase = Math.random() * 10;
  return {
    root: g,
    update(t, moving) {
      const k = t * (moving ? 5 : 1.5) + phase;
      humps.forEach((h, i) => (h.position.y = Math.max(-0.3, Math.sin(k - i * 1.2) * 0.35)));
      head.rotation.z = Math.sin(k * 0.7) * 0.15;
      head.rotation.y = Math.sin(k * 0.4) * 0.4;
      tail.rotation.y = Math.sin(k) * 0.4;
    },
  };
}

/** A little egret of the Lesina lagoon: white, long black legs, S-shaped neck. */
export function egret(): Creature {
  const g = new THREE.Group();
  const white = toon("#ffffff");
  const black = toon("#2a2630");
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.42, 14, 10), white);
  body.scale.set(1.5, 0.75, 0.75);
  body.position.y = 1.35;
  g.add(body);
  const neck = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.7, 4, 8), white);
  neck.position.set(0.5, 1.75, 0);
  neck.rotation.z = -0.5;
  g.add(neck);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), white);
  head.position.set(0.72, 2.12, 0);
  g.add(head);
  const beak = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.45, 6), black);
  beak.rotation.z = -Math.PI / 2;
  beak.position.set(1.0, 2.1, 0);
  g.add(beak);
  const plume = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.35, 5), white);
  plume.rotation.z = Math.PI / 2 + 0.4;
  plume.position.set(0.52, 2.2, 0);
  g.add(plume);
  const legs: THREE.Mesh[] = [];
  for (const side of [-1, 1]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.1, 5), black);
    leg.position.set(0, 0.55, side * 0.12);
    g.add(leg);
    legs.push(leg);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.03, 6, 6), eyeMat());
    eye.position.set(0.8, 2.16, side * 0.1);
    g.add(eye);
  }
  const phase = Math.random() * 10;
  return {
    root: g,
    update(t, moving) {
      const k = t * 7 + phase;
      legs.forEach((l, i) => (l.rotation.z = moving ? Math.sin(k + i * Math.PI) * 0.45 : 0));
      head.position.x = 0.72 + (moving ? Math.sin(k * 2) * 0.06 : 0); // the bobbing walk
      body.rotation.z = moving ? Math.sin(k) * 0.05 : 0;
    },
  };
}

/** A Lapland reindeer: brown coat, pale neck, branching antlers (and a red nose). */
export function reindeer(): Creature {
  const g = new THREE.Group();
  const coat = new THREE.MeshLambertMaterial({ color: "#7a5236", flatShading: true });
  const pale = toon("#e9dcc6");
  const antler = toon("#d8c7a4");
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.5, 1.2, 4, 10), coat);
  body.rotation.z = Math.PI / 2;
  body.position.y = 1.35;
  g.add(body);
  const neck = new THREE.Mesh(new THREE.CapsuleGeometry(0.26, 0.55, 4, 8), pale);
  neck.position.set(0.95, 1.8, 0);
  neck.rotation.z = -0.7;
  g.add(neck);
  const head = new THREE.Group();
  head.position.set(1.25, 2.15, 0);
  g.add(head);
  const skull = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.35, 4, 8), coat);
  skull.rotation.z = Math.PI / 2 - 0.3;
  head.add(skull);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), toon("#e8333f"));
  nose.position.set(0.32, -0.1, 0);
  head.add(nose);
  for (const side of [-1, 1]) {
    const main = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 0.8, 5), antler);
    main.position.set(-0.05, 0.4, side * 0.18);
    main.rotation.set(side * 0.35, 0, 0.3);
    head.add(main);
    for (const [y, r] of [
      [0.35, 0.9],
      [0.6, -0.8],
    ]) {
      const tine = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.35, 5), antler);
      tine.position.set(-0.05 + r * 0.12, y, side * (0.22 + y * 0.3));
      tine.rotation.set(side * 0.3, 0, r);
      head.add(tine);
    }
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.035, 6, 6), eyeMat());
    eye.position.set(0.12, 0.08, side * 0.15);
    head.add(eye);
  }
  const legs: THREE.Mesh[] = [];
  for (const [x, z] of [
    [0.6, 0.25],
    [0.6, -0.25],
    [-0.6, 0.25],
    [-0.6, -0.25],
  ]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.07, 1.0, 6), coat);
    leg.position.set(x, 0.5, z);
    g.add(leg);
    legs.push(leg);
  }
  const tail = new THREE.Mesh(new THREE.SphereGeometry(0.14, 8, 6), pale);
  tail.position.set(-1.05, 1.45, 0);
  g.add(tail);
  const phase = Math.random() * 10;
  return {
    root: g,
    update(t, moving) {
      const k = t * 7 + phase;
      legs.forEach((l, i) => (l.rotation.z = moving ? Math.sin(k + (i % 2) * Math.PI) * 0.45 : 0));
      body.position.y = 1.35 + (moving ? Math.abs(Math.sin(k)) * 0.06 : 0);
      head.rotation.z = moving ? Math.sin(k) * 0.06 : -0.25 + Math.sin(t * 1.1 + phase) * 0.1;
    },
  };
}
