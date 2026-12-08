// Kenney "Car Kit" karts (CC0, www.kenney.nl), loaded once and cloned per racer.

import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { KARTS } from "../../shared/look";
import { toonGradient } from "./driver";

const cache = new Map<string, THREE.Object3D>();
let loading: Promise<void> | null = null;

/** Start (or join) loading every kart model. Safe to call many times. */
export function loadKarts(): Promise<void> {
  loading ??= (async () => {
    const loader = new GLTFLoader();
    await Promise.all(
      KARTS.map(async (k) => {
        try {
          const gltf = await loader.loadAsync(new URL(`models/kart-${k.id}.glb`, document.baseURI).href);
          const root = gltf.scene;
          // Kenney's own driver makes room for ours
          root.getObjectByName("character")?.removeFromParent();
          // toon shading to match the chibi drivers, keeping Kenney's colour map
          root.traverse((o) => {
            const m = o as THREE.Mesh;
            if (!m.isMesh) return;
            const old = m.material as THREE.MeshStandardMaterial;
            if (old.map) old.map.colorSpace = THREE.SRGBColorSpace;
            m.material = new THREE.MeshToonMaterial({ map: old.map, color: old.color, gradientMap: toonGradient() });
          });
          cache.set(k.id, root);
        } catch (e) {
          console.warn("kart model failed to load", k.id, e);
        }
      }),
    );
  })();
  return loading;
}

export function kartsLoaded(): boolean {
  return cache.size > 0;
}

/** A fresh copy of a kart model (faces +z, Kenney units), or null if not loaded. */
export function kartModel(id: string): THREE.Object3D | null {
  const src = cache.get(id) ?? cache.values().next().value;
  return src ? src.clone(true) : null;
}
