// What a track's scenery provides to the shared world builder.

import type * as THREE from "three";

export type EdgeStyle = "hedge" | "fence" | "wall" | "snow";

export interface Scenery {
  group: THREE.Group;
  update(t: number): void;
  /** camera pose for the intro's first shot */
  viewpoint: { pos: THREE.Vector3; look: THREE.Vector3 };
  /** keep trees and props away from these areas */
  blocked(x: number, z: number): boolean;
  sky: { top: string; horizon: string };
  light: { sky: string; ground: string; intensity: number; sun: string };
  ground: string;
  /** what lines each side of the road: +1 = right of travel, -1 = left */
  edge(side: 1 | -1): EdgeStyle;
  woods: { count: number; pineShare: number; pine: string[]; broad: string[]; area: [number, number, number, number] };
  /** optional extra particles (rain on Skye) */
  weather?: "rain" | "snow";
}
