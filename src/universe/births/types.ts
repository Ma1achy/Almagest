import type { Frame } from '../../core/physics/frames/coordinates';
import type { StarPlace } from '../address';
import type { Moment } from '../time/clock';
import type { Common } from '../common';
import type { Address } from '../interface';
import type { Condensate } from '../systems/orbits/condensation';
import type { FieldDisc } from '../systems/discs/field';
import type { Belt, Body, Orbit, Spec, StarSystem, Vector3 } from '../systems/record';

export type BirthStage = 'cloud' | 'falling-gas' | 'disc' | 'belts' | 'finished' | 'drifter';
export type YsoClass = 'starless-core' | 'class-0' | 'class-I' | 'flat' | 'class-II' | 'transition' | 'class-III';
export type NoDiscReason =
  | 'not-born-yet'
  | 'remnant-stripped'
  | 'close-companion'
  | 'photoevaporated'
  | 'early-dispersal'
  | 'dispersed';

export interface NearbyHotStar {
  readonly massSuns: number;
  readonly luminositySuns: number;
  readonly ionizingPhotonsPerS: number;
  readonly distancePc: number;
  readonly direction: Vector3;
}

export interface BirthEnvironment {
  readonly hotStar?: NearbyHotStar;
  readonly fuvFluxG0?: number;
}

export type SystemBirthAddress =
  | string
  | Spec
  | {
      readonly kind: 'spec';
      readonly address?: string;
      readonly spec: Spec;
      readonly how?: Common;
      readonly environment?: BirthEnvironment;
    }
  | {
      readonly kind: 'drifter';
      readonly universeSeed?: number;
      readonly galaxy: Address;
      readonly cell: StarPlace;
      readonly how?: Common;
    };

export type SystemBirthFault =
  | { readonly kind: 'invalid-address'; readonly address: string; readonly say: string }
  | { readonly kind: 'kept-record'; readonly address: string; readonly say: string }
  | { readonly kind: 'no-drifter-at-cell'; readonly galaxy: Address; readonly cell: StarPlace; readonly say: string };

export interface CloudCoreState {
  readonly filamentWidthPc: number;
  readonly coreRadiusAu: number;
  readonly coreMassKg: number;
  readonly gasMassKg: number;
  readonly dustMassKg: number;
  readonly freeFallMyr: number;
  readonly collapseProgressShare: number;
}

export interface JetKnot {
  readonly lobe: 1 | -1;
  readonly index: number;
  readonly distanceAu: number;
  readonly lateralOffsetAu: readonly [number, number];
  readonly radiusAu: number;
  readonly speedKmPerS: number;
  readonly ageYears: number;
}

export interface ProtostellarJetState {
  readonly active: boolean;
  readonly massFluxKgPerS: number;
  readonly launchSpeedKmPerS: number;
  readonly halfAngleRad: number;
  readonly lineLuminositySuns: number;
  readonly lengthAu: number;
  readonly emissionLines: 'molecular-H2-CO-SiO' | 'atomic-Halpha-SII-OI' | 'none';
  readonly knots: readonly JetKnot[];
}

export interface InfallStreamer {
  readonly landAu: number;
  readonly phaseRad: number;
  readonly tiltRad: number;
  readonly widthShare: number;
  readonly densityShare: number;
}

export interface InfallState {
  readonly active: boolean;
  readonly envelopeMassKg: number;
  readonly envelopeRadiusAu: number;
  readonly centrifugalRadiusAu: number;
  readonly infallKgPerS: number;
  readonly accretionLuminosityWatts: number;
  readonly outburstFactor: number;
  readonly cavityHalfAngleRad: number;
  readonly streamers: readonly InfallStreamer[];
}

export interface GrainProfileAtRadius {
  readonly radiusAu: number;
  readonly temperatureK: number;
  readonly gasSurfaceKgM2: number;
  readonly dustSurfaceKgM2: number;
  readonly maxGrainRadiusMm: number;
  readonly subMicronShare: number;
  readonly micronShare: number;
  readonly pebbleShare: number;
  readonly gasScaleHeightAu: number;
  readonly smallDustScaleHeightAu: number;
  readonly pebbleScaleHeightAu: number;
  readonly speciesShares: Readonly<Record<Condensate, number>>;
  readonly dominantSpecies: Condensate;
}

