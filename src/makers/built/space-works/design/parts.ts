import type { Moment } from '../../../../universe/time/clock';
import type { Orbit, Vector3 } from '../../../../universe/systems/record';
import type { Recipe } from '../../../shared/records/form';
import type { SpaceWantTag, SpaceWorkFamily } from './bases';
import type { DriveKind } from './propulsion/drives';
import type {
  CubicMetres,
  Kelvin,
  Kilograms,
  MetersPerSecond,
  Metres,
  Newtons,
  Pascals,
  RadiansPerSecond,
  Ratio,
  SquareMetres,
  Watts,
  Years,
} from '../units';

export const WORK_PART_KINDS = [
  'tank',
  'engine',
  'hull',
  'spin-ring',
  'truss',
  'radiator',
  'collector',
  'mirror',
  'dock',
  'farm',
  'shield',
  'yard',
  'tether',
] as const;

export type WorkPartKind = (typeof WORK_PART_KINDS)[number];

export interface PartJoint {
  readonly id: string;
  readonly toPartId: string;
  readonly style: 'bolt' | 'weld' | 'spun' | 'grown' | 'dock-latch';
  readonly loadN: Newtons;
  readonly capacityN: Newtons;
}

export interface WorkPart {
  readonly id: string;
  readonly kind: WorkPartKind;
  readonly label: string;
  readonly reason: string;
  readonly materialId: string;
  readonly count: number;
  readonly offsetM: Vector3;
  readonly boxM: Vector3;
  readonly spanM: Metres;
  readonly massKg: Kilograms;
  readonly powerInW: Watts;
  readonly powerOutW: Watts;
  readonly heatInW: Watts;
  readonly heatOutW: Watts;
  readonly temperatureK: Kelvin;
  readonly volumeM3: CubicMetres;
  readonly areaM2: SquareMetres;
  readonly workingStressPa?: Pascals;
  readonly strengthLimitPa: Pascals;
  readonly installedOrder: number;
  readonly addedAtYears: Years;
  readonly joints: readonly PartJoint[];
}

export interface SpinState {
  readonly radiusM: Metres;
  readonly lengthM: Metres;
  readonly omegaRadS: RadiansPerSecond;
  readonly rimGravityMs2: number;
  readonly pairedCounterRotating: boolean;
  readonly inertiaRatioIzIx: number;
  readonly hoopStressPa: Pascals;
  readonly materialLimitPa: Pascals;
}

export interface ThermalBalance {
  readonly starFluxWm2: number;
  readonly eclipseShare: Ratio;
  readonly sinkTempK: Kelvin;
  readonly radiatorTempK: Kelvin;
  readonly internalPowerW: Watts;
  readonly absorbedSunlightW: Watts;
  readonly totalHeatInW: Watts;
  readonly totalHeatOutW: Watts;
  readonly radiatorAreaM2: SquareMetres;
  readonly collectorAreaM2: SquareMetres;
}

export interface PropulsionSummary {
  readonly driveId: DriveKind;
  readonly stages: number;
  readonly deltaVMs: MetersPerSecond;
  readonly exhaustVelocityMs: MetersPerSecond;
  readonly propellantMassKg: Kilograms;
  readonly tankVolumeM3: CubicMetres;
  readonly thrustN: Newtons;
  readonly deliveredMomentumNs: number;
}

export type StationOrbitUse =
  | 'low'
  | 'still'
  | 'polar'
  | 'balance-point'
  | 'moon-orbit'
  | 'close-to-star';

export interface OrbitalPlacement {
  readonly hostBodyId: string;
  readonly secondaryBodyId?: string;
  readonly orbitUse: StationOrbitUse;
  readonly lagrangePoint?: 'L1' | 'L2' | 'L4' | 'L5';
  readonly orbit: Orbit;
  readonly altitudeM: Metres;
  readonly orbitalRadiusM: Metres;
  readonly periodS: number;
  readonly airDensityAtOrbitKgM3: number;
  readonly scaleHeightM: Metres;
  readonly magnetosphereProtected: boolean;
}

export interface SpaceWorkRecord {
  readonly id: string;
  readonly address: string;
  readonly name: string;
  readonly family: SpaceWorkFamily;
  readonly subKind: string;
  readonly want: SpaceWantTag;
  readonly peopleId: string;
  readonly seed: number;
  readonly foundedMoment: Moment;
  readonly buildDurationYears: Years;
  readonly designLifeYears: Years;
  readonly keptByPeople: boolean;
  readonly abandonedAfterYears?: Years;
  readonly crewCapacity: number;
  readonly berthCount: number;
  readonly medium: 'air' | 'water';
  readonly internalPressurePa: Pascals;
  readonly placement: OrbitalPlacement;
  readonly parts: readonly WorkPart[];
  readonly totalDryMassKg: Kilograms;
  readonly totalWetMassKg: Kilograms;
  readonly totalVolumeM3: CubicMetres;
  readonly boundingBoxM: Vector3;
  readonly spanM: Metres;
  readonly powerGeneratedW: Watts;
  readonly powerConsumedW: Watts;
  readonly heatInW: Watts;
  readonly heatOutW: Watts;
  readonly dimmedStarlightW: Watts;
  readonly spin?: SpinState;
  readonly thermal: ThermalBalance;
  readonly propulsion?: PropulsionSummary;
  readonly recipe: Recipe;
  readonly mended: readonly string[];
  readonly madeCoreLine?: string;
  readonly imagined: boolean;
  readonly brokenRule?: string;
}

export function sumWorkParts(parts: readonly WorkPart[]): {
  readonly massKg: Kilograms;
  readonly powerInW: Watts;
  readonly powerOutW: Watts;
  readonly heatInW: Watts;
  readonly heatOutW: Watts;
  readonly volumeM3: CubicMetres;
  readonly maxSpanM: Metres;
  readonly boxM: Vector3;
} {
  let massKg = 0;
  let powerInW = 0;
  let powerOutW = 0;
  let heatInW = 0;
  let heatOutW = 0;
  let volumeM3 = 0;
  let minX = 0;
  let maxX = 0;
  let minY = 0;
  let maxY = 0;
  let minZ = 0;
  let maxZ = 0;

  for (const part of parts) {
    massKg += part.massKg;
    powerInW += part.powerInW;
    powerOutW += part.powerOutW;
    heatInW += part.heatInW;
    heatOutW += part.heatOutW;
    volumeM3 += part.volumeM3;
    const hx = 0.5 * part.boxM[0];
    const hy = 0.5 * part.boxM[1];
    const hz = 0.5 * part.boxM[2];
    minX = Math.min(minX, part.offsetM[0] - hx);
    maxX = Math.max(maxX, part.offsetM[0] + hx);
    minY = Math.min(minY, part.offsetM[1] - hy);
    maxY = Math.max(maxY, part.offsetM[1] + hy);
    minZ = Math.min(minZ, part.offsetM[2] - hz);
    maxZ = Math.max(maxZ, part.offsetM[2] + hz);
  }
  const boxM: Vector3 = [
    Math.max(1, maxX - minX),
    Math.max(1, maxY - minY),
    Math.max(1, maxZ - minZ),
  ];
  const maxSpanM = Math.max(boxM[0], boxM[1], boxM[2]);
  return { massKg, powerInW, powerOutW, heatInW, heatOutW, volumeM3, maxSpanM, boxM };
}

// source: the eight assembly stages in habitat, service and drive records.
export const installationYears = (buildYears: number, stage: number) => buildYears * stage / 8;
