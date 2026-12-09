// A small GPU particle system: smoke, sparks, dust, hearts and confetti.
// One draw call; particles live in fixed-size typed arrays.

import * as THREE from "three";

const MAX = 1600;

export interface Emit {
  x: number;
  y: number;
  z: number;
  vx?: number;
  vy?: number;
  vz?: number;
  color: THREE.Color | string;
  size: number;
  life: number;
  /** growth per second (smoke puffs grow) */
  grow?: number;
  gravity?: number;
  drag?: number;
  /** 0 = round soft dot, 1 = heart */
  shape?: 0 | 1;
}

const vertex = /* glsl */ `
  attribute float aSize;
  attribute float aAlpha;
  attribute float aShape;
  attribute vec3 aColor;
  varying float vAlpha;
  varying float vShape;
  varying vec3 vColor;
  uniform float uScale;
  void main() {
    vAlpha = aAlpha;
    vShape = aShape;
    vColor = aColor;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * uScale / -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;

const fragment = /* glsl */ `
  varying float vAlpha;
  varying float vShape;
  varying vec3 vColor;
  void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    p.y = -p.y;
    float a;
    if (vShape > 0.5) {
      // heart: implicit curve (x^2 + y^2 - 1)^3 - x^2 y^3 < 0
      vec2 q = p * 1.25 + vec2(0.0, 0.2);
      float h = pow(q.x * q.x + q.y * q.y - 1.0, 3.0) - q.x * q.x * q.y * q.y * q.y;
      a = h < 0.0 ? 1.0 : 0.0;
    } else {
      a = smoothstep(1.0, 0.55, length(p));
    }
    if (a * vAlpha < 0.01) discard;
    gl_FragColor = vec4(vColor, a * vAlpha);
    #include <colorspace_fragment>
  }
`;

export class Particles {
  readonly points: THREE.Points;
  private pos = new Float32Array(MAX * 3);
  private vel = new Float32Array(MAX * 3);
  private col = new Float32Array(MAX * 3);
  private size = new Float32Array(MAX);
  private alpha = new Float32Array(MAX);
  private shape = new Float32Array(MAX);
  private life = new Float32Array(MAX);
  private maxLife = new Float32Array(MAX);
  private grow = new Float32Array(MAX);
  private grav = new Float32Array(MAX);
  private drag = new Float32Array(MAX);
  private next = 0;
  private geo = new THREE.BufferGeometry();
  private material: THREE.ShaderMaterial;

  constructor() {
    this.geo.setAttribute("position", new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute("aColor", new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute("aSize", new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute("aAlpha", new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute("aShape", new THREE.BufferAttribute(this.shape, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setDrawRange(0, MAX);
    this.material = new THREE.ShaderMaterial({
      vertexShader: vertex,
      fragmentShader: fragment,
      transparent: true,
      depthWrite: false,
      uniforms: { uScale: { value: 400 } },
    });
    this.points = new THREE.Points(this.geo, this.material);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }

  /** Point size scales with the viewport height. */
  setViewportHeight(h: number) {
    this.material.uniforms.uScale.value = h * 0.9;
  }

  emit(e: Emit) {
    const i = this.next;
    this.next = (this.next + 1) % MAX;
    this.pos.set([e.x, e.y, e.z], i * 3);
    this.vel.set([e.vx ?? 0, e.vy ?? 0, e.vz ?? 0], i * 3);
    const c = typeof e.color === "string" ? new THREE.Color(e.color) : e.color;
    this.col.set([c.r, c.g, c.b], i * 3);
    this.size[i] = e.size;
    this.life[i] = e.life;
    this.maxLife[i] = e.life;
    this.grow[i] = e.grow ?? 0;
    this.grav[i] = e.gravity ?? 0;
    this.drag[i] = e.drag ?? 0;
    this.shape[i] = e.shape ?? 0;
    this.alpha[i] = 1;
  }

  update(dt: number) {
    for (let i = 0; i < MAX; i++) {
      if (this.life[i] <= 0) {
        this.alpha[i] = 0;
        continue;
      }
      this.life[i] -= dt;
      const k = i * 3;
      const d = Math.max(0, 1 - this.drag[i] * dt);
      this.vel[k] *= d;
      this.vel[k + 1] = this.vel[k + 1] * d - this.grav[i] * dt;
      this.vel[k + 2] *= d;
      this.pos[k] += this.vel[k] * dt;
      this.pos[k + 1] = Math.max(0.05, this.pos[k + 1] + this.vel[k + 1] * dt);
      this.pos[k + 2] += this.vel[k + 2] * dt;
      this.size[i] += this.grow[i] * dt;
      const f = this.life[i] / this.maxLife[i];
      this.alpha[i] = Math.min(1, f * 2.5);
    }
    for (const name of ["position", "aColor", "aSize", "aAlpha", "aShape"]) {
      (this.geo.getAttribute(name) as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  dispose() {
    this.geo.dispose();
    this.material.dispose();
  }
}

const CONFETTI = ["#ff4f7b", "#2fd3c5", "#ffc93c", "#7b6cff", "#f6efe6", "#43c46e"];

export function burstHearts(p: Particles, x: number, z: number, color: string, n = 14, scale = 1) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    p.emit({
      x: x + Math.cos(a) * 0.6,
      y: 1.6,
      z: z + Math.sin(a) * 0.6,
      vx: Math.cos(a) * 2.5,
      vy: 4 + Math.random() * 3,
      vz: Math.sin(a) * 2.5,
      color,
      size: (0.45 + Math.random() * 0.25) * scale,
      life: 1.4,
      gravity: 3,
      drag: 1.2,
      shape: 1,
    });
  }
}

export function burstConfetti(p: Particles, x: number, z: number, n = 90) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * Math.PI * 2;
    const s = 3 + Math.random() * 6;
    p.emit({
      x,
      y: 2,
      z,
      vx: Math.cos(a) * s,
      vy: 7 + Math.random() * 8,
      vz: Math.sin(a) * s,
      color: CONFETTI[i % CONFETTI.length],
      size: 0.14 + Math.random() * 0.12,
      life: 2.6 + Math.random(),
      gravity: 9,
      drag: 1.6,
      shape: i % 5 === 0 ? 1 : 0,
    });
  }
}

/** A little ring of golden stars (tricks). */
export function burstStars(p: Particles, x: number, z: number, n = 16) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    p.emit({
      x, y: 1.2, z, vx: Math.cos(a) * 6, vy: 3 + Math.random() * 2, vz: Math.sin(a) * 6,
      color: i % 2 ? "#ffe066" : "#ffffff", size: 0.4, life: 0.6, gravity: 6, drag: 1.5,
    });
  }
}
