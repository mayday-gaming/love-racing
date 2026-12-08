// Chibi driver: big head, small body, built from primitives with toon shading.
// Faces +x like the kart. The origin is the seat.

import * as THREE from "three";
import type { Look } from "../../shared/look";

let gradient: THREE.Texture | null = null;
export function toonGradient(): THREE.Texture {
  if (gradient) return gradient;
  const data = new Uint8Array([90, 175, 255]);
  const t = new THREE.DataTexture(data, 3, 1, THREE.RedFormat);
  t.minFilter = THREE.NearestFilter;
  t.magFilter = THREE.NearestFilter;
  t.needsUpdate = true;
  gradient = t;
  return t;
}

export function toon(color: string): THREE.MeshToonMaterial {
  return new THREE.MeshToonMaterial({ color, gradientMap: toonGradient() });
}

export type Expression = "normal" | "happy" | "angry" | "surprised";

export interface Driver {
  root: THREE.Group;
  setExpression(e: Expression): void;
  /** parts the animation code moves */
  head: THREE.Group;
  torso: THREE.Group;
  armL: THREE.Group;
  armR: THREE.Group;
  wings: THREE.Group | null;
}

const HEAD_R = 0.56;

function sphere(r: number, mat: THREE.Material, w = 20, h = 14): THREE.Mesh {
  return new THREE.Mesh(new THREE.SphereGeometry(r, w, h), mat);
}

/** A point on the head surface given yaw (around y, 0 = front) and pitch (up). */
function onHead(yaw: number, pitch: number, r = HEAD_R): THREE.Vector3 {
  return new THREE.Vector3(Math.cos(pitch) * Math.cos(yaw) * r, Math.sin(pitch) * r, Math.cos(pitch) * Math.sin(yaw) * r);
}

function buildHair(look: Look, hairMat: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const R = HEAD_R + 0.035;

  // Cap covering the top and back of the head, leaving the face free.
  const cap = (extraBack = 0, thetaLength = 1.25) => {
    const geo = new THREE.SphereGeometry(R, 24, 16, 0, Math.PI * 2, 0, thetaLength);
    const m = new THREE.Mesh(geo, hairMat);
    m.rotation.z = 0.42 + extraBack; // tilt the opening towards the face (+x)
    return m;
  };

  switch (look.hair) {
    case "buzz": {
      const m = cap(0.05, 1.15);
      m.scale.setScalar(0.985);
      g.add(m);
      break;
    }
    case "short": {
      g.add(cap());
      for (const z of [-0.22, 0, 0.22]) {
        const f = sphere(0.15, hairMat, 10, 8);
        f.position.copy(onHead(z * 0.9, 0.62, R - 0.04));
        f.scale.set(0.8, 0.7, 1.2);
        g.add(f);
      }
      break;
    }
    case "quiff": {
      g.add(cap());
      const q = sphere(0.24, hairMat, 14, 10);
      q.position.copy(onHead(0, 0.85, R + 0.02));
      q.scale.set(1.5, 0.75, 1.05);
      q.rotation.z = -0.45;
      g.add(q);
      break;
    }
    case "long": {
      g.add(cap(0, 1.35));
      const back = new THREE.Mesh(new THREE.CapsuleGeometry(0.5, 0.45, 6, 16), hairMat);
      back.position.set(-0.22, -0.32, 0);
      back.scale.set(0.62, 1, 1.12);
      g.add(back);
      for (const side of [-1, 1]) {
        const lock = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.55, 4, 10), hairMat);
        lock.position.set(0.1, -0.32, side * 0.5);
        g.add(lock);
      }
      const fringe = sphere(0.22, hairMat, 14, 10);
      fringe.position.copy(onHead(0.25, 0.6, R - 0.05));
      fringe.scale.set(0.7, 0.6, 1.6);
      g.add(fringe);
      break;
    }
    case "ponytail": {
      g.add(cap(0, 1.3));
      const tie = sphere(0.14, hairMat, 12, 10);
      tie.position.set(-R - 0.02, 0.18, 0);
      g.add(tie);
      const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.5, 4, 10), hairMat);
      tail.position.set(-R - 0.12, -0.2, 0);
      tail.rotation.z = -0.25;
      g.add(tail);
      break;
    }
    case "bun": {
      g.add(cap(0, 1.3));
      const bun = sphere(0.24, hairMat, 16, 12);
      bun.position.copy(onHead(Math.PI, 0.95, R + 0.12));
      g.add(bun);
      break;
    }
    case "curly": {
      g.add(cap(0, 1.2));
      for (let i = 0; i < 26; i++) {
        const yaw = (i / 26) * Math.PI * 2 * 3.1;
        const pitch = 0.25 + (i % 5) * 0.27;
        const p = onHead(yaw, pitch, R + 0.02);
        // keep the face clear: skip curls in front of and around the face
        if (p.x > 0.05 && pitch < 1.05) continue;
        const c = sphere(0.13, hairMat, 10, 8);
        c.position.copy(p);
        g.add(c);
      }
      break;
    }
  }
  return g;
}

