// Kart + chibi driver, facing +x, with simple procedural animation.

import * as THREE from "three";
import type { KartState } from "../sim/kart";
import type { Look } from "../../shared/look";
import { buildDriver, toon, type Driver, type Expression } from "./driver";
import { kartModel } from "./models";
import { KARTS } from "../../shared/look";

export type Mood = "grid" | "race" | "finish";
export type Action = "wave" | "cheer" | "fist" | "lookBack" | "kiss";

export interface KartMesh {
  /** show a speech bubble with a face and an optional gesture */
  say(text: string, expression: Expression, action?: Action, seconds?: number): void;
  act(action: Action): void;
  /** true while a bubble is showing */
  talking(): boolean;
  root: THREE.Group;
  /** floating name above the kart (hidden in its own driver's view) */
  tag: THREE.Sprite;
  driver: Driver;
  update(k: KartState, t: number, mood: Mood): void;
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
  sprite.position.y = 3.6;
  sprite.renderOrder = 10;
  return sprite;
}

interface Chassis {
  spin(angle: number): void;
  steer(amount: number): void;
  /** our own steering wheel (procedural kart only) */
  wheelRing: THREE.Object3D | null;
  /** where the driver sits */
  seat: THREE.Vector3;
}

const KENNEY_SCALE = 2.05;

/** Kenney kart model: faces +z in Kenney units; we turn it to +x and scale it up. */
function kenneyChassis(model: THREE.Object3D, body: THREE.Group): Chassis {
  const holder = new THREE.Group();
  holder.rotation.y = Math.PI / 2;
  holder.scale.setScalar(KENNEY_SCALE);
  holder.add(model);
  body.add(holder);
  const wheels = ["front-left", "front-right", "back-left", "back-right"].map(
    (n) => model.getObjectByName(`wheel-${n}`) ?? new THREE.Object3D(),
  );
  for (const w of wheels) w.rotation.order = "YXZ"; // steer about y, then roll about the axle
  return {
    spin(a) {
      for (const w of wheels) w.rotation.x = a;
    },
    steer(s) {
      wheels[0].rotation.y = -s * 0.45;
      wheels[1].rotation.y = -s * 0.45;
    },
    wheelRing: null,
    // Kenney's seat sits at (0, 0.277, -0.068) in model units
    seat: new THREE.Vector3(-0.068 * KENNEY_SCALE, 0.277 * KENNEY_SCALE - 0.02, 0),
  };
}

/** Fallback kart built from primitives (used until the models have loaded). */
function proceduralChassis(look: Look, body: THREE.Group, root: THREE.Group): Chassis {
  const paint = toon(KARTS.find((k) => k.id === look.kart)?.color ?? "#ff4f7b");
  const dark = toon("#2a2638");
  const cream = toon("#f6efe6");

  const floor = new THREE.Mesh(new THREE.BoxGeometry(2.5, 0.18, 1.3), dark);
  floor.position.y = 0.32;
  body.add(floor);
  const tub = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 1.2, 6, 16), paint);
  tub.rotation.z = Math.PI / 2;
  tub.scale.set(0.75, 1, 1.25);
  tub.position.set(0.1, 0.58, 0);
  body.add(tub);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 12), paint);
  nose.scale.set(1.2, 0.6, 1.3);
  nose.position.set(1.1, 0.48, 0);
  body.add(nose);
  const bumper = new THREE.Mesh(new THREE.CapsuleGeometry(0.12, 1.4, 4, 10), cream);
  bumper.rotation.x = Math.PI / 2;
  bumper.position.set(1.5, 0.38, 0);
  body.add(bumper);
  for (const side of [-1, 1]) {
    const pod = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.7, 4, 10), paint);
    pod.rotation.z = Math.PI / 2;
    pod.position.set(-0.15, 0.45, side * 0.72);
    body.add(pod);
  }
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.55, 0.7), dark);
  seat.position.set(-0.78, 0.9, 0);
  body.add(seat);
  const wing = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.07, 1.6), paint);
  wing.position.set(-1.22, 1.15, 0);
  body.add(wing);
  for (const side of [-0.55, 0.55]) {
    const strut = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.45, 0.07), dark);
    strut.position.set(-1.18, 0.92, side);
    body.add(strut);
  }
  const wheelRing = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.04, 6, 14), dark);
  wheelRing.position.set(0.2, 1.0, 0);
  wheelRing.rotation.y = Math.PI / 2;
  body.add(wheelRing);

  const wheelGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.42, 16);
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
  return {
    spin(a) {
      for (const w of wheels) w.rotation.z = -a;
    },
    steer(s) {
      for (const f of front) f.rotation.y = -s * 0.45;
    },
    wheelRing,
    seat: new THREE.Vector3(-0.42, 0.5, 0),
  };
}

