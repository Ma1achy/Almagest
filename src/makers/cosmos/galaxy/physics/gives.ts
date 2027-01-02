import type { FramePosition, Vec3 } from '../../../../core/physics/frames/coordinates';
import type { Metres, Radians, VelocityMps } from '../../../../core/units';
import type { Answer } from '../../../../universe/address/faces';
import type { PlaceKey } from '../../../../universe/address/place-key';
import type { Moment } from '../../../../universe/time/clock';
import type { WebCosmology, WebPlaceInput } from '../laws/structure/between';

export interface GravitySight {
  readonly from: FramePosition;
  readonly direction: Vec3;
  readonly wideRad: Radians;
  readonly farthestM: Metres;
  readonly maxErrorRad?: Radians;
}

export interface GravitySample {
  readonly pullMS2: Vec3;
  readonly potentialM2S2: number;
}

export type MassProfile =
  | { readonly kind: 'opaque-sphere'; readonly radiusM: Metres }
  | { readonly kind: 'hole'; readonly spin?: Vec3 }
  | { readonly kind: 'extended'; readonly scaleM: Metres; at(relativeM: Vec3): GravitySample };

export interface GravityMass {
  readonly address: PlaceKey;
  readonly place: FramePosition;
  readonly velocityMps?: VelocityMps;
  readonly massKg: number;
  readonly profile: MassProfile;
}

export interface SightMass extends GravityMass {
  readonly offsetM: Vec3;
  readonly profileInEyeAxes: MassProfile;
}

export interface SightMasses {
  readonly records: readonly SightMass[];
  readonly scope: 'web' | 'galaxy' | 'system';
  readonly coverageErrorRad?: Radians;
}

export interface WebPull {
  readonly at: FramePosition;
  readonly cellM: Metres;
  readonly most: number;
  readonly maxErrorMS2: number;
}

export interface WebMasses {
  along(sight: GravitySight, most: number): Answer<{ readonly records: readonly GravityMass[]; readonly coverageErrorRad: Radians }>;
  around(query: WebPull): Answer<{ readonly records: readonly GravityMass[]; readonly coverageErrorMS2: number }>;
}

export interface StellarSight {
  readonly from: FramePosition;
  readonly direction: Vec3;
  readonly solidAngleSr: number;
  readonly until: Moment;
}

type MovingBody = Pick<GravityMass, 'address' | 'place' | 'massKg'> & { readonly velocityMps: VelocityMps };
type EyeMotion = Pick<MovingBody, 'address' | 'massKg'> & { readonly offsetM: Vec3; readonly velocityInEyeAxesMps: VelocityMps };

export interface StellarPair {
  readonly foreground: MovingBody;
  readonly background: MovingBody & { readonly radiusM: Metres };
}

export interface SeenStellarPair {
  readonly foreground: EyeMotion;
  readonly background: EyeMotion & { readonly radiusM: Metres };
}

export interface Gravity {
  at(atPc: Vec3): Answer<{ readonly pullMS2: Vec3; readonly potentialM2S2: number; readonly darkDensityMsunPc3: number; readonly enclosedDarkMassMsun: number }>;
  pullMS2(atPc: Vec3): Answer<Vec3>;
  potentialM2S2(atPc: Vec3): Answer<number>;
  matterAlong?(sight: GravitySight, most: number): Answer<SightMasses>;
  webPull?(query: WebPull): Answer<{ readonly pullMS2: Vec3; readonly coverageErrorMS2: number }>;
  stellarPairs?(sight: StellarSight): Answer<readonly SeenStellarPair[]>;
}

declare module '../../../../universe/address/faces' {
  interface Faces { readonly gravity: Face<Gravity> }
}

declare module '../../../../universe/web/gives' {
  interface WebAround {
    environment?(atMpc: Vec3, cellMpc: number): Answer<Omit<WebPlaceInput, 'pointMpc'> & { readonly cosmology: WebCosmology }>;
    gravityMasses?: WebMasses;
  }
}

declare module '../subsystems/stars/gives' {
  interface StarTree {
    microlensPairs?(sight: StellarSight): Answer<readonly StellarPair[]>;
  }
}
