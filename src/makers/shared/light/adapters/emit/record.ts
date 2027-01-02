import type { Basis } from '../../../../../core/physics/light/spectrum/domain';
import type { Pigment } from '../../../../../core/physics/light/colour/pigment';
import type { Moment } from '../../../../../universe/time/clock';
import type { Material } from '../../../../land/surfaces/materials';
import type { Gases } from '../../../../../universe/systems/air/sea';
import type { FamilyId } from '../../faults';
import type { SurfaceMaterialId } from '../../material-law';
import type { Vec3 } from '../../records';
import type { DatedLight } from '../../sources/records';

export interface EmitterDrivers {
  readonly windMS?: number;
  readonly rainMmH?: number;
  readonly relativeHumidity?: number;
  readonly oxygenShare?: number;
  readonly ambientTemperatureK?: number;
  readonly fuelKgM2?: number;
  readonly agitation01?: number;
  readonly solarElevationDeg?: number;
  readonly substormDrive?: number;
  readonly uvIrradianceWm2?: number;
  readonly inputPowerW?: number;
  readonly ageS?: number;
}

export type SurfaceOptics =
  | { readonly form: 'constant'; readonly reflectance: number; readonly basis?: Basis; readonly source: string }
  | { readonly form: 'two-band'; readonly visibleReflectance: number; readonly irEmissivity: number; readonly transitionUm?: readonly [number, number]; readonly basis?: Basis; readonly source: string }
  | { readonly form: 'material'; readonly material: SurfaceMaterialId; readonly wetness?: number; readonly roughness?: number }
  | { readonly form: 'substance'; readonly substanceId: string; readonly thicknessM?: number }
  | { readonly form: 'leaf-slab'; readonly pigment: Pigment; readonly layers: number }
  | { readonly form: 'coat'; readonly visibleReflectance: number }
  | { readonly form: 'dielectric-liquid'; readonly refractiveIndexVis: number; readonly refractiveIndexIr: number; readonly refractiveIndexRadio: number; readonly salinityPsu?: number; readonly chlorophyllMgM3?: number; readonly cdomPerM?: number; readonly siltGM3?: number; readonly chalkPerM?: number; readonly depthM: number; readonly waterLike: boolean; readonly methaneLike?: boolean }
  | { readonly form: 'world-surface'; readonly cloudReflectance?: number; readonly seaShare?: number; readonly baseMaterial: Material; readonly ground?: SurfaceOptics; readonly gases?: Gases; readonly pressurePa: number; readonly giantLike?: boolean; readonly ch4Dip?: number }
  | { readonly form: 'screen'; readonly coverageShare: number; readonly panel: SurfaceOptics; readonly source: string }
  | { readonly form: 'blend'; readonly parts: readonly { readonly weight: number; readonly optics: SurfaceOptics }[]; readonly basis?: Basis; readonly source: string };

export type VolumeOptics =
  | { readonly form: 'soot-power'; readonly tauV: number; readonly angstromExponent?: number; readonly visibleSingleAlbedo?: number; readonly irSingleAlbedo?: number; readonly asymmetryG?: number; readonly source: string }
  | { readonly form: 'constant-slab'; readonly kappaAbsPerM: number; readonly kappaScaPerM: number; readonly asymmetryG?: number; readonly basis?: Basis; readonly source: string }
  | { readonly form: 'water-column'; readonly chlorophyllMgM3?: number; readonly cdomPerM?: number; readonly siltGM3?: number; readonly chalkPerM?: number; readonly asymmetryG?: number; readonly source: string }
  | { readonly form: 'clear-gas'; readonly source: string };

export type ExcitedSpectrum =
  | { readonly form: 'line'; readonly name: string; readonly nuCenterHz: number; readonly sigmaHz: number; readonly watts?: number; readonly wattsPerM2?: number; readonly wattsPerM3?: number; readonly yieldOfInput?: number; readonly basis?: Basis; readonly source: string }
  | { readonly form: 'flat-ev'; readonly name: string; readonly evLo: number; readonly evHi: number; readonly watts?: number; readonly wattsPerM2?: number; readonly wattsPerM3?: number; readonly yieldOfInput?: number; readonly basis?: Basis; readonly source: string }
  | { readonly form: 'exp-ev'; readonly name: string; readonly evLo: number; readonly evHi: number; readonly scaleEv: number; readonly watts?: number; readonly wattsPerM2?: number; readonly wattsPerM3?: number; readonly yieldOfInput?: number; readonly basis?: Basis; readonly source: string }
  | { readonly form: 'log-flat-hz'; readonly name: string; readonly nuLoHz: number; readonly nuHiHz: number; readonly watts?: number; readonly wattsPerM2?: number; readonly wattsPerM3?: number; readonly yieldOfInput?: number; readonly basis?: Basis; readonly source: string }
  | { readonly form: 'log-normal-ev'; readonly name: string; readonly peakEv: number; readonly widthLn: number; readonly evLo: number; readonly evHi: number; readonly watts?: number; readonly wattsPerM2?: number; readonly wattsPerM3?: number; readonly yieldOfInput?: number; readonly basis?: Basis; readonly source: string }
  | { readonly form: 'cerenkov'; readonly name: string; readonly refractiveIndex: number; readonly beta: number; readonly umLo: number; readonly umHi: number; readonly watts?: number; readonly wattsPerM3?: number; readonly yieldOfInput?: number; readonly basis?: Basis; readonly source: string }
  | { readonly form: 'free-free'; readonly name: string; readonly temperatureK: number; readonly watts?: number; readonly yieldOfInput?: number; readonly basis?: Basis; readonly source: string };