interface Face {
  group: THREE.Group;
  set(e: Expression): void;
}

function buildFace(look: Look, skinMat: THREE.Material, hairMat: THREE.Material): Face {
  const g = new THREE.Group();
  const eyes: THREE.Object3D[] = [];
  const happyEyes: THREE.Object3D[] = [];
  const brows: THREE.Mesh[] = [];
  const black = new THREE.MeshBasicMaterial({ color: "#1d1a2e" });
  const white = new THREE.MeshBasicMaterial({ color: "#ffffff" });
  const blush = new THREE.MeshBasicMaterial({ color: "#ff8fa8", transparent: true, opacity: 0.6 });

  for (const side of [-1, 1]) {
    const eye = sphere(0.085, black, 12, 10);
    eye.position.copy(onHead(side * 0.33, 0.02, HEAD_R - 0.025));
    eye.scale.set(0.7, 1.25, 0.95);
    g.add(eye);
    const shine = sphere(0.025, white, 6, 6);
    shine.position.copy(onHead(side * 0.33 - 0.04, 0.08, HEAD_R + 0.015));
    g.add(shine);
    eyes.push(eye, shine);

    // happy eyes: little upside-down U arcs
    const arcGeo = new THREE.TorusGeometry(0.06, 0.018, 6, 12, Math.PI);
    arcGeo.rotateY(Math.PI / 2);
    const arc = new THREE.Mesh(arcGeo, black);
    arc.position.copy(onHead(side * 0.33, -0.02, HEAD_R + 0.005));
    arc.rotation.y = side * 0.33 * -1;
    arc.visible = false;
    g.add(arc);
    happyEyes.push(arc);

    // eyebrows, hidden unless angry or surprised
    const brow = new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.1, 3, 6), black);
    brow.position.copy(onHead(side * 0.33, 0.26, HEAD_R + 0.01));
    brow.rotation.order = "YXZ";
    brow.rotation.y = side * -0.33;
    brow.rotation.x = Math.PI / 2;
    brow.userData.side = side;
    brow.visible = false;
    g.add(brow);
    brows.push(brow);

    const cheek = new THREE.Mesh(new THREE.CircleGeometry(0.07, 14), blush);
    cheek.position.copy(onHead(side * 0.56, -0.2, HEAD_R + 0.005));
    cheek.lookAt(cheek.position.clone().multiplyScalar(2));
    g.add(cheek);

    const ear = sphere(0.1, skinMat, 10, 8);
    ear.position.set(-0.02, -0.02, side * HEAD_R * 0.98);
    ear.scale.set(0.7, 1, 0.5);
    g.add(ear);
  }

  const smileGeo = new THREE.TorusGeometry(0.075, 0.018, 6, 12, Math.PI);
  smileGeo.rotateZ(Math.PI); // lower half: a "U"
  smileGeo.rotateY(Math.PI / 2); // face +x
  const smile = new THREE.Mesh(smileGeo, black);
  const mouthPos = onHead(0, -0.24, HEAD_R + (look.beard === "full" ? 0.13 : -0.01));
  smile.position.copy(mouthPos);
  g.add(smile);
  // frown: the smile upside down
  const frown = smile.clone();
  frown.rotation.x = Math.PI;
  frown.position.y -= 0.04;
  frown.visible = false;
  g.add(frown);
  // big open laugh
  const laugh = new THREE.Mesh(new THREE.SphereGeometry(0.1, 14, 8, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), new THREE.MeshBasicMaterial({ color: "#7a2440" }));
  laugh.position.copy(mouthPos).add(new THREE.Vector3(-0.03, 0.03, 0));
  laugh.rotation.z = Math.PI / 2 - 0.25;
  laugh.scale.set(1, 0.7, 1);
  laugh.visible = false;
  g.add(laugh);
  // "O" mouth
  const ohGeo = new THREE.TorusGeometry(0.05, 0.02, 6, 14);
  ohGeo.rotateY(Math.PI / 2);
  const oh = new THREE.Mesh(ohGeo, black);
  oh.position.copy(mouthPos);
  oh.scale.set(1, 1.25, 1);
  oh.visible = false;
  g.add(oh);

  // glasses
  if (look.glasses !== "none") {
    const frame = new THREE.MeshBasicMaterial({ color: "#1d1a2e" });
    const lensR = look.glasses === "sun" ? 0.13 : 0.12;
    for (const side of [-1, 1]) {
      const pos = onHead(side * 0.33, 0.02, HEAD_R + 0.04);
      if (look.glasses === "sun") {
        const lens = new THREE.Mesh(new THREE.CircleGeometry(lensR, 16), new THREE.MeshBasicMaterial({ color: "#2a2638" }));
        lens.position.copy(pos);
        lens.lookAt(pos.clone().multiplyScalar(2));
        g.add(lens);
      }
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(lensR, 0.018, 6, look.glasses === "square" ? 4 : 18),
        frame,
      );
      ring.position.copy(pos);
      ring.lookAt(pos.clone().multiplyScalar(2));
      if (look.glasses === "square") ring.rotateZ(Math.PI / 4);
      g.add(ring);
      // temple arm runs from the lens back along the side of the head
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.02, 0.02), frame);
      arm.position.set(0.06, 0.03, side * (HEAD_R - 0.02));
      g.add(arm);
    }
    const bridge = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, 0.12), frame);
    bridge.position.copy(onHead(0, 0.04, HEAD_R + 0.05));
    g.add(bridge);
  }

  // beard: a shell over the lower face
  if (look.beard !== "none") {
    const mat =
      look.beard === "stubble"
        ? new THREE.MeshBasicMaterial({ color: look.hairColor, transparent: true, opacity: 0.35 })
        : hairMat;
    if (look.beard === "stubble") {
      // phi = π is the +x side (the face) in three's sphere parametrisation
      const geo = new THREE.SphereGeometry(HEAD_R + 0.006, 24, 12, Math.PI - 1.2, 2.4, Math.PI * 0.6, Math.PI * 0.3);
      g.add(new THREE.Mesh(geo, mat));
    } else {
      // full beard: a soft rounded mass hugging the jaw, mouth stays visible
      const jaw = sphere(HEAD_R * 0.78, hairMat, 24, 16);
      jaw.position.set(0.12, -0.26, 0);
      jaw.scale.set(0.82, 0.62, 1.12);
      g.add(jaw);
      for (const side of [-1, 1]) {
        const burn = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.22, 4, 8), hairMat);
        burn.position.set(0.02, -0.05, side * (HEAD_R - 0.04));
        g.add(burn);
      }
      const moustache = new THREE.Mesh(new THREE.CapsuleGeometry(0.045, 0.16, 4, 8), hairMat);
      moustache.rotation.x = Math.PI / 2;
      moustache.position.copy(onHead(0, -0.13, HEAD_R + 0.01));
      g.add(moustache);
    }
  }
  const set = (e: Expression) => {
    eyes.forEach((o) => (o.visible = e !== "happy"));
    happyEyes.forEach((o) => (o.visible = e === "happy"));
    brows.forEach((b) => {
      b.visible = e === "angry" || e === "surprised";
      const side = b.userData.side as number;
      // angry: inner ends down; surprised: raised and flat
      b.rotation.z = e === "angry" ? side * 0.5 : 0;
      b.position.y = onHead(0, e === "surprised" ? 0.33 : 0.24, HEAD_R).y;
    });
    smile.visible = e === "normal";
    laugh.visible = e === "happy";
    frown.visible = e === "angry";
    oh.visible = e === "surprised";
  };
  return { group: g, set };
}

