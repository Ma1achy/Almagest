import type { Vector3 } from '../../../../core/math/vec';
import type { Vec3 } from '../../../../core/physics/frames/coordinates';

// source: ray.wgsl, the ways a nebula's gas is laid out round its star
export const NEBULA_FORM = { filled: 0 } as const;
export type NebulaForm = (typeof NEBULA_FORM)[keyof typeof NEBULA_FORM];

export interface NebulaMap {
  readonly form: NebulaForm;
  readonly texels: Uint32Array<ArrayBuffer>;
  readonly n: number;
  readonly m: number;
  readonly coarse: boolean;
  readonly reach: number;
  readonly rms: number;
}

export interface NebulaGiver {
  readonly kind: 'nebula';
  readonly address: string;
  readonly emitterId?: number;
  readonly frame: number;
  readonly centreM: Vector3;
  readonly radiusM: number;
  readonly phase: Vector3;
  readonly groupsWSr: readonly [Vec3, Vec3, Vec3, Vec3];
  readonly map?: NebulaMap;
  readonly stir?: Uint32Array<ArrayBuffer>;
}