export type EmitterShape =
  | { readonly form: 'sphere' }
  | { readonly form: 'surface'; readonly normal?: Vec3 }
  | { readonly form: 'disc'; readonly pole?: Vec3 }
  | { readonly form: 'aperture'; readonly axis: Vec3; readonly halfAngleRad: number; readonly bipolar?: boolean }
  | { readonly form: 'sunlit-hemisphere'; readonly sunDir?: Vec3 }
  | { readonly form: 'shaded-hemisphere'; readonly sunDir?: Vec3 };

export interface IncidentLight {
  readonly irradianceWm2: number;
  readonly starTemperatureK: number;
  readonly areaFactor?: number;
  readonly additionalSuns?: readonly { readonly irradianceWm2: number; readonly starTemperatureK: number }[];
}

export interface SurfaceLayer {
  readonly name: string;
  readonly mechanism?: string;
  readonly areaM2?: number;
  readonly areaShare?: number;
  readonly areaShareFromCourse?: 'crust' | 'crack';
  readonly temperatureK: number;
  readonly temperatureFromCourse?: 'skin' | 'core';
  readonly emissivityOverride?: number;
  readonly powerDrivenW?: number;
  readonly balanceFluxWm2?: number;
  readonly balanceEmissivity?: number;
  readonly optics: SurfaceOptics;
  readonly excited?: readonly ExcitedSpectrum[];
  readonly reflectsIncident?: boolean;
  readonly includeForwardScatterInReflection?: boolean;
  readonly reflectionName?: string;
  readonly reflectionMechanism?: string;
  readonly reflectionSource?: string;
  readonly reflectionBasis?: Basis;
  readonly shape?: EmitterShape;
  readonly basis?: Basis;
  readonly source: string;
}

export interface VolumeLayer {
  readonly name: string;
  readonly mechanism?: string;
  readonly areaM2?: number;
  readonly thicknessM: number;
  readonly temperatureK: number;
  readonly optics: VolumeOptics;
  readonly excited?: readonly ExcitedSpectrum[];
  readonly attenuatesBelow?: boolean;
  readonly shape?: EmitterShape;
  readonly basis?: Basis;
  readonly source: string;
}

export type TimeCourse =
  | { readonly form: 'steady' }
  | { readonly form: 'dated-window'; readonly dated: DatedLight }
  | { readonly form: 'cooling'; readonly startMoment: Moment; readonly eruptK: number; readonly solidusK?: number; readonly ambientK: number; readonly transferWm2K: number; readonly crustShareAtStart?: number; readonly overturnPeriodS?: number }
  | { readonly form: 'flicker'; readonly periodS: number; readonly amplitude: number; readonly windSensitivity?: number }
  | { readonly form: 'pulse-train'; readonly periodS: number; readonly pulseDurationS: number; readonly decayS: number; readonly pulsesPerBurst?: number; readonly burstGapS?: number; readonly baselineShare?: number; readonly temperatureQ10?: number; readonly referenceTempK?: number }
  | { readonly form: 'strokes'; readonly flashMoment: Moment; readonly strokeCount: number; readonly relativePower: number; readonly key: number }
  | { readonly form: 'composite'; readonly courses: readonly TimeCourse[] };

export interface EmitterRecord {
  readonly id: string;
  readonly address: string;
  readonly label?: string;
  readonly family: FamilyId;
  readonly seed?: number;
  readonly areaM2: number;
  readonly shape: EmitterShape;
  readonly course?: TimeCourse;
  readonly surfaces?: readonly SurfaceLayer[];
  readonly volumes?: readonly VolumeLayer[];
  readonly excitedGroups?: readonly {
    readonly name: string;
    readonly mechanism: string;
    readonly bands: readonly ExcitedSpectrum[];
    readonly shape?: EmitterShape;
    readonly temperatureK?: number;
    readonly basis: Basis;
    readonly source: string;
  }[];
  readonly incident?: IncidentLight;
  readonly inputPowerW?: number;
  readonly takesOptics?: SurfaceOptics | VolumeOptics;
  readonly takesMissing?: string;
  readonly takesDepthM?: number;
  readonly takesSource?: string;
  readonly takesReason?: string;
  readonly darkBecause?: string;
  readonly source: string;
}
