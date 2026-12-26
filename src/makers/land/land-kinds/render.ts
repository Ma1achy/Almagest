// A land as the old picture maker took it: its ground, water, bodies, steam, sky and camera (makers/land/land-kinds/render.ts; the drawing itself is the engine's).
import type { SkyKind, Water } from './light.ts';
import type { Shape, Site as Place } from './tiles.ts';
export interface Cam { x: number; y: number; /** height above the ground, m */ up: number; /** degrees, 0 looks along +x, 90 along +y */ yaw: number; pitch: number; fov: number }
export interface Land extends Shape {
  R?: number; sky: SkyKind; sun: [number, number]; cam: Cam; c0?: number; K?: number; exposure?: number;
  /** Overhanging bodies and holes: given the clearance g of the open ground, the clearance with them. Within `tall` m above the ground. */ solid?(x: number, y: number, z: number, g: number, fp: number): number; tall?: number;
  water?: Water & { /** set when all the water stands at one height */ flat?: number; level(x: number, y: number): number; wave?: number; /** m */ wind?: [number, number] };
  steam?: Steam;
  W?: number; H?: number; /** samples a pixel in the old picture */ spp?: number; /** camera of a clip, t 0..1 */ path?(t: number): Cam;
  /** Extra light in a direction: planets in the sky. */ backdrop?(x: number, y: number, z: number, o: Float64Array): void; own?(q: Place, o: Float64Array): void;
}
/** A cloud in a box. dens gives 1/m; it is asked once for each cell of a grid, with the sun's way through it, and the finest rolls are added along the ray. */
export interface Steam { dens(x: number, y: number, z: number, fp: number): number; /** middle and half width, m */ x: number; y: number; half: number; z0: number; top: number; far: number; near?: number; steps?: number; fine?: number; wind?: [number, number]; n?: number }
export const BIG = 1e12;
