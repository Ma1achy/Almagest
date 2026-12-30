import type { Kind } from '../../../../universe/census/galaxy';
import type { StarPlace } from '../../../../universe/address';
import type { Moment } from '../../../../universe/time/clock';
import type { Atom, Inventory } from '../../../../universe/elements';
import type { ProceduralGalaxyParams } from '../types';

export type Kiloparsecs = number;
export type Parsecs = number;
export type Megaparsecs = number;
export type SolarMasses = number;
export type SolarLuminosities = number;
export type Years = number;
export type Megayears = number;
export type Gigayears = number;
export type Kelvin = number;
export type KmPerSecond = number;
export type MicroGauss = number;
export type PhotonsPerSecond = number;

export type Fraction = number;
export type Radians = number;
export type SolarMassesPerYear = number;
export type SolarMassesPerPc2 = number;
export type HydrogenPerCm3 = number;
export type PressureKPerCm3 = number;
export type ErgPerSecond = number;
export type MillionSolarLuminosities = number;
export type HydrogenPc3PerCm3 = number;
export type Gauss = number;
export type KmPerSecondPerKpc = number;

export type Vec3Kpc = readonly [xKpc: Kiloparsecs, yKpc: Kiloparsecs, zKpc: Kiloparsecs];
export type Vec3Mpc = readonly [xMpc: Megaparsecs, yMpc: Megaparsecs, zMpc: Megaparsecs];
export type Vec3KmS = readonly [vxKmS: KmPerSecond, vyKmS: KmPerSecond, vzKmS: KmPerSecond];

// source: IAU 2015 nominal solar mass 1.98847e30 kg and parsec 3.085677581491367e16 m -> 1 Msun/pc^3 = 6.769911178e-20 kg/m^3
export const KG_M3_PER_MSUN_PC3 = 6.769911178294543e-20;
// source: 1 Msun = 1.115416e57 GeV/c^2, 1 pc^3 = 2.937999e55 cm^3 -> 1 Msun/pc^3 = 37.96516 GeV/cm^3
export const GEV_CM3_PER_MSUN_PC3 = 37.96516;
// source: proton mass 1.6726219e-24 g with helium mass factor 1.36 -> 1 Msun/pc^3 = 29.7485 H nuclei/cm^3
export const H_CM3_PER_MSUN_PC3 = 29.7485;
// source: 1 (km/s)^2 / kpc = 1e6 m^2/s^2 / 3.085677581491367e19 m = 3.240779289e-14 m/s^2
export const M_S2_PER_KMS2_PER_KPC = 3.240779289444365e-14;

export type GalaxyLawsError =
  | { readonly kind: 'bad-coordinates'; readonly where: string; readonly values: readonly number[] }
  | { readonly kind: 'bad-parameter'; readonly field: string; readonly value: number; readonly reason: string }
  | { readonly kind: 'moment-out-of-range'; readonly ticks: string }
  | { readonly kind: 'unknown-quantity'; readonly quantity: string; readonly available: readonly string[] }
  | { readonly kind: 'not-found'; readonly address: string; readonly reason: string }
  | { readonly kind: 'not-in-yet'; readonly what: string }
  | { readonly kind: 'usage'; readonly say: string };

export interface MeetingEventCause {
  readonly timeOffsetGyr: Gigayears;
  readonly massRatio: number;
  readonly gasShare: number;
  readonly radiality: number;
  readonly tiltDeg: number;
}

export interface NeighbourCause {
  readonly address: string;
  readonly massRatio: number;
  readonly distanceKpc: Kiloparsecs;
  readonly direction: readonly [number, number, number];
}

export interface GalaxyCausesRecord {
  readonly stellarMassMsun: SolarMasses;
  readonly haloMassMsun: SolarMasses;
  readonly spinLambda: number;
  readonly hiMassMsun: SolarMasses;
  readonly h2MassMsun: SolarMasses;
  readonly dustMassMsun: SolarMasses;
  readonly sfrMsunPerYr: number;
  readonly bulgeShare: number;
  readonly settled: number;
  readonly cosmicTimeGyr: Gigayears;
  readonly redshiftZ: number;
  readonly centralOh12: number;
  readonly ohGradientDexPerKpc: number;
  readonly meanStellarAgeGyr: Gigayears;
  readonly meanStellarMetalsDex: number;
  readonly blackHoleMassMsun: SolarMasses;
  readonly eddingtonRatio: number;
  readonly lastMeeting?: MeetingEventCause;
  readonly nextMeeting?: MeetingEventCause;
  readonly neighbours: readonly NeighbourCause[];
}