function bubbleSprite(): { sprite: THREE.Sprite; draw(text: string): void } {
  const c = document.createElement("canvas");
  c.width = 640;
  c.height = 200;
  const ctx = c.getContext("2d")!;
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthTest: false, transparent: true }));
  sprite.renderOrder = 11;
  sprite.visible = false;
  sprite.position.y = 3.7;
  return {
    sprite,
    draw(text) {
      ctx.clearRect(0, 0, c.width, c.height);
      ctx.font = "600 64px 'Rubik Variable', Rubik, system-ui, sans-serif";
      const w = Math.min(620, ctx.measureText(text).width + 80);
      const x = (c.width - w) / 2;
      ctx.fillStyle = "#fffaf3";
      ctx.strokeStyle = "#1d1a2e";
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.roundRect(x, 10, w, 130, 60);
      ctx.moveTo(c.width / 2 - 26, 136);
      ctx.lineTo(c.width / 2, 186);
      ctx.lineTo(c.width / 2 + 22, 136);
      ctx.fill();
      ctx.stroke();
      // hide the stroke where the tail joins the bubble
      ctx.fillRect(c.width / 2 - 22, 128, 42, 14);
      ctx.fillStyle = "#1d1a2e";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(text, c.width / 2, 77, 590);
      tex.needsUpdate = true;
      sprite.scale.set(4.6 * (c.width / 640), 4.6 * (c.height / 640), 1);
    },
  };
}

