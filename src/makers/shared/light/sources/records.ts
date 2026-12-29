import { type Moment } from '../../../../universe/time/clock';
import type { Happening } from '../../happenings/record';
import { type SpectralBand } from '../../../../core/physics/light/spectrum/bands';
import { type DirectionAxes, type EmissionPart, type FamilyId, type LightAddress, type ResolveOptions } from '../face';
import type { AirWindowsRecord, Vec3 } from '../records';
import { type ContactOcclusionFace } from '../sources';

export type DatedLight = Pick<Happening, 'start' | 'peak' | 'end'>;

export interface CandidateLightSource extends DirectionAxes {
  readonly id: string;
  readonly address: LightAddress;
  readonly positionAt: Vec3 | ((emittedMoment: Moment) => Vec3);
  readonly radiusM?: number;
  readonly dated?: DatedLight;
}

export interface EchoReflector {
  readonly id: string;
  readonly address: LightAddress;
  readonly positionAt: Vec3 | ((reflectMoment: Moment) => Vec3);
  readonly crossSectionAreaM2: number;
  readonly surfaceNormal?: Vec3;
  readonly mode?: 'reflect' | 'scatter' | 'both';
}

export interface ResolvedLightSource {
  readonly id: string;
  readonly address: string;
  readonly family: FamilyId;
  readonly isEcho: boolean;
  readonly echoOf?: string;
  readonly viaReflector?: string;
  readonly direction: Vec3;
  readonly distanceM: number;
  readonly angularHalfWidthRad: number;
  readonly emittedMoment: Moment;
  readonly frequencyRatio: number;
  readonly lightDelayS: number;
  readonly extraEchoDelayS: number;
  readonly visibleShare: number;
  readonly airTransmittance: number;
  readonly hiddenBehind?: string;
  readonly irradianceWm2: number;
  readonly spectralFluxWm2Hz: number;
  readonly parts: readonly EmissionPart[];
}

export interface DirectionalLightSum {
  readonly countMerged: number;
  readonly totalIrradianceWm2: number;
  readonly spectralFluxWm2Hz: number;
  readonly netFluxVectorWm2: Vec3;
  readonly meanDirection: Vec3 | null;
  readonly anisotropy: number;
  readonly skyDiffuseWm2: number;
}

export interface PlaceSourcesReading {
  readonly observerPositionM: Vec3;
  readonly moment: Moment;
  readonly band: SpectralBand;
  readonly strong: readonly ResolvedLightSource[];
  readonly hidden: readonly ResolvedLightSource[];
  readonly background: DirectionalLightSum;
  readonly totalIrradianceWm2: number;
}

export interface PlaceSourcesQuery extends ResolveOptions {
  readonly observerPositionM: Vec3;
  readonly observerId?: string;
  readonly observerVelocityMS?: Vec3;
  readonly observerNormal?: Vec3;
  readonly observerBodyCenterM?: Vec3;
  readonly observerBodyRadiusM?: number;
  readonly horizonSine?: number;
  readonly airAbove?: AirWindowsRecord;
  readonly moment: Moment;
  readonly band: SpectralBand;
  readonly candidates: readonly CandidateLightSource[];
  readonly reflectors?: readonly EchoReflector[];
  readonly diffuseBackgroundWm2?: number;
  readonly maxStrong?: number;
  readonly minStrongShare?: number;
  readonly contact?: ContactOcclusionFace;
}
