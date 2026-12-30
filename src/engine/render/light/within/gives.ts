import type { Vector3 } from '../../../../core/math/vec';
import type { ScatteringRecord } from '../../../../core/physics/matter/substances/tables/scattering';
import type { Answer, Spot } from '../../../../universe/address/faces';

export interface Incoming {
  readonly frontWm2: Vector3;
  readonly rearWm2: Vector3;
}

export interface Component {
  readonly id: string;
  readonly share: number;
  readonly optics: ScatteringRecord;
  readonly transportM: Vector3;
}

export interface WithinPoint {
  readonly material: string;
  readonly parts: readonly Component[];
  readonly film?: Component & { readonly thicknessM: number };
  readonly thicknessM?: number;
  readonly normal: Vector3;
  readonly incident: Incoming;
  readonly seed: number;
}

export interface WithinOf {
  at(spot: Spot): Answer<WithinPoint>;
}

declare module '../../../../universe/address/faces' {
  interface Faces { readonly within: Face<WithinOf> }
}
