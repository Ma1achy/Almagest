import type { Vec3 } from '../../../../core/physics/frames/coordinates';
import type { VelocityMps } from '../../../../core/units';
import type { Gravity, GravitySight, SightMasses } from '../../../../makers/cosmos/galaxy/physics/gives';
import type { Answer } from '../../../../universe/address/faces';
import type { PathEnd, PathMass } from './path';

export interface LensSight extends GravitySight { readonly metric?: 'relativistic' | 'weak-field' }
export interface LensRay {
  readonly sourceDirection: Vec3 | null;
  readonly end: PathEnd;
  readonly frequencyRatio: number;
  readonly properSecondsPerRestSecond: number;
  readonly massCount: number;
  readonly steps: number;
  readonly massScope?: SightMasses['scope'];
  readonly coverageErrorRad?: number;
  readonly segments: readonly { readonly atM: Vec3; readonly direction: Vec3 }[];
}

export interface Lens {
  masses(sight: LensSight, most: number): Answer<readonly PathMass[]>;
  matterAlong?: Gravity['matterAlong'];
  trace(sight: LensSight, most: number, eyeVelocityMps: VelocityMps): Answer<LensRay>;
}

declare module '../../../../makers/cosmos/galaxy/physics/gives' {
  interface Gravity { masses?: Lens['masses'] }
}

declare module '../../../../universe/address/faces' {
  interface Faces { readonly lens: Face<Lens> }
}
