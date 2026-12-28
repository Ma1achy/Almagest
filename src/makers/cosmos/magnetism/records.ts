import type { StarField } from './star/law';
import type { Vector3 } from '../../../core/physics/light/sunlight';
import type { Moment } from '../../../universe/time/clock';
import type { InsideFault, InsideProfile } from '../interiors/records';

export type FieldFault =
  | { readonly kind: 'inside-fault'; readonly fault: InsideFault }
  | { readonly kind: 'point-inside-core'; readonly radiusM: number; readonly minimumRadiusM: number }
  | { readonly kind: 'non-finite-point'; readonly pointM: Vector3 }
  | { readonly kind: 'invalid-step-budget'; readonly maxSteps: number };

export type FieldLevel = 'scalar' | 'dipole' | 'all-poles';

export type MagneticRegime =
  | 'none'
  | 'crustal-patches'
  | 'dipolar-dynamo'
  | 'multipolar-dynamo'
  | 'stellar-cycle'
  | 'fossil-compact'
  | 'pulsar-magnetar';

export interface SubsurfaceDipole {
  readonly positionM: Vector3;
  readonly momentTm3: Vector3;
  readonly label: string;
}

export interface ReversalState {
  readonly polaritySign: -1 | 1;
  readonly dipoleScale01: number;
  readonly inTransition: boolean;
  readonly chronIndex: number;
  readonly cyclePhase01: number;
}

export interface MoonCouplingInput {
  readonly id: string;
  readonly name: string;
  readonly radiusM: number;
  readonly positionM: Vector3;
  readonly orbitalSpeedMs: number;
  readonly volcanicOutgassingKgS: number;
  readonly subsurfaceOcean: boolean;
}

export interface MoonFootprint {
  readonly moonId: string;
  readonly moonName: string;
  readonly alfvenPowerW: number;
  readonly torusDensityCm3: number;
  readonly orbitLShell: number;
  readonly northFootDir: Vector3 | null;
  readonly southFootDir: Vector3 | null;
}

export interface FieldContext {
  readonly starDirection?: Vector3;
  readonly magnetopauseRadiusM?: number;
  readonly sourceSurfaceRadii?: number;
  readonly windSpeedKmS?: number;
  readonly moons?: readonly MoonCouplingInput[];
}

export interface FieldModel {
  readonly bodyId: string;
  readonly seed: number;
  readonly moment: Moment;
  readonly radiusM: number;
  readonly spinPeriodS: number;
  readonly rotationAngleRad: number;
  readonly regime: MagneticRegime;
  readonly scalarStrengthT: number;
  readonly surfaceEquatorialDipoleT: number;
  readonly surfaceMaxT: number;
  readonly dipoleAxis: Vector3;
  readonly dipoleTiltRad: number;
  readonly dipoleMomentTm3: Vector3;
  readonly gaussG: readonly number[];
  readonly gaussH: readonly number[];
  readonly star?: StarField;
  readonly subsurfaceDipoles: readonly SubsurfaceDipole[];
  readonly reversal: ReversalState;
  readonly outerBoundaryRadiusM: number;
  readonly outerBoundaryKind: 'infinity' | 'magnetopause' | 'source-surface' | 'light-cylinder';
  readonly imageDipole?: SubsurfaceDipole;
  readonly windSpeedKmS?: number;
  readonly profile: InsideProfile;
}

export interface FieldSample {
  readonly pointM: Vector3;
  readonly radiusM: number;
  readonly level: FieldLevel;
  readonly vectorT: Vector3;
  readonly magnitudeT: number;
  readonly radialT: number;
  readonly horizontalT: number;
  readonly region: 'interior-shell' | 'surface' | 'magnetosphere' | 'corona' | 'wind-spiral' | 'pulsar-wind' | 'unmagnetized';
}

export type LineTopology = 'closed' | 'open-north' | 'open-south' | 'interplanetary';

export interface FieldLineTraceOptions {
  readonly level?: FieldLevel;
  readonly maxSteps?: number;
  readonly maxRadiusM?: number;
  readonly sampleCount?: number;
}

export interface FieldLine {
  readonly startPointM: Vector3;
  readonly pointsM: readonly Vector3[];
  readonly fieldStrengthT: readonly number[];
  readonly lengthM: number;
  readonly apexRadiusM: number;
  readonly lShell: number;
  readonly topology: LineTopology;
  readonly northFootDir: Vector3 | null;
  readonly southFootDir: Vector3 | null;
}

export interface StellarWindSample {
  readonly distanceM: number;
  readonly distanceAu: number;
  readonly speedKmS: number;
  readonly radialVelocityMs: Vector3;
  readonly protonDensityCm3: number;
  readonly fieldVectorNt: Vector3;
  readonly fieldMagnitudeNt: number;
  readonly dynamicPressurePa: number;
  readonly temperatureK: number;
  readonly gustFactor: number;
  readonly cmeActive: boolean;
  readonly stormDrive: number;
}

