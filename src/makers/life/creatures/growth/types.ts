import type { Fault } from '../../../../core/result';
import type { Skeleton } from '../../../shared/skeleton/index';
import type { BodyRecord, ChainRecord, JointRecord, MaterialRecord } from '../../../shared/motion/record';
import type { PartRecord, Quantity, SpeciesBody, SpeciesNeeds, Tolerance } from '../../biospheres/record';
import type { BaseBodyDesign } from './bases';
import type { Habits, Living, Shares } from '../media';

export type { PartRecord, Quantity, SpeciesBody, SpeciesNeeds, Tolerance };
export type { BodyRecord, ChainRecord, JointRecord, MaterialRecord };
export type Vec3 = readonly [number, number, number];
export type Turn3 = readonly [Vec3, Vec3, Vec3];

export interface SpeciesRecord {
  readonly id: string;
  readonly seed: number;
  readonly base: string;
  readonly kingdom: 'plant' | 'animal' | 'fungus' | 'microbe' | 'mineral';
  readonly media: Partial<Shares>;
  readonly trophic: 'autotroph' | 'herbivore' | 'omnivore' | 'carnivore' | 'filter' | 'detritivore' | 'chemotroph' | 'windtroph';
  readonly needs: SpeciesNeeds;
  readonly body: SpeciesBody;
  readonly parts: readonly PartRecord[];
  readonly builderKind?: BuilderKind;
  readonly homeKind?: HomeKind;
  readonly playerVisible?: boolean;
  readonly causes?: readonly string[];
}

export interface WorldLimitsInput {
  readonly gravityMS2: number;
  readonly airDensityKgM3: number;
  readonly pressurePa: number;
  readonly heatRatio?: number;
  readonly oxygenShare: number;
  readonly waterShare?: number;
  readonly co2Pa?: number;
  readonly temperatureK: number;
  readonly starTempK: number;
  readonly lightFluxWM2: number;
  readonly foodYieldKgKm2Yr: number;
  readonly windSpeedMS?: number;
  readonly risingMS?: number;
  readonly depthM?: number;
  readonly medium?: 'air' | 'water' | 'stone';
  readonly imaginedLife?: boolean;
}

export type BodyKind = 'animal' | 'plant' | 'builder' | 'lith';
export type BuilderKind = 'coral' | 'mat' | 'float' | 'web' | 'nest';
export type HomeKind = 'giants-air' | 'rock-world' | 'other-chemistry' | 'wild-seas' | 'wind-fed' | 'reef';

export interface BodySpeciesInput {
  readonly id: string;
  readonly seed: number;
  readonly baseId?: string;
  readonly kind?: BodyKind;
  readonly media?: Partial<Shares>;
  readonly habits?: Habits;
  readonly design?: BaseBodyDesign;
  readonly massKg: number;
  readonly heightM: number;
  readonly lengthM?: number;
  readonly canopyRadiusM?: number;
  readonly lifespanYr?: number;
  readonly trophic?: SpeciesRecord['trophic'];
  readonly parts?: readonly (string | PartRecord)[];
  readonly world?: Partial<WorldLimitsInput>;
  readonly builderKind?: BuilderKind;
  readonly homeKind?: HomeKind;
  readonly playerVisible?: boolean;
  readonly strictLimits?: boolean;
  readonly preserveOriginalExact?: boolean;
}

export type AnySpeciesInput = SpeciesRecord | BodySpeciesInput;

export interface WoundSpec {
  readonly targetJointOrBone: string;
  readonly severityShare: number;
  readonly healedShare: number;
}

export interface IndividualSpec {
  readonly id?: string;
  readonly seed: number;
  readonly birthMoment?: bigint;
  readonly lifespanYr?: number;
  readonly ageShare?: number;
  readonly sex?: 'female' | 'male' | 'hermaphrodite' | 'none';
  readonly seasonPhase?: number;
  readonly orbitalPeriodS?: number;
  readonly foodShare?: number;
  readonly wounds?: readonly WoundSpec[];
  readonly windVectorMS?: Vec3;
  readonly lightDirection?: Vec3;
  readonly slopeLean?: readonly [number, number];
  readonly crowdingShare?: number;
  readonly treeNumber?: number;
}

export interface BodyJoint extends JointRecord {
  readonly massKg: number;
  readonly strengthNm: number;
  readonly maxStressPa: number;
  readonly cause: string;
}

export interface BoneSegment {
  readonly id: string;
  readonly parentBoneId: string | null;
  readonly jointFromId: string;
  readonly jointToId: string;
  readonly startM: Vec3;
  readonly endM: Vec3;
  readonly lengthM: number;
  readonly radiusStartM: number;
  readonly radiusEndM: number;
  readonly acrossM?: number;
  readonly role: 'trunk' | 'neck' | 'head' | 'leg' | 'arm' | 'wing' | 'fin' | 'tail' | 'horn' | 'stem' | 'bough' | 'root' | 'rib' | 'digit';
  readonly safetyFactor: number;
  readonly cause: string;
}

export interface FleshMass {
  readonly id: string;
  readonly attachedJointId: string;
  readonly centerM: Vec3;
  readonly radiiM: Vec3;
  readonly massKg: number;
  readonly densityKgM3: number;
  readonly role: 'trunk' | 'muscle' | 'organ' | 'fat' | 'float-gas' | 'wood' | 'foliage' | 'shell' | 'stone';
  readonly cause: string;
}