export interface DiscGap {
  readonly planetId: string;
  readonly planetMassKg: number;
  readonly radiusAu: number;
  readonly widthAu: number;
  readonly depthShare: number;
  readonly pebbleExtraDepthShare: number;
  readonly pebbleTrapBoost: number;
}

export interface BoiledDiscState {
  readonly frontRadiusAu: number;
  readonly tailLengthAu: number;
  readonly discCutRadiusAu: number;
  readonly massLossMsunPerYr: number;
  readonly fuvFluxG0: number;
  readonly ionizingPhotonsPerS: number;
  readonly awayFromHotStar: Vector3;
  /** Photons that can ionise, where the disc is. */
  readonly ionizingFluxM2S: number;
  readonly seed: number;
}

export interface HostDiscState {
  readonly hostId: string;
  readonly hostMassKg: number;
  readonly targetHostMassKg: number;
  readonly stellarLuminosityWatts: number;
  readonly totalLuminosityWatts: number;
  readonly effectiveTemperatureK: number;
  readonly ageMyr: number;
  readonly lifetimeMyr: number;
  readonly unboiledLifetimeMyr: number;
  readonly alive: boolean;
  readonly hasDisc: boolean;
  readonly noDiscReason: NoDiscReason | null;
  readonly ysoClass: YsoClass;
  readonly gasMassKg: number;
  readonly dustMassKg: number;
  readonly smallGrainMassKg: number;
  readonly largeGrainMassKg: number;
  readonly scaleAu: number;
  readonly mmRadiusAu: number;
  readonly gasOuterAu: number;
  readonly innerEdgeAu: number;
  readonly companionCutAu: number | null;
  readonly fuvFluxG0: number;
  readonly iceLinesAu: Readonly<Record<Condensate, number>>;
  readonly grainsAt1Au: GrainProfileAtRadius;
  readonly grainsAtSnowLine: GrainProfileAtRadius;
  readonly gaps: readonly DiscGap[];
  readonly infall: InfallState;
  readonly jet: ProtostellarJetState;
  readonly boiled: BoiledDiscState | null;
  readonly fieldDisc: FieldDisc;
  readonly youngDiscParams: Readonly<Record<string, number>>;
}

export interface GrowingWorld {
  readonly bodyId: string;
  readonly hostId: string;
  readonly sort: 'hot' | 'tight' | 'rocky' | 'icy' | 'giant';
  readonly formedAu: number;
  readonly currentAu: number;
  readonly finalAu: number;
  readonly currentMassKg: number;
  readonly finalMassKg: number;
  readonly coreMassKg: number;
  readonly envelopeMassKg: number;
  readonly radiusM: number;
  readonly circumplanetaryDiscAu: number;
  readonly pebbleIsolationMassKg: number;
  readonly growthShare: number;
}

export interface ThrownOutWorld {
  readonly id: string;
  readonly bornAbout: string;
  readonly seed: number;
  readonly make: Body['make'];
  readonly formedAu: number;
  readonly preEjectionAu: number;
  readonly massKg: number;
  readonly radiusM: number;
  readonly ejectedAtMyr: number;
  readonly escapeSpeedKmPerS: number;
  readonly stateAtMoment: 'growing' | 'scattering' | 'ejected';
  readonly currentDistanceAu: number;
  readonly orbitBeforeEjection: Orbit;
}

export interface EvolvedBelt {
  readonly belt: Belt;
  readonly ageSinceDispersalMyr: number;
  readonly grindingTimescaleMyr: number;
  readonly initialMassKg: number;
  readonly currentMassKg: number;
  readonly dustMassKg: number;
  readonly opticalDepth: number;
  readonly temperatureK: number;
  readonly beltsRow: readonly number[];
}

export type FormationEventKind =
  | 'core-collapse'
  | 'disc-birth'
  | 'pebble-isolation'
  | 'gas-runaway'
  | 'migration'
  | 'resonance-break'
  | 'world-ejected'
  | 'impact-moon'
  | 'impact-tilt'
  | 'impact-mantle'
  | 'ring-formed'
  | 'late-rain'
  | 'disc-dispersed';

export interface FormationEvent {
  readonly id: string;
  readonly kind: FormationEventKind;
  readonly label: string;
  readonly targetId: string;
  readonly ageMyr: number;
  readonly startMoment: Moment;
  readonly peakMoment: Moment;
  readonly endMoment: Moment;
  readonly strength: number;
  readonly strengthUnit: string;
  readonly significance: number;
  readonly summary: string;
  readonly inputs: Readonly<Record<string, number>>;
}

