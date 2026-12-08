// A small low-poly kart built from primitives, facing +x.

import * as THREE from "three";
import type { KartState } from "../sim/kart";

export interface KartMesh {
  root: THREE.Group;
  /** floating name above the kart (hidden in its own driver's view) */
  tag: THREE.Sprite;
  update(k: KartState): void;
}

function nameTag(name: string, color: string): THREE.Sprite {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 128;
  const ctx = c.getContext("2d")!;
  ctx.font = "64px Bungee, Impact, sans-serif";
  const w = Math.min(500, ctx.measureText(name).width + 70);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect((512 - w) / 2, 14, w, 100, 50);
  ctx.fill();
  ctx.fillStyle = "#1d1a2e";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(name, 256, 68);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  sprite.scale.set(4, 1, 1);
  sprite.position.y = 3.3;
  sprite.renderOrder = 10;
  return sprite;
}

export function buildKart(color: string, name: string): KartMesh {
  const root = new THREE.Group();
  const body = new THREE.Group(); // leans with steering
  root.add(body);
  const mat = (c: string) => new THREE.MeshLambertMaterial({ color: c });
  const paint = mat(color);
  const dark = mat("#2a2638");
  const cream = mat("#f6efe6");

  // blob shadow
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(1.5, 20),
    new THREE.MeshBasicMaterial({ color: "#000", transparent: true, opacity: 0.28, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.scale.set(1.35, 0.85, 1);
  shadow.position.y = 0.07;
  root.add(shadow);

  // chassis
  const floor = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.25, 1.4), dark);
  floor.position.y = 0.35;
  body.add(floor);
  const tub = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.45, 1.2), paint);
  tub.position.set(-0.15, 0.68, 0);
  body.add(tub);
  const nose = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.55, 1.1, 4, 1), paint);
  nose.rotation.z = -Math.PI / 2;
  nose.rotation.x = Math.PI / 4;
  nose.position.set(1.05, 0.55, 0);
  body.add(nose);
  const bumper = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.25, 1.7), cream);
  bumper.position.set(1.55, 0.4, 0);
  body.add(bumper);
  const wing = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.08, 1.7), paint);
  wing.position.set(-1.25, 1.25, 0);
  body.add(wing);
  for (const side of [-0.6, 0.6]) {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.5, 0.08), dark);
    strut.position.set(-1.2, 1.0, side);
    body.add(strut);
  }

  // driver
  const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.38, 0.7, 10), cream);
  torso.position.set(-0.35, 1.2, 0);
  body.add(torso);
  const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.36, 14, 10), paint);
  helmet.position.set(-0.3, 1.75, 0);
  body.add(helmet);
  const visor = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 8, -0.9, 1.8, 1.0, 0.8), dark);
  visor.position.set(-0.26, 1.75, 0);
  body.add(visor);
  const wheelRing = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.04, 6, 14), dark);
  wheelRing.position.set(0.15, 1.15, 0);
  wheelRing.rotation.y = Math.PI / 2;
  wheelRing.rotation.x = 0.5;
  body.add(wheelRing);

  // wheels
  const wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.42, 14);
  wheelGeo.rotateX(Math.PI / 2);
  const hubGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.44, 8);
  hubGeo.rotateX(Math.PI / 2);
  const wheels: THREE.Group[] = [];
  const front: THREE.Group[] = [];
  for (const [x, z] of [
    [0.95, 0.85],
    [0.95, -0.85],
    [-0.95, 0.9],
    [-0.95, -0.9],
  ]) {
    const pivot = new THREE.Group();
    pivot.position.set(x, 0.42, z);
    const w = new THREE.Group();
    w.add(new THREE.Mesh(wheelGeo, dark), new THREE.Mesh(hubGeo, cream));
    pivot.add(w);
    root.add(pivot);
    wheels.push(w);
    if (x > 0) front.push(pivot);
  }

  const tag = nameTag(name, color);
  root.add(tag);

  return {
    root,
    tag,
    update(k: KartState) {
      root.position.set(k.x, 0, k.z);
      root.rotation.y = -k.h;
      body.rotation.x = -k.steerVis * 0.06 * Math.min(1, Math.abs(k.speed) / 10) - k.drift * 0.05;
      body.rotation.y = -k.drift * 0.12;
      for (const w of wheels) w.rotation.z = -k.wheelSpin;
      for (const f of front) f.rotation.y = -k.steerVis * 0.45;
      body.position.y = k.offRoad ? Math.sin(k.wheelSpin * 3) * 0.03 : 0;
    },
  };
}