export type CoatWord = 'fur' | 'skin' | 'scale' | 'plate' | 'shell' | 'bark' | 'chitin' | 'jelly' | 'stone' | 'wax' | 'leaf' | 'felt';
export type PatternWord = 'plain' | 'countershaded' | 'banded' | 'spotted' | 'mottled' | 'ringed' | 'veined' | 'striped';

export interface CoatSpec {
  readonly word: CoatWord;
  readonly pattern: PatternWord;
  readonly primaryRgb: Vec3;
  readonly secondaryRgb: Vec3;
  readonly roughness: number;
  readonly thicknessM: number;
  readonly gloss: number;
  readonly translucency: number;
  readonly hairDensityPerCm2: number;
  readonly pigmentNm: number;
  readonly bioluminescenceWPerSr: number;
  readonly cause: string;
}

export interface SenseOrgan {
  readonly id: string;
  readonly kind: 'eye' | 'ear' | 'nostril' | 'pit' | 'ampulla' | 'feeler' | 'lateral-line' | 'statocyst';
  readonly jointId: string;
  readonly offsetM: Vec3;
  readonly aimDir: Vec3;
  readonly apertureRadiusM: number;
  readonly peakWavelengthNm: number;
  readonly fieldOfViewRad: number;
  readonly acuityCyclesPerDeg: number;
  readonly sensitivityShare: number;
  readonly cause: string;
}

export interface VoiceOrgan {
  readonly kind: 'larynx' | 'syrinx-sac' | 'air-sac' | 'stridulation' | 'swim-bladder' | 'reed-flute' | 'silent';
  readonly jointId: string;
  readonly fundamentalHz: number;
  readonly rangeHz: readonly [number, number];
  readonly maxAcousticW: number;
  readonly breathCapacityM3: number;
  readonly tractLengthM: number;
  readonly cause: string;
}

export interface MouthOrgan {
  readonly kind: 'jaw' | 'beak-plate' | 'radula' | 'filter-comb' | 'proboscis' | 'chemo-root' | 'leaf-canopy' | 'wind-vane' | 'none';
  readonly jointId: string;
  readonly gapeWidthM: number;
  readonly biteForceN: number;
  readonly intakeAreaM2: number;
  readonly diet: SpeciesRecord['trophic'];
  readonly cause: string;
}

export interface FootOrgan {
  readonly id: string;
  readonly jointId: string;
  readonly side: -1 | 0 | 1;
  readonly pair: number;
  readonly kind: 'paw' | 'hoof' | 'claw' | 'pad' | 'fin-tip' | 'holdfast' | 'root-crown';
  readonly soleRadiusM: number;
  readonly printLengthM: number;
  readonly grip: number;
  readonly maxLoadN: number;
  readonly cause: string;
}

export interface LawNote {
  readonly law: 'bone-pull' | 'wing-air' | 'float-air' | 'breath-oxygen' | 'size-food' | 'eye-light' | 'pigment-star' | 'ontogeny';
  readonly action: 'kept' | 'mended';
  readonly before: number;
  readonly after: number;
  readonly unit: string;
  readonly cause: string;
}

export interface GrownBody extends BodyRecord {
  readonly speciesId: string;
  readonly baseId: string;
  readonly individualId: string;
  readonly kind: BodyKind;
  readonly living: Living;
  readonly builderKind?: BuilderKind;
  readonly homeKind?: HomeKind;
  readonly playerVisible: boolean;
  readonly ageShare: number;
  readonly speciesMassKg: number;
  readonly totalMassKg: number;
  readonly massScale: number;
  readonly heightM: number;
  readonly lengthM: number;
  readonly boundingRadiusM: number;
  readonly joints: readonly BodyJoint[];
  readonly bones: readonly BoneSegment[];
  readonly flesh: readonly FleshMass[];
  readonly coat: CoatSpec;
  readonly senses: readonly SenseOrgan[];
  readonly voice: VoiceOrgan;
  readonly mouth: MouthOrgan;
  readonly feet: readonly FootOrgan[];
  readonly axes: Skeleton;
  readonly lawNotes: readonly LawNote[];
  readonly causes: readonly string[];
}

export type BodyBuildFault =
  | { readonly kind: 'parked-design'; readonly designId: string; readonly reason: string }
  | { readonly kind: 'unknown-base'; readonly baseId: string }
  | { readonly kind: 'invalid-species'; readonly speciesId: string; readonly reason: string }
  | { readonly kind: 'bone-crushed'; readonly speciesId: string; readonly stressPa: number; readonly maxAllowablePa: number; readonly gravityMS2: number; readonly reason: string }
  | { readonly kind: 'air-too-thin-to-fly'; readonly speciesId: string; readonly airDensityKgM3: number; readonly massKg: number; readonly maxFlierMassKg: number; readonly reason: string }
  | { readonly kind: 'float-cannot-lift'; readonly speciesId: string; readonly liftKgM3: number; readonly minRadiusM: number; readonly reason: string }
  | { readonly kind: 'oxygen-too-low'; readonly speciesId: string; readonly oxygenPa: number; readonly requiredPa: number; readonly reason: string }
  | { readonly kind: 'chemistry-unfit'; readonly speciesId: string; readonly reason: string }
  | { readonly kind: 'food-too-scarce'; readonly speciesId: string; readonly massKg: number; readonly maxSupportedMassKg: number; readonly reason: string }
  | { readonly kind: 'starlight-absent-for-plant'; readonly speciesId: string; readonly lightFluxWM2: number; readonly reason: string }
  | { readonly kind: 'imagined-life-disabled'; readonly speciesId: string; readonly homeKind: HomeKind; readonly reason: string }
  | Fault;