export interface HistoryEpoch {
  readonly stage: BirthStage;
  readonly label: string;
  readonly ageMyr: number;
  readonly moment: Moment;
  readonly summary: string;
}

export type RingCause = 'broken-moon' | 'caught-comet' | 'moon-jets' | 'primordial-roche';

export interface RingResonanceFeature {
  readonly kind: 'gap' | 'density-wave' | 'bending-wave';
  readonly moonId: string;
  readonly resonance: string;
  readonly radiusM: number;
  readonly widthM: number;
  readonly amplitude: number;
  readonly wavelengthScaleM2: number;
}

export interface RingOriginRecord {
  readonly hostBodyId: string;
  readonly cause: RingCause;
  readonly ageMyr: number;
  readonly lifetimeMyr: number;
  readonly massKg: number;
  readonly innerM: number;
  readonly outerM: number;
  readonly opticalDepth: number;
  readonly matter: {
    readonly waterIceShare: number;
    readonly silicateRockShare: number;
    readonly organicSootShare: number;
  };
  readonly features: readonly RingResonanceFeature[];
  readonly spokes: {
    readonly active: boolean;
    readonly corotationRadiusM: number;
    readonly sunElevationRad: number;
    readonly strengthShare: number;
  };
  readonly tilt: {
    readonly plane: 'equator' | 'laplace' | 'free';
    readonly laplaceRadiusM: number;
    readonly inclinationDeg: number;
    readonly nodeDeg: number;
    readonly way: 1 | -1;
  };
}

export interface DoublePlanetEvaluation {
  readonly separationM: number;
  readonly rocheLimitM: number;
  readonly hillRadiusM: number;
  readonly stableOuterM: number;
  readonly mutualDayS: number;
  readonly mutualDayHours: number;
  readonly primarySkyDiameterDeg: number;
  readonly secondarySkyDiameterDeg: number;
  readonly lockingTimeMyr: number;
  readonly stellarTideLifetimeGyr: number;
  readonly maxEclipseDurationS: number;
  readonly meanEclipseLossShare: number;
  readonly partnerReflectedFluxWm2: number;
  readonly permanentTidalBulgeM: number;
  readonly postLockTidalHeatWm2: number;
  readonly dynamicallyStable: boolean;
  readonly primaryHabitable: boolean;
  readonly secondaryHabitable: boolean;
  readonly bothHabitable: boolean;
  readonly worksInBinaryStar: boolean;
  readonly binaryStarNote: string;
}

export interface WorldPairRecord {
  readonly pairId: string;
  readonly primaryId: string;
  readonly secondaryId: string;
  readonly hostId: string;
  readonly barycentrePositionM: Vector3;
  readonly primaryOffsetFromBarycentreM: Vector3;
  readonly secondaryOffsetFromBarycentreM: Vector3;
  readonly primaryPositionM: Vector3;
  readonly secondaryPositionM: Vector3;
  readonly primaryToSecondaryUnit: Vector3;
  readonly evaluation: DoublePlanetEvaluation;
}

export interface NestedWorldPairFrames {
  readonly pairId: string;
  readonly barycentreFrame: Frame;
  readonly primaryFrame: Frame;
  readonly secondaryFrame: Frame;
}

export interface LivingMoonRecord {
  readonly moonId: string;
  readonly hostPlanetId: string;
  readonly make: Body['make'];
  readonly airPressurePa: number;
  readonly surfaceWarmthK: number;
  readonly tidalHeatWm2: number;
  readonly hostReflectedAndThermalWm2: number;
  readonly seasonalSwingK: number;
  readonly seasonPhase: number;
  readonly currentSeasonWarmthK: number;
  readonly eclipsedNow: boolean;
  readonly dailyEclipseShare: number;
  readonly surfaceSea: boolean;
  readonly subsurfaceOcean: boolean;
  readonly iceShellThicknessM: number;
  readonly habitableSurface: boolean;
  readonly habitableOcean: boolean;
  readonly mix: NonNullable<Body['mix']>;
}

export interface TrojanWorldRecord {
  readonly id: string;
  readonly name: string;
  readonly point: 'L4' | 'L5';
  readonly leaderPlanetId: string;
  readonly hostId: string;
  readonly massKg: number;
  readonly radiusM: number;
  readonly make: Body['make'];
  readonly librationAmplitudeRad: number;
  readonly phaseOffsetRad: number;
  readonly positionM: Vector3;
  readonly body: Body;
}

