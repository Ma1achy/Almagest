import type { Fraction, SolarMassesPerYear } from './laws/types';
import { broken } from '../../../core/result';
import {
  STELLAR_POINT_FLOATS, SHIFT_FLAGS, SourceFlags, SourceSpectrum, withClassId, withComponent, withProvenance,
  withLevel, withArchetype, withFamily, withFrame,
} from '../../../generated/abi.gen';

export * from '../../../generated/abi.gen';

type DiscScales0To1_5 = number;
type Variation0To2 = number;
type Amplitude0To0_7 = number;
type MassRatio0_1To1 = number;
type Suppression0To0_8 = number;
type ShellAge20To140 = number;
type Megayears0To3000 = number;
type StageMinus1_5To6 = number;
type Time0To30 = number;
type DiscScales0_5To3 = number;
type Degrees0To180 = number;
type Degrees0To90 = number;
type Eccentricity0_75To1_25 = number;
type DiscScaleLengths = number;

export const VolumeKind = { STELLAR: 6, CLUSTER: 7 } as const;

export function packSourceFlags(opts: {
  isDustEmission?: boolean;
  isForegroundStar?: boolean;
  isDustExtinction?: boolean;
  hierarchyLevel?: number;
  frameId?: number;
  emitterFamily?: number;
  archetype?: number;
}): number {
  let f = 0;
  const lvl = opts.hierarchyLevel ?? 0;
  if (opts.isDustEmission) f |= SourceFlags.IS_DUST_EMISSION;
  if (opts.isForegroundStar) f |= SourceFlags.IS_FOREGROUND_STAR;
  if (opts.isDustExtinction) f |= SourceFlags.IS_DUST_EXTINCTION;
  let m = withLevel(f << SHIFT_FLAGS, lvl);
  m = withArchetype(m, opts.archetype ?? 0);
  m = withFamily(m, opts.emitterFamily ?? (opts.isDustEmission ? SourceSpectrum.DL07 : SourceSpectrum.CONTINUUM));
  return withFrame(m, opts.frameId ?? 0) >>> SHIFT_FLAGS;
}

import type { SurveyPresetId } from './spectrum/instrument-ids.gen';
import type { QualityTierId } from './quality-tiers';
export type { SurveyPresetId, QualityTierId };

export type DiffractionSpikeMode =
  | 'jwst_6plus2'
  | 'hst_4vane'
  | 'roman_6vane'
  | 'euclid_6vane'
  | 'ground_moffat'
  | 'clean';

export type MergerGalaxyType = 'spiral' | 'lenticular' | 'elliptical';
export type SubjectMode = 'galaxy' | 'star' | 'artefact';
export type ArtefactOverlayMode = 'none' | 'trail' | 'ghost' | 'cosmic';
export type StrongLensMode = 'single' | 'quasar_cross' | 'cluster' | 'double_ring';
export type ViewSurveyModeId =
  | 'mode_a'
  | 'sdss'
  | 'decals'
  | 'hst'
  | 'jwst'
  | 'euclid'
  | 'roman'
  | 'galex';

export type ModeATelescopeOpticsId = 'off' | 'hst' | 'jwst' | 'roman';

export type CameraPresetSelectionId = import('./spectrum/instrument-ids.gen').PhysicalCameraPresetId;

import type { FieldChoice, OctreeChannel, ShaderDebugMode } from '../../../core/plugs/views';
export type { FieldChoice, OctreeChannel, ShaderDebugMode };
export interface DebugOverlayConfig {
  fields?: FieldChoice;
  system?: string;
  markView?: import('../../../core/plugs/views').MarkView;
  overlays?: readonly import('../../../core/plugs/views').MarkOverlay[];
  items?: boolean;
  showAxesAndDustBox: boolean;
  showOctree: boolean;
  fillCells?: boolean;
  octreeChannel: OctreeChannel;
  hideGalaxies?: boolean;
  allFar?: boolean;
  showCriticalCaustics?: boolean;
}