export function buildKart(look: Look, name: string, tagColor: string): KartMesh {
  const root = new THREE.Group();
  const body = new THREE.Group(); // leans and bounces
  root.add(body);

  // blob shadow
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(1.5, 20),
    new THREE.MeshBasicMaterial({ color: "#000", transparent: true, opacity: 0.25, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.scale.set(1.35, 0.85, 1);
  shadow.position.y = 0.07;
  root.add(shadow);

  const model = kartModel(look.kart);
  const chassis = model ? kenneyChassis(model, body) : proceduralChassis(look, body, root);
  const wheelRing = chassis.wheelRing;

  // driver in the seat
  const driver = buildDriver(look);
  driver.root.position.copy(chassis.seat);
  driver.root.scale.setScalar(0.95);
  body.add(driver.root);

  const tag = nameTag(name, tagColor);
  root.add(tag);
  const bubble = bubbleSprite();
  root.add(bubble.sprite);

  const phase = Math.random() * 10;
  let bubbleUntil = 0;
  let bubbleStart = 0;
  let exprUntil = 0;
  let action: Action | null = null;
  let actionStart = 0;
  let actionUntil = 0;
  let clock = 0;

  const act = (a: Action) => {
    action = a;
    actionStart = clock;
    actionUntil = clock + (a === "lookBack" ? 1.6 : 1.4);
  };

  return {
    root,
    tag,
    driver,
    say(text, expression, a, seconds = 2.2) {
      bubble.draw(text);
      bubble.sprite.visible = true;
      bubbleStart = clock;
      bubbleUntil = clock + seconds;
      driver.setExpression(expression);
      exprUntil = clock + seconds;
      if (a) act(a);
    },
    act,
    talking: () => clock < bubbleUntil,
    update(k, t, mood) {
      clock = t;
      // speech bubble: pop in, bob, then disappear; the name tag steps aside
      const talking = t < bubbleUntil;
      bubble.sprite.visible = talking;
      tag.visible = !talking;
      if (talking) {
        const age = t - bubbleStart;
        const pop = age < 0.25 ? 0.6 + (age / 0.25) * 0.5 : 1.1 - Math.min(0.1, (age - 0.25) * 0.6);
        bubble.sprite.scale.set(4.6 * pop, 1.44 * pop, 1);
        bubble.sprite.position.y = 3.7 + Math.sin(t * 5) * 0.05;
      }
      if (t > exprUntil && exprUntil !== 0) {
        driver.setExpression(mood === "finish" ? "happy" : "normal");
        exprUntil = 0;
      }
      if (action && t > actionUntil) action = null;
      const speed = Math.abs(k.speed);
      root.position.set(k.x, 0, k.z);
      root.rotation.y = -k.h;

      // body: lean out of turns, bounce off-road, tiny engine shake
      body.rotation.x = -k.steerVis * 0.07 * Math.min(1, speed / 10) - k.drift * 0.06;
      body.rotation.y = -k.drift * 0.14;
      const bump = k.offRoad
        ? Math.sin(k.wheelSpin * 3) * 0.05
        : Math.sin(t * 40 + phase) * (mood === "grid" ? 0.012 : 0.008 * Math.min(1, speed / 10));
      body.position.y = bump;

      chassis.spin(k.wheelSpin);
      chassis.steer(k.steerVis);

      const d = driver;
      const steer = k.steerVis;
      if (mood === "finish") {
        // celebrate: arms up, head bobbing, bounce in the seat
        const b = Math.sin(t * 9 + phase);
        d.armL.rotation.set(-0.5, 0, 2.3 + b * 0.3);
        d.armR.rotation.set(0.5, 0, 2.3 - b * 0.3);
        d.head.rotation.set(b * 0.25, 0, 0.1);
        d.torso.position.y = Math.abs(b) * 0.12;
        d.torso.rotation.x = 0;
      } else if (mood === "grid") {
        // waiting on the grid: look around, wave now and then
        const waving = Math.sin(t * 0.9 + phase) > 0.6;
        d.armR.rotation.set(waving ? 0.5 + Math.sin(t * 14) * 0.35 : 0, 0, waving ? 2.4 : 0);
        d.armL.rotation.set(0, 0, 0);
        d.head.rotation.set(Math.sin(t * 0.7 + phase) * 0.12, Math.sin(t * 0.5 + phase) * 0.5, 0);
        d.torso.position.y = Math.sin(t * 2.2 + phase) * 0.02;
        d.torso.rotation.x = 0;
      } else {
        // racing: lean into the corner, hands turn the wheel, head looks into the turn
        d.armL.rotation.set(steer * 0.35, 0, 0);
        d.armR.rotation.set(steer * 0.35, 0, 0);
        d.torso.rotation.x = steer * 0.18;
        d.head.rotation.set(steer * 0.15, -steer * 0.35, 0);
        d.torso.position.y = bump * 0.5;
      }

      // one-off gestures on top of the current pose
      if (action) {
        const a = (t - actionStart) / (actionUntil - actionStart); // 0..1
        const inOut = Math.sin(Math.min(1, a) * Math.PI); // ease in and out
        const shake = Math.sin(t * 22);
        switch (action) {
          case "wave":
            d.armR.rotation.set(0.5 + shake * 0.4 * inOut, 0, 2.4 * inOut);
            break;
          case "cheer":
            d.armL.rotation.set(-0.4 * inOut, 0, 2.3 * inOut);
            d.armR.rotation.set(0.4 * inOut, 0, 2.3 * inOut);
            d.torso.position.y += Math.abs(Math.sin(t * 12)) * 0.1 * inOut;
            break;
          case "fist":
            d.armL.rotation.set(-0.3, 0, (1.9 + shake * 0.25) * inOut);
            d.head.rotation.z = shake * 0.08 * inOut;
            break;
          case "lookBack":
            d.head.rotation.y = 2.2 * inOut;
            d.torso.rotation.y = 0.5 * inOut;
            break;
          case "kiss":
            // hand to the mouth, then blow
            d.armR.rotation.set(0.9 * inOut, 0, (a < 0.5 ? 1.5 : 2.2) * inOut);
            d.head.rotation.x = 0.15 * inOut;
            break;
        }
      } else {
        d.torso.rotation.y = 0;
      }
      if (wheelRing) wheelRing.rotation.x = mood === "race" ? steer * 0.8 : 0;

      if (d.wings) {
        const flap = Math.sin(t * (mood === "race" ? 18 : 6) + phase) * 0.35;
        d.wings.children.forEach((w) => (w.rotation.x = flap * (w.userData.side as number)));
      }
    },
  };
}
