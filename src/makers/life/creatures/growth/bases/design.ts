import type { Plan as AnatomyPlan } from '../../../fauna/plans/anatomy';
import type { Habits } from '../../media';
import type {
  BodyKind,
  BuilderKind,
  CoatWord,
  FootOrgan,
  HomeKind,
  MouthOrgan,
  PatternWord,
  SpeciesRecord,
  Vec3,
  VoiceOrgan,
  WorldLimitsInput,
} from '../types';

export interface BaseSegmentSpec {
  readonly lengthM: number;
  readonly pitchDeg: number;
  readonly yawDeg: number;
  readonly radiusM: number;
  readonly acrossM?: number;
  readonly limitsRad?: readonly [Vec3, Vec3];
}

export interface BasePartSpec {
  readonly id: string;
  readonly role:
    | 'trunk' | 'neck' | 'head' | 'leg' | 'arm' | 'wing' | 'fin' | 'tail' | 'horn'
    | 'stem' | 'bough' | 'root' | 'rib' | 'ear' | 'feeler' | 'float' | 'digit';
  readonly parentPartId: string | null;
  readonly attachShare: number;
  readonly forwardOffsetM?: number;
  readonly sideOffsetM: number;
  readonly upOffsetM: number;
  readonly mirrorPair: boolean;
  readonly pairIndex: number;
  readonly ringCount: number;
  readonly sproutAgeShare: number;
  readonly segments: readonly BaseSegmentSpec[];
  readonly limitsMinRad: Vec3;
  readonly limitsMaxRad: Vec3;
  readonly footKind?: FootOrgan['kind'];
}

export type BaseSourceKind =
  | 'plans-design'
  | 'cast-body'
  | 'flora-tree'
  | 'reef-colony'
  | 'aloft-kind'
  | 'wild-sea'
  | 'wind-life'
  | 'other-chemistry'
  | 'rock-lith'
  | 'bred-generator';

export interface FleshStation {
  readonly joints: readonly [string, string];
  readonly share: number;
  readonly fromM: readonly [Vec3, Vec3];
  readonly side: Vec3;
  readonly up: Vec3;
  readonly wideM: number;
  readonly highM: number;
  readonly square: number;
}
export interface FleshStrand { readonly hide: string; readonly blendM: number; readonly slackM: number; readonly cut: boolean; readonly stations: readonly FleshStation[] }
export interface FleshEye { readonly on: string; readonly share: number; readonly roundDeg: number; readonly awayM: number; readonly radiusM: number; readonly pair: boolean }
export interface BaseFlesh { readonly cellM: number; readonly strands: readonly FleshStrand[]; readonly eye?: FleshEye; readonly long?: Readonly<Record<string, number>> }

export interface BaseBodyDesign {
  readonly id: string;
  readonly sourceKind: BaseSourceKind;
  readonly kind: BodyKind;
  readonly trophic: SpeciesRecord['trophic'];
  readonly builderKind?: BuilderKind;
  readonly homeKind?: HomeKind;
  readonly home?: Partial<WorldLimitsInput>;
  readonly playerVisible: boolean;
  readonly imagined: boolean;
  readonly referenceMassKg: number;
  readonly referenceHeightM: number;
  readonly referenceLengthM: number;
  readonly canopyRadiusM: number;
  readonly densityKgM3: number;
  readonly rootPosM: Vec3;
  readonly parts: readonly BasePartSpec[];
  readonly coatWord: CoatWord;
  readonly patternWord: PatternWord;
  readonly primaryRgb: Vec3;
  readonly secondaryRgb: Vec3;
  readonly bioluminescenceWPerSr: number;
  readonly eyeCount: number;
  readonly eyeRadiusM: number;
  readonly voiceKind: VoiceOrgan['kind'];
  readonly mouthKind: MouthOrgan['kind'];
  readonly coatRoughness: number;
  readonly habits?: Habits;
  readonly evergreen?: boolean;
  readonly leansShare?: number;
  readonly anatomyPlan?: AnatomyPlan;
  readonly flesh?: BaseFlesh;
}

export const DEFAULT_LIMITS_BY_ROLE: Readonly<Record<BasePartSpec['role'], readonly [Vec3, Vec3]>> = {
  trunk: [[-0.22, -0.25, -0.18], [0.22, 0.25, 0.18]],
  neck: [[-0.58, -0.48, -0.35], [0.58, 0.48, 0.35]],
  head: [[-0.75, -0.65, -0.52], [0.68, 0.65, 0.52]],
  leg: [[-1.05, -1.05, -0.28], [1.15, 1.15, 0.28]],
  arm: [[-1.35, -0.75, -0.65], [1.35, 0.85, 0.65]],
  wing: [[-1.05, -0.55, -0.45], [1.15, 0.55, 0.45]],
  fin: [[-0.85, -0.55, -0.45], [0.85, 0.55, 0.45]],
  tail: [[-0.68, -0.72, -0.35], [0.78, 0.72, 0.35]],
  horn: [[-0.03, -0.03, -0.03], [0.03, 0.03, 0.03]],
  stem: [[-0.12, -0.12, -0.06], [0.12, 0.12, 0.06]],
  bough: [[-0.28, -0.28, -0.16], [0.28, 0.28, 0.16]],
  root: [[-0.05, -0.05, -0.04], [0.05, 0.05, 0.04]],
  rib: [[-0.08, -0.08, -0.05], [0.08, 0.08, 0.05]],
  ear: [[-0.85, -0.85, -0.95], [0.85, 0.85, 0.95]],
  feeler: [[-1.1, -1.1, -0.75], [1.1, 1.1, 0.75]],
  float: [[-0.18, -0.18, -0.12], [0.18, 0.18, 0.12]],
  digit: [[-0.6, -0.35, -0.2], [0.6, 0.35, 0.2]],
};

export const WING_CHORD = 0.25;