export interface GalaxyShapeRecord {
  readonly kind: 'spiral' | 'barred-spiral' | 'flocculent' | 'lenticular' | 'elliptical' | 'irregular' | 'ring' | 'merger';
  readonly discScaleKpc: Kiloparsecs;
  readonly discHeightKpc: Kiloparsecs;
  readonly bulgeRadiusKpc: Kiloparsecs;
  readonly bulgeAxisRatio: number;
  readonly sersicN: number;
  readonly winding: 1 | -1;
  readonly armCount: number;
  readonly armStrength: number;
  readonly pitchDeg: number;
  readonly flocculence: number;
  readonly barStrength: number;
  readonly barLengthKpc: Kiloparsecs;
  readonly barAngleDeg: number;
  readonly barOffsetKpc: Kiloparsecs;
  readonly warpAngleDeg: number;
  readonly warpStrength: number;
  readonly warpLineOfNodesDeg: number;
  readonly warpOnsetKpc: Kiloparsecs;
  readonly innerRingStrength: number;
  readonly innerRingRadiusKpc: Kiloparsecs;
  readonly outerRingStrength: number;
  readonly nuclearRingStrength: number;
  readonly collisionalRingStrength: number;
  readonly polarRingStrength: number;
  readonly lopsidedM1: number;
  readonly lopsidedPhaseRad: number;
  readonly unevenStrength: number;
  readonly tidalIndex: number;
}

export interface GalaxyLookRecord {
  readonly id: string;
  readonly name: string;
  readonly author: 'owner' | 'hand' | 'grown';
  readonly scatteredShare: number;
  readonly cloudThreads: boolean;
  readonly molecularRingStrength: number;
  readonly localBubbleStrength: number;
}

export interface GalaxyLawRecord {
  readonly address: string;
  readonly seed: number;
  readonly referenceMoment: Moment;
  readonly rBandLightLsun: SolarLuminosities;
  readonly causes: GalaxyCausesRecord;
  readonly shape: GalaxyShapeRecord;
  readonly look: GalaxyLookRecord;
  readonly drawn?: ProceduralGalaxyParams;
  readonly censusKind?: Kind;
}

export interface GasPhaseState {
  readonly molecularMsunPc3: number;
  readonly coldNeutralMsunPc3: number;
  readonly warmNeutralMsunPc3: number;
  readonly warmIonisedMsunPc3: number;
  readonly hotMsunPc3: number;
  readonly atomicMsunPc3: number;
  readonly ionisedMsunPc3: number;
  readonly totalMsunPc3: number;
  readonly totalKgM3: number;
  readonly hydrogenCm3: number;
  readonly coldNeutralShare: number;
}

export interface DustSizeState {
  readonly verySmallMsunPc3: number;
  readonly smallMsunPc3: number;
  readonly largeMsunPc3: number;
  readonly totalMsunPc3: number;
  readonly totalKgM3: number;
  readonly dustToGasRatio: number;
  readonly pahMassShare: number;
  readonly silicateShare: number;
  readonly carbonShare: number;
  readonly extinctionRv: number;
}

export interface StellarAgeBandState {
  readonly label: 'under-10-myr' | '10-to-100-myr' | '100-myr-to-1-gyr' | 'over-1-gyr';
  readonly massMsunPc3: number;
  readonly lightLsunPc3: number;
  readonly logAgeYr: number;
  readonly ironDex: number;
  readonly alphaDex: number;
}

export interface StarsPlaceState {
  readonly under10Myr: StellarAgeBandState;
  readonly from10To100Myr: StellarAgeBandState;
  readonly from100MyrTo1Gyr: StellarAgeBandState;
  readonly over1Gyr: StellarAgeBandState;
  readonly bulgeShareHere: number;
  readonly haloShareHere: number;
  readonly massMsunPc3: number;
  readonly lightLsunPc3: number;
  readonly numberPerPc3: number;
  readonly meanAgeGyr: Gigayears;
  readonly meanIronDex: number;
  readonly meanAlphaDex: number;
}

export interface ElementsPlaceState {
  readonly oxygenOh12: number;
  readonly gasPhaseOh12: number;
  readonly ironDex: number;
  readonly alphaDex: number;
  readonly nitrogenOverOxygenDex: number;
  readonly carbonOverOxygenDex: number;
  readonly depletionFStar: number;
  readonly metalsMassShare: number;
  readonly sources: { readonly cc: number; readonly ia: number; readonly agb: number; readonly r: number };
  readonly inventory: Inventory;
  readonly gasAtomsPerH: Readonly<Partial<Record<Atom, number>>>;
  readonly dustAtomsPerH: Readonly<Partial<Record<Atom, number>>>;
}

export interface BirthsPlaceState {
  readonly sfrMsunPerYrKpc3: number;
  readonly sfrMsunPerYrKpc2: number;
  readonly depletionGyr: Gigayears;
  readonly burstFactor: number;
  readonly efficiencyFactor: number;
  readonly clusterTopMsun: SolarMasses;
}

