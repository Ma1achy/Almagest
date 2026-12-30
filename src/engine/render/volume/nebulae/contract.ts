import type { Vector3 } from '../../../../core/math/vec';
import type { Vec3 } from '../../../../core/physics/frames/coordinates';
import type { Answer } from '../../../../universe/address/faces';
import type { Shell } from '../../../../makers/cosmos/galaxy/physics/remnant/shells';

// source: ray.wgsl, the ways a nebula's gas is laid out round its star
export const NEBULA_FORM = { filled: 0, sheet: 1, front: 2 } as const;
type Words = Uint32Array<ArrayBuffer>;

export interface FilledMap {
  readonly form: typeof NEBULA_FORM.filled;
  readonly texels: Words;
  readonly n: number;
  readonly m: number;
  readonly coarse: boolean;
  readonly reach: number;
  readonly rms: number;
}
export interface SheetMap {
  readonly form: typeof NEBULA_FORM.sheet;
  readonly texels: Words;
  readonly n: number;
  readonly shapeN: number;
  readonly least: number;
  readonly most: number;
  readonly behind: number;
  readonly strands: number;
}
export interface FrontPicture {
  readonly form: typeof NEBULA_FORM.front;
  readonly texels: Words;
  readonly n: number;
  readonly widest: number;
  readonly edge: Vector3;
}
export type NebulaMap = FilledMap | SheetMap | FrontPicture;
export interface Grains { readonly depthPerColumn: Vec3; readonly albedo: Vec3; readonly asymmetryG: number }

export interface GasGrid { readonly side: number; readonly halfPc: number; readonly ln: Float32Array<ArrayBuffer> }
export interface SheetGas { readonly shell: Shell; around(): Promise<Answer<GasGrid>> }

export type GasPower = readonly [high: Vec3, hydrogen: Vec3, low: Vec3, last: Vec3, hot: Vec3, wind: Vec3];
export interface NebulaGiver {
  readonly kind: 'nebula';
  readonly address: string;
  readonly emitterId?: number;
  readonly frame: number;
  readonly centreM: Vector3;
  readonly radiusM: number;
  readonly phase: Vector3;
  readonly groupsWSr: GasPower;
  readonly map?: NebulaMap;
  readonly sheet?: SheetGas;
  readonly grains?: Grains;
  readonly stir?: Words;
}
