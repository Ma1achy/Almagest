import type { Vector3 } from '../../../../core/math/vec';
import type { Vec3 } from '../../../../core/physics/frames/coordinates';
import type { FilledGas } from './filled/gas';
import type { BirthClouds } from '../../../../makers/cosmos/galaxy/physics/nebular/regions/front/ask';
import type { DarkClouds } from './dark-clouds';
import type { Shell } from '../../../../makers/cosmos/galaxy/physics/remnant/shells';

// source: shaders/ray.wgsl, the ways a nebula's gas is laid out round its star
export const NEBULA_FORM = { filled: 0, sheet: 1, front: 2 } as const;
export type Words = Uint32Array<ArrayBuffer>;

export interface FilledShape {
  readonly form: typeof NEBULA_FORM.filled;
  readonly n: number;
  readonly m: number;
  readonly reach: number;
  readonly rms: number;
  // source: shaders/filled-build.wgsl fb_whole, [O III], hydrogen, [N II] with [S II], and He II of the grid
  readonly whole: readonly [number, number, number, number];
}
export interface SheetShape {
  readonly form: typeof NEBULA_FORM.sheet;
  readonly n: number;
  readonly shapeN: number;
  readonly least: number;
  readonly most: number;
  readonly behind: number;
  readonly strands: number;
}
export interface FrontShape {
  readonly form: typeof NEBULA_FORM.front;
  readonly n: number;
  readonly widest: number;
  readonly meanPc: number;
  readonly holds: number;
  readonly edge: Vector3;
  readonly thinCm3: number;
  readonly clouds?: BirthClouds;
  readonly ageMyr: number;
  readonly eddyKmS: number;
  // source: shaders/crafted-gas.wgsl, where the pillars and globules begin, in rows from the map's first
  readonly craftedAt: number;
}
export type NebulaShape = FilledShape | SheetShape | FrontShape;
export type Mapped<S extends NebulaShape> = S & { readonly texels: Words };

export interface GasGrid { readonly side: number; readonly halfPc: number; readonly ln: Float32Array<ArrayBuffer> }
export interface SheetGas { readonly shell: Shell; readonly gas?: GasGrid }

export type GasPower = readonly [high: Vec3, hydrogen: Vec3, low: Vec3, last: Vec3, hot: Vec3, wind: Vec3];

export interface DrawnNebula {
  readonly address: string;
  readonly at: Vec3;
  readonly radius: number;
  readonly radiusPc: number;
  readonly phase: Vec3;
  readonly groupsW: GasPower;
  readonly dustToGas: number;
  readonly share?: number;
  // source: its number among the dots of the galaxy
  readonly dot?: number;
  readonly shape?: FrontShape;
  readonly map?: string;
  readonly sheet?: SheetGas;
  readonly filled?: FilledGas;
}

export interface DrawnNebulae {
  readonly key: string;
  readonly clouds?: DarkClouds;
  readonly list: readonly DrawnNebula[];
  readonly stir?: string;
}