function buildWings(): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshToonMaterial({ color: "#ffffff", gradientMap: toonGradient(), side: THREE.DoubleSide });
  for (const side of [-1, 1]) {
    const w = new THREE.Group();
    for (const [len, y] of [
      [0.55, 0.1],
      [0.45, -0.05],
      [0.34, -0.18],
    ]) {
      const f = sphere(0.12, mat, 10, 8);
      f.scale.set(0.35, 0.5, len / 0.12);
      f.position.set(0, y, side * (len * 0.55));
      w.add(f);
    }
    w.position.set(-0.3, 0.25, side * 0.12);
    w.rotation.y = side * -0.5;
    w.userData.side = side;
    g.add(w);
  }
  return g;
}

export function buildDriver(look: Look): Driver {
  const root = new THREE.Group();
  const skin = toon(look.skin);
  const hair = toon(look.hairColor);
  const suit = toon(look.suit);
  const glove = toon("#f6efe6");

  // torso (pivot at the seat so it can lean)
  const torso = new THREE.Group();
  root.add(torso);
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.3, 0.28, 6, 14), suit);
  body.position.y = 0.42;
  body.scale.set(0.95, 1, 1.1);
  torso.add(body);
  const collar = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.05, 6, 14), toon("#ffffff"));
  collar.rotation.x = Math.PI / 2;
  collar.position.y = 0.72;
  torso.add(collar);

  // arms reach forward to the wheel
  const arm = (side: number) => {
    const a = new THREE.Group();
    a.position.set(0.02, 0.62, side * 0.3);
    const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.3, 4, 8), suit);
    upper.rotation.z = -1.15;
    upper.position.set(0.17, -0.07, 0);
    a.add(upper);
    const hand = sphere(0.1, glove, 10, 8);
    hand.position.set(0.38, -0.16, -side * 0.06);
    a.add(hand);
    torso.add(a);
    return a;
  };
  const armL = arm(-1);
  const armR = arm(1);

  // head
  const head = new THREE.Group();
  head.position.y = 1.2;
  torso.add(head);
  const skull = sphere(HEAD_R, skin, 28, 20);
  skull.scale.set(0.96, 0.94, 1);
  head.add(skull);
  const face = buildFace(look, skin, hair);
  head.add(face.group);
  head.add(buildHair(look, hair));

  let wings: THREE.Group | null = null;
  if (look.wings) {
    wings = buildWings();
    wings.position.y = 0.45;
    torso.add(wings);
  }

  return { root, head, torso, armL, armR, wings, setExpression: face.set };
}
