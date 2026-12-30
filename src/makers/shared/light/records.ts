import type { Gases } from '../../../universe/systems/air/sea';
import type { ProceduralGalaxyParams } from '../../cosmos/galaxy/types';
import type { EmitterRecord } from './adapters/emit/record';

export type Vec3 = readonly [number, number, number];

export interface StarCoronaRecord {
  readonly kind: 'stars-and-corona';
  readonly address: string;
  readonly seed: number;
  readonly massKg: number;
  readonly radiusM: number;
  readonly temperatureK: number;
  readonly rotationDayS: number;
  readonly ageGyr: number;
  readonly metalsDex: number;
}

export interface DeadStarRecord {
  readonly kind: 'dead-stars';
  readonly address: string;
  readonly seed: number;
  readonly remnantKind: 'white dwarf' | 'neutron star';
  readonly massKg: number;
  readonly radiusM: number;
  readonly temperatureK: number;
  readonly rotationDayS: number;
  readonly ageGyr: number;
  readonly magneticFieldG?: number;
  readonly accretingKgS?: number;
  readonly novaShellYears?: number;
}

export interface HoleJetRecord {
  readonly kind: 'holes-and-jets';
  readonly address: string;
  readonly seed: number;
  readonly massSun: number;
  readonly eddington: number;
  readonly spin?: number;
  readonly outerRg?: number;
  readonly jetPowerW?: number;
  readonly jetStrength?: number;
  readonly jetAxis?: Vec3;
  readonly jetHalfAngleRad?: number;
  readonly dustyTorusCover?: number;
}

export type GasPhaseKind = 'cold-atomic' | 'molecular' | 'ionised' | 'shocked' | 'hot-halo';

export interface GasCloudRecord {
  readonly kind: 'gas-by-kind';
  readonly address: string;
  readonly gasKind: GasPhaseKind;
  readonly hAlphaErgPerS?: number;
  readonly areaM2: number;
  readonly thicknessM: number;
  readonly hydrogenDensityCm3: number;
  readonly electronDensityCm3?: number;
  readonly temperatureK: number;
  readonly oxygenOh?: number;
  readonly velocityDispersionKmS?: number;
  readonly shockSpeedKmS?: number;
  readonly cosmicRayScale?: number;
  readonly magneticFieldG?: number;
}

export interface DustCloudRecord {
  readonly kind: 'dust';
  readonly address: string;
  readonly areaM2: number;
  readonly tauV: number;
  readonly heatingU: number;
  readonly rV?: number;
  readonly uvIlluminated?: boolean;
}

export interface Illuminant {
  readonly starTemperatureK: number;
  readonly starRadiusM: number;
  readonly starDistanceM: number;
}

export interface AirWindowsRecord {
  readonly kind: 'air-windows';
  readonly address: string;
  readonly areaM2: number;
  readonly surfacePressurePa: number;
  readonly observerAltitudeM: number;
  readonly gravityMS2: number;
  readonly temperatureK: number;
  readonly gases: Gases;
  readonly wetSurface: boolean;
  readonly dustDepthV?: number;
  readonly cloudOpticalDepthV?: number;
  readonly daytimeIonosphere?: boolean;
  readonly zenithCosine?: number;
}

export interface WebRegionRecord {
  readonly kind: 'the-web';
  readonly address: string;
  readonly target: 'galaxy' | 'cluster' | 'filament' | 'void';
  readonly galaxyParams?: ProceduralGalaxyParams;
  readonly stellarMassMsun?: number;
  readonly haloMassMsun?: number;
  readonly sfrMsunYr?: number;
  readonly activeNucleusErgS?: number;
  readonly nucleus?: HoleJetRecord;
  readonly jetStrength?: number;
  readonly redshiftZ?: number;
  readonly volumeMpc3?: number;
  readonly overdensity?: number;
}

export interface FirstLightRecord {
  readonly kind: 'first-light';
  readonly address: string;
  readonly areaM2: number;
  readonly redshiftZ?: number;
  readonly observerBeta?: number;
  readonly dipoleCosine?: number;
  readonly clusterComptonY?: number;
  readonly insideVisibilitySlab?: boolean;
}

export type PhysicalLightRecord =
  | StarCoronaRecord
  | DeadStarRecord
  | HoleJetRecord
  | GasCloudRecord
  | DustCloudRecord
  | AirWindowsRecord
  | WebRegionRecord
  | FirstLightRecord
  | EmitterRecord;

export type LightAddress = string | PhysicalLightRecord;