export interface ProceduralGalaxyParams {
  haloModel?: 'hernquist' | 'contracted';
  kpcPerUnit?: number;
  localIsm?: Fraction;
  flows?: import('./flow-spec').FlowSpec[];
  jets?: number;
  study?: string;
  seed: number;
  nStellar: number;
  nDustEmit: number;
  nFgStars: number;
  bulge: number;
  bulgeSize: number;
  bulgeFlat: number;
  sersicN: number;
  thick: number;
  halo: number;
  outerRing?: number;
  nuclearRing?: number;
  gasFraction?: number;
  alfvenMach?: number;
  drivingB?: number;
  lookbackGyr?: number;
  stellarTimeMyr?: number;
  catalogueClock?: true;
  tidalProgenitor?: boolean;
  discBreak?: number;
  discBreakRadius?: number;
  stellarMixing?: number;
  arms: number;
  pitchDeg: number;
  pitchOffsetDeg?: number;
  armStrength: number;
  armWidth: number;
  flocc: number;
  bar: number;
  barLen: number;
  barWidth?: number;
  barFraction?: number;
  barAngleDeg: number;
  ring: number;
  ringR: number;
  nRings: number;
  dust: number;
  knots: number;
  intrinsicLum1e6LsunR: number;
  scaffoldOnly: boolean;
  unrestricted: boolean;

  qualityTier?: QualityTierId;
  enableDiffuseStellar?: boolean;
  enableFractalDust?: boolean;
  enableHiiNebulae?: boolean;
  smallNebulae?: boolean;
  craftedGas?: boolean;
  gatheredClouds?: boolean;
  regionHistory?: boolean;
  liveEddies?: boolean;
  enableStarClusters?: boolean;
  enableCameraStars?: boolean;
  enablePopulationStars?: boolean;
  solarNeighbourhood?: boolean;

  bpPseudobulge?: Fraction;
  localBubble?: Fraction;
  softHaloEdge?: boolean;
  barAgeGyr?: number;
  // source: Heyer & Dame 2015, Milky Way CMZ, inner deficit and 4–6 kpc ring.
  molecularRing?: number;
  molecularFraction?: number;
  cloudThreads?: boolean;
  scatteredLight?: Fraction;
  starGroups?: 'placed' | 'pattern';
  regionMaker?: 'today' | 'showcase';
  generator?: import('./generator').Generator;
  starFormationRate?: SolarMassesPerYear;
  gasOH?: readonly [centre: number, dexPerKpc: number];
  ages?: readonly number[];
  births?: readonly import('../../../universe/census/returns').BirthStep[];
  warpStrength?: DiscScales0To1_5;
  warpAngleDeg?: number;
  uneven?: Variation0To2;
  // source: backup/asymmetry, the share of `uneven` that bends and forks the arms, weighs one side and moves the centre; 1 where nothing is said
  askew?: Fraction;
  placeThick?: number; placeWarp?: number; placeWarpAngle?: number;
  lopsidedM1?: Amplitude0To0_7;
  // source: TNG50 inside-out kinetic AGN quenching.
  quenchRadius?: DiscScaleLengths;
  agnStrength?: Fraction;
  clumpVdi?: Fraction;
  // source: Pop+18 phase-wrapped tidal shells.
  tidalShells?: Fraction;
  streamStrength?: Fraction;
  mergerSep?: number;
  mergerAngleDeg?: number;
  mergerMassRatio?: MassRatio0_1To1;
  // source: Cartwheel expanding collisional ring.
  collisionalRing?: Fraction;
  encounterMyr?: number;
  // source: Smirnov+23 orthogonal polar ring.
  polarRing?: Fraction;
  polarTiltDeg?: number;
  // source: Yun+19 ram-pressure wake.
  ramPressure?: Fraction;
  ramAngleDeg?: number;
  gcSwarm?: Fraction;

