// The starting lights hanging from the heart arch: three reds, then green.

import * as THREE from "three";
import type { Track } from "../sim/track";
import { toon } from "./driver";

export interface TrafficLight {
  group: THREE.Group;
  /** lit = how many reds are on (0..3); go = all green */
  set(lit: number, go: boolean): void;
}

export function buildTrafficLight(track: Track): TrafficLight {
  const start = track.at(0);
  const heading = Math.atan2(start.tz, start.tx);
  const group = new THREE.Group();
  group.position.set(start.x, 0, start.z);
  group.rotation.y = -heading;

  const box = new THREE.Mesh(new THREE.BoxGeometry(0.7, 1.5, 4.2), toon("#1d1a2e"));
  box.position.set(-0.2, 6.2, 0);
  group.add(box);
  for (const z of [-1.2, 1.2]) {
    const cable = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.0, 6), toon("#1d1a2e"));
    cable.position.set(-0.2, 7.3, z);
    group.add(cable);
  }

  const lamps: THREE.MeshBasicMaterial[] = [];
  const halos: THREE.Mesh[] = [];
  for (const z of [-1.3, 0, 1.3]) {
    // lamps face the grid, which is behind the line (−x in local space)
    const mat = new THREE.MeshBasicMaterial({ color: "#3a1820" });
    const lamp = new THREE.Mesh(new THREE.CircleGeometry(0.5, 20), mat);
    lamp.rotation.y = -Math.PI / 2;
    lamp.position.set(-0.56, 6.2, z);
    group.add(lamp);
    lamps.push(mat);
    const halo = new THREE.Mesh(
      new THREE.CircleGeometry(1.1, 24),
      new THREE.MeshBasicMaterial({ color: "#ff3b4f", transparent: true, opacity: 0, depthWrite: false }),
    );
    halo.rotation.y = -Math.PI / 2;
    halo.position.set(-0.58, 6.2, z);
    group.add(halo);
    halos.push(halo);
  }

  return {
    group,
    set(lit, go) {
      lamps.forEach((m, i) => {
        const on = go || i < lit;
        m.color.set(go ? "#43e07d" : on ? "#ff3b4f" : "#3a1820");
        const halo = halos[i].material as THREE.MeshBasicMaterial;
        halo.color.set(go ? "#43e07d" : "#ff3b4f");
        halo.opacity = on ? 0.35 : 0;
      });
    },
  };
}