export interface TurningPlaceState {
  readonly circularSpeedKmS: KmPerSecond;
  readonly angularRateKmSPerKpc: number;
  readonly epicyclicRateKmSPerKpc: number;
  readonly patternSpeedKmSPerKpc: number;
  readonly velocityKmS: Vec3KmS;
  readonly gasDispersionKmS: KmPerSecond;
}

export interface PullPlaceState {
  readonly potentialKm2S2: number;
  readonly accelerationKmS2PerKpc: readonly [number, number, number];
  readonly accelerationMPerS2: readonly [number, number, number];
  readonly darkDensityMsunPc3: number;
  readonly darkDensityGevCm3: number;
  readonly enclosedDarkMassMsun: SolarMasses;
}

export interface WarmthPlaceState {
  readonly molecularK: Kelvin;
  readonly coldNeutralK: Kelvin;
  readonly warmNeutralK: Kelvin;
  readonly ionisedK: Kelvin;
  readonly hotK: Kelvin;
  readonly dustK: Kelvin;
  readonly massWeightedGasK: Kelvin;
  readonly pressureKPerCm3: number;
}

export interface MagneticFieldPlaceState {
  readonly vectorMicroG: readonly [MicroGauss, MicroGauss, MicroGauss];
  readonly regularMicroG: MicroGauss;
  readonly randomMicroG: MicroGauss;
  readonly totalMicroG: MicroGauss;
  readonly energyDensityEvCm3: number;
}

export interface CosmicRayPlaceState {
  readonly fluxScaleSolar: number;
  readonly energyDensityEvCm3: number;
  readonly protonFlux1GevM2SSrGev: number;
  readonly electronFlux1GevM2SSrGev: number;
  readonly ionisationRatePerS: number;
}

export interface GalaxyPlaceState {
  readonly pointKpc: Vec3Kpc;
  readonly radiusKpc: Kiloparsecs;
  readonly azimuthRad: number;
  readonly heightAboveWarpKpc: Kiloparsecs;
  readonly moment: Moment;
  readonly armRidge: number;
  readonly barGap: number;
  readonly unevenGasFactor: number;
  readonly gas: GasPhaseState;
  readonly dust: DustSizeState;
  readonly stars: StarsPlaceState;
  readonly elements: ElementsPlaceState;
  readonly births: BirthsPlaceState;
  readonly turning: TurningPlaceState;
  readonly pull: PullPlaceState;
  readonly warmth: WarmthPlaceState;
  readonly magneticField: MagneticFieldPlaceState;
  readonly cosmicRays: CosmicRayPlaceState;
}

export type NebulaChildKind =
  | 'hii-region'
  | 'wind-bubble'
  | 'supernova-remnant'
  | 'planetary-nebula'
  | 'dark-cloud'
  | 'pillars';

export interface NebulaChildRecord {
  readonly address: string;
  readonly parentAddress: string;
  readonly parentKind: 'young-cluster' | 'star';
  readonly kind: NebulaChildKind;
  readonly seed: number;
  readonly positionKpc: Vec3Kpc;
  readonly radiusPc: Parsecs;
  readonly ageMyr?: Megayears;
  readonly birthMoment?: Moment;
  readonly massMsun?: SolarMasses;
  readonly densityHCm3?: number;
  readonly temperatureK?: Kelvin;
  readonly ionisingPhotonsPerS?: PhotonsPerSecond;
  readonly hAlphaErgPerS?: number;
  readonly oIii5007ErgPerS?: number;
  readonly nIi6584ErgPerS?: number;
  readonly progenitorMassMsun?: SolarMasses;
  readonly oxygenOh12?: number;
  readonly subtype?: 'starless' | 'star-forming' | 'superbubble' | 'wolf-rayet';
}

export type StructureChildKind =
  | 'globular-cluster'
  | 'young-cluster'
  | 'stream'
  | 'shell'
  | 'satellite';

export interface StructureStarMember {
  readonly address: string;
  readonly parentAddress: string;
  readonly starPlace: StarPlace;
  readonly seed: number;
  readonly positionKpc: Vec3Kpc;
  readonly massMsun: SolarMasses;
  readonly lightLsunR: SolarLuminosities;
  readonly ageGyr: Gigayears;
  readonly ironDex: number;
  readonly alphaDex: number;
}

export interface GalaxyStructureChild {
  readonly address: string;
  readonly kind: StructureChildKind;
  readonly seed: number;
  readonly centreKpc: Vec3Kpc;
  readonly radiusKpc: Kiloparsecs;
  readonly halfLightPc: Parsecs;
  readonly stellarMassMsun: SolarMasses;
  readonly lightLsunR: SolarLuminosities;
  readonly ageGyr: Gigayears;
  readonly ironDex: number;
  readonly alphaDex: number;
  readonly spineKpc?: readonly Vec3Kpc[];
  readonly plungeAxis?: readonly [number, number, number];
}