  winding?: 1 | -1;
  vary?: Fraction;
  prolate?: boolean;
  isophoteTwistDeg?: number;
  coreBreak?: Suppression0To0_8;
  // source: M87 and Her A synchrotron jets.
  jetStrength?: Fraction;
  jetTiltDeg?: number;
  shellTime?: ShellAge20To140;
  shellAxisDeg?: number;
  streamCount?: number;
  outerTail?: Fraction;
  irregularMode?: Fraction;

  // --- Dynamical Two-Galaxy KDK Merger Physics (ported from Rosse src/sim/merger.ts) ---
  mergerActive?: boolean;
  groupMembers?: number;
  groupTimeMyr?: Megayears0To3000;
  placements?: { centre: [number, number, number]; angleDeg: number; scale: number;   redshiftZ?: number }[];
  mStage?: StageMinus1_5To6;
  mTime?: Time0To30;
  mPeri?: DiscScales0_5To3;
  mSpin1?: Degrees0To180;
  mSpin2?: Degrees0To180;
  mTilt?: Degrees0To90;
  mEcc?: Eccentricity0_75To1_25;
  // source: Chandrasekhar dynamical friction.
  mFriction?: Fraction;
  mType1?: MergerGalaxyType;
  mType2?: MergerGalaxyType;
  mArms1?: number;
  mArms2?: number;
  mBar1?: number;
  mBar2?: number;
  mNode1Deg?: number;
  mNode2Deg?: number;

  companions?: Fraction;
  subjectMode?: SubjectMode;
  starSubjectBright?: Fraction;
}

const _CONV_BUF = new ArrayBuffer(4);
const _CONV_F32 = new Float32Array(_CONV_BUF);
const _CONV_U32 = new Uint32Array(_CONV_BUF);

export function f32ToF16Bits(val: number): number {
  _CONV_F32[0] = val;
  const x = _CONV_U32[0] ?? 0;
  const sign = (x >>> 16) & 0x8000;
  const exp32 = (x >>> 23) & 0xff;
  const exp = exp32 - 127 + 15;
  const mant = x & 0x7fffff;
  if (exp32 === 255) return sign | (mant ? 0x7e00 : 0x7c00);
  if (exp >= 31) return sign | 0x7c00;
  if (exp < -10) return sign;
  if (exp <= 0) {
    const sig = mant | 0x800000;
    const shift = 14 - exp;
    const bias = (1 << (shift - 1)) - 1;
    return sign | ((sig + bias + ((sig >>> shift) & 1)) >>> shift);
  }
  const roundedMant = (mant + 0x0fff + ((mant >>> 13) & 1)) >>> 13;
  return sign | ((exp << 10) + roundedMant);
}

export function packHalf2x16AsU32(a: number, b: number): number {
  return (f32ToF16Bits(a) | (f32ToF16Bits(b) << 16)) >>> 0;
}

export function packHalf2x16AsF32(a: number, b: number): number {
  return u32BitsAsF32(packHalf2x16AsU32(a, b));
}

export function u32BitsAsF32(v: number): number {
  _CONV_U32[0] = v >>> 0;
  return _CONV_F32[0] ?? 0;
}

export function packPopulationBits(
  clsId: number,
  component: number,
  provenance = 0,
  flags = 0,
): number {
  if (!Number.isInteger(flags) || flags < 0 || flags > (0xffffffff >>> SHIFT_FLAGS)) {
    broken('Invalid extended source flags', RangeError);
  }
  return withProvenance(withComponent(withClassId(flags << SHIFT_FLAGS, clsId), component), provenance);
}

export function copyPointRecords(dst: Float32Array, start: number, src: Float32Array, count: number): void {
  const n = count * STELLAR_POINT_FLOATS;
  if (!Number.isInteger(count) || count < 0 || n > src.length) broken('Invalid point count', RangeError);
  new Uint32Array(dst.buffer, dst.byteOffset, dst.length).set(
    new Uint32Array(src.buffer, src.byteOffset, n), start * STELLAR_POINT_FLOATS,
  );
}
