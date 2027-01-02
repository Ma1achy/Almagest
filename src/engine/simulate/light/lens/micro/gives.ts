import type { FramePosition, Vec3 } from '../../../../../core/physics/frames/coordinates';
import type { Kiloparsecs, VelocityMps } from '../../../../../core/units';
import type { Answer } from '../../../../../universe/address/faces';
import type { PlaceKey } from '../../../../../universe/address/place-key';
import type { Moment } from '../../../../../universe/time/clock';

export interface MicrolensTrack {
  readonly lens: PlaceKey;
  readonly source: PlaceKey;
  readonly lensMassSun: number;
  readonly lensDistanceKpc: Kiloparsecs;
  readonly sourceDistanceKpc: Kiloparsecs;
  readonly sourceRadiusRad: number;
  readonly offsetRad: readonly [number, number];
  readonly relativeRadPerS: readonly [number, number];
  readonly field?: {
    readonly direction: Vec3;
    readonly solidAngleSr: number;
    readonly sourceM: Vec3;
    readonly sourceVelocityMps: VelocityMps;
  };
}

export interface LensEvent {
  readonly id: string;
  readonly peak: Moment;
  readonly einsteinDays: number;
  readonly impact: number;
  readonly lensMassSun: number;
}

export interface MicrolensEvent extends LensEvent {
  readonly lens: PlaceKey;
  readonly source: PlaceKey;
  readonly sourceRadiusEinstein: number;
  readonly einsteinRad: number;
}

export interface SkyEvents {
  lensing(from: FramePosition, direction: Vec3, solidAngleSr: number, until: Moment): Answer<readonly MicrolensEvent[]>;
}

declare module '../gives' {
  interface Lens {
    localMicrolensTracks?(from: FramePosition, direction: Vec3, solidAngleSr: number, until: Moment): Answer<readonly MicrolensTrack[]>;
  }
}

declare module '../../../../../universe/address/faces' {
  interface Faces { readonly events: Face<SkyEvents> }
}