export interface DeadSunWorldRecord {
  readonly bodyId: string;
  readonly hostStarId: string;
  readonly remnantKind: 'white dwarf' | 'neutron star' | 'black hole';
  readonly origin: 'adiabatic-survivor' | 'fallback-disc';
  readonly preDeathOrbitAu: number;
  readonly currentOrbitAu: number;
  readonly massKg: number;
  readonly make: Body['make'];
}

export interface DrifterWorldRecord {
  readonly address: string;
  readonly galaxy: Address;
  readonly cell: StarPlace;
  readonly atGalaxyUnits: Vector3;
  readonly seed: number;
  readonly origin: 'planet-scattering' | 'binary-ejection' | 'post-main-sequence' | 'sub-brown-dwarf';
  readonly ageGyr: number;
  readonly massKg: number;
  readonly radiusM: number;
  readonly internalHeatWm2: number;
  readonly hydrogenPressurePa: number;
  readonly surfaceTemperatureK: number;
  readonly darkLiquidOcean: boolean;
  readonly subsurfaceIceOcean: boolean;
  readonly primary: Body;
  readonly moons: readonly Body[];
}

export interface CompanySummary {
  readonly worldPairs: readonly WorldPairRecord[];
  readonly moons: readonly LivingMoonRecord[];
  readonly trojans: readonly TrojanWorldRecord[];
  readonly deadSunWorlds: readonly DeadSunWorldRecord[];
  readonly drifter: DrifterWorldRecord | null;
}

export interface MassLedger {
  readonly initialCloudKg: number;
  readonly starsKg: number;
  readonly envelopeKg: number;
  readonly discGasKg: number;
  readonly discDustKg: number;
  readonly boundWorldsKg: number;
  readonly beltsAndRingsKg: number;
  readonly ejectedWorldsKg: number;
  readonly windAndEvaporationLostKg: number;
  readonly totalAccountedKg: number;
}

export interface RadialBand {
  readonly index: number;
  readonly innerAu: number;
  readonly outerAu: number;
  readonly dustMassKg: number;
  readonly gasMassKg: number;
  readonly opticalDepth: number;
  readonly temperatureK: number;
  readonly scatteredWatts: number;
  readonly thermalWatts: number;
  readonly dominantSpecies: Condensate;
  readonly maxGrainMm: number;
}

export interface ResolvedSectorPiece {
  readonly bandIndex: number;
  readonly sectorIndex: number;
  readonly radiusAu: number;
  readonly radialWidthAu: number;
  readonly azimuthRad: number;
  readonly arcRad: number;
  readonly dustMassKg: number;
  readonly gasMassKg: number;
  readonly scatteredWatts: number;
  readonly thermalWatts: number;
  readonly largestBodyRadiusM: number;
}

export interface DiscBeltLevelBundle {
  readonly id: string;
  readonly kind: 'disc' | 'belt';
  readonly hostId: string;
  readonly chosenLevel: 'glow' | 'bands' | 'pieces';
  readonly fineBlendShare: number;
  readonly glow: {
    readonly totalDustMassKg: number;
    readonly totalGasMassKg: number;
    readonly scatteredWatts: number;
    readonly thermalWatts: number;
    readonly effectiveTemperatureK: number;
    readonly meanOpticalDepth: number;
    readonly outerRadiusAu: number;
  };
  readonly bands: readonly RadialBand[];
  readonly pieces: readonly ResolvedSectorPiece[];
}

export interface SystemAtMoment {
  readonly address: string;
  readonly moment: Moment;
  readonly birthMoment: Moment;
  readonly ageMyr: number;
  readonly settledAgeMyr: number;
  readonly stage: BirthStage;
  readonly system: StarSystem;
  readonly matureSystem: StarSystem;
  readonly cloud: CloudCoreState;
  readonly discs: readonly HostDiscState[];
  readonly embryos: readonly GrowingWorld[];
  readonly thrownOut: readonly ThrownOutWorld[];
  readonly debrisBelts: readonly EvolvedBelt[];
  readonly events: readonly FormationEvent[];
  readonly rings: readonly RingOriginRecord[];
  readonly company: CompanySummary;
  readonly ledger: MassLedger;
  readonly levels: readonly DiscBeltLevelBundle[];
}