export interface WorldBubble {
  readonly shieldKind: 'magnetosphere' | 'crustal-umbrellas' | 'ionosphere-induced' | 'bare';
  readonly magnetopauseRadiusM: number;
  readonly magnetopauseRadii: number;
  readonly bowShockRadiusM: number;
  readonly flaringAlpha: number;
  readonly polarCapColatitudeRad: number;
  readonly openSkyShare: number;
  magnetopauseDistanceAtAngleM(angleFromStarRad: number): number;
}

export interface RadiationBeltZone {
  readonly name: 'inner-proton' | 'outer-electron' | 'moon-torus';
  readonly peakLShell: number;
  readonly innerLShell: number;
  readonly outerLShell: number;
  readonly peakDoseSvYr: number;
  readonly characteristicEnergyMeV: number;
}

export interface RadiationBeltModel {
  readonly present: boolean;
  readonly maxTrappedLShell: number;
  readonly zones: readonly RadiationBeltZone[];
  doseAtPointSvYr(pointM: Vector3): number;
}

export interface WorldMineralsDoseHandoff {
  readonly dipoleSurfaceT: number;
  readonly localSurfaceFieldT: number;
  readonly magneticLatRad: number;
  readonly windDensityCm3: number;
  readonly hostGiantDipoleT?: number;
  readonly hostOrbitRadii?: number;
}

export interface CrustalAuroraPatch {
  readonly centerDir: Vector3;
  readonly angularRadiusRad: number;
  readonly peakFluxMwM2: number;
}

export interface AuroralOval {
  readonly present: boolean;
  readonly kind: 'global-oval' | 'crustal-patches' | 'none';
  readonly airSpecies: 'air' | 'hydrogen' | 'carbon dioxide';
  readonly magneticAxis: Vector3;
  readonly polewardColatitudeDeg: number;
  readonly centerColatitudeDeg: number;
  readonly equatorwardColatitudeDeg: number;
  readonly widthDeg: number;
  readonly antisunwardShiftDeg: number;
  readonly totalPowerW: number;
  readonly energyFluxMwM2: number;
  readonly electronEnergyKeV: number;
  readonly altitudeRangeKm: readonly [number, number];
  readonly peakAltitudeKm: number;
  readonly substormPeriodS: number;
  readonly crustalPatches: readonly CrustalAuroraPatch[];
  readonly moonFootprints: readonly MoonFootprint[];
}

export interface AtmosphericWindLoss {
  readonly xuvLossKgS: number;
  readonly windSputteringKgS: number;
  readonly polarOutflowKgS: number;
  readonly totalLossKgS: number;
  readonly magneticProtectionFactor: number;
  readonly cumulativeLostKg: number;
  readonly cumulativeLostPa: number;
  readonly speciesShare: {
    readonly H: number;
    readonly He: number;
    readonly C: number;
    readonly N: number;
    readonly O: number;
  };
}

export interface StarSpotReading {
  readonly uid: number;
  readonly centerDir: Vector3;
  readonly plusDir: Vector3;
  readonly minusDir: Vector3;
  readonly angularRadiusRad: number;
  readonly areaShare: number;
  readonly fluxWeber: number;
  readonly peakFieldT: number;
  readonly ageDays: number;
  readonly lifetimeDays: number;
}

export interface StarActivitySummary {
  readonly moment: Moment;
  readonly cyclePeriodDays: number;
  readonly cyclePhase01: number;
  readonly halePolarity: -1 | 1;
  readonly spotCoverShare: number;
  readonly quietTemperatureK: number;
  readonly dipoleFieldT: Vector3;
  readonly flareActivity: number;
  readonly spots: readonly StarSpotReading[];
}

export interface StarSurfaceReading {
  readonly direction: Vector3;
  readonly feature: 'quiet' | 'penumbra' | 'umbra';
  readonly temperatureK: number;
  readonly photospherePressurePa: number;
  readonly bolometricFluxWm2: number;
  readonly magneticVectorT: Vector3;
  readonly radialFieldT: number;
  readonly horizontalFieldG: number;
  readonly grain: { readonly sizeM: number; readonly contrastShare: number; readonly lifeS: number; readonly superSizeM: number } | null;
  readonly convectiveFlowMs: number;
  readonly loop: {
    readonly open: boolean;
    readonly lengthM: number;
    readonly apexHeightM: number;
    readonly conjugateFootDir: Vector3 | null;
  };
  readonly windFootSpeedKmS: number | null;
}

export interface Magnet {
  seed: number;
  massKg: number;
  radiusM: number;
  daySeconds: number;
  ageGyr: number;
  make: 'rock' | 'gas' | 'thin';
  star: { watts: number; au: number; ageGyr: number };
  air: 'air' | 'hydrogen' | 'carbon dioxide';
}
