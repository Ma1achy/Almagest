import type { Settings as UniverseSettings } from '../../universe/common';
import type { FirstLightObs } from '../../kinds/early/background/settings';
import type { WebObs } from '../../kinds/early/web/view';
import type { CameraState } from '../../core/camera/state';
import type { LookId } from '../../engine/camera/graph/looks';

import {
  RADIATIVE_SPLAT_3D_FLOATS, SHIFT_FLAGS, SplatFlags, SplatEmitterFamily, withClassId, withComponent, withProvenance,
  withLevel, withArchetype, withFamily, withFrame,
} from '../../generated/abi.gen';

import type { DarkObs } from '../../engine/camera/observe/dark-matter-look';
import type { NumbersObs } from '../../engine/camera/observe/numbers/read';
import type { SenseObs } from '../../engine/camera/senses/sense';
export * from '../../generated/abi.gen';

export const VolumeKind = { STELLAR: 6, CLUSTER: 7 } as const;

export function packSplatFlags(opts: {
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
  if (opts.isDustEmission) f |= SplatFlags.IS_DUST_EMISSION;
  if (opts.isForegroundStar) f |= SplatFlags.IS_FOREGROUND_STAR;
  if (opts.isDustExtinction) f |= SplatFlags.IS_DUST_EXTINCTION;
  let m = withLevel(f << SHIFT_FLAGS, lvl);
  m = withArchetype(m, opts.archetype ?? 0);
  m = withFamily(m, opts.emitterFamily ?? (opts.isDustEmission ? SplatEmitterFamily.DL07 : SplatEmitterFamily.CONTINUUM));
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

/**
 * GPU shader inspection modes:
 * 0 = Photometric Radiative Composite (+ Lensing & Deep Field)
 * 1 = 3D Dust Optical Depth tau_V Heatmap (Inferno)
 * 2 = 3D Foreground Transmittance T_fg RGB Map
 * 3 = Multi-Scale Hierarchy / Octree Cell Level False-Colour
 * 4 = Compositional Archetype & Component ID False-Colour
 * 5 = Tile Primitive Overdraw Heatmap (Turbo)
 * 6 = Pure 3D Volumetric Dust/Gas In-Scattering & Crepuscular God-Ray Field
 */
export type ShaderDebugMode = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export type OctreeChannel = 'dust' | 'gas' | 'ionised' | 'stars' | 'whole';

export interface FieldChoice {
  layout: 'side' | 'height';
  list: readonly { id: string; name: string; unit: string; shape: string; why?: string }[];
  pointer?: [number, number];
}
export interface DebugOverlayConfig {
  fields?: FieldChoice;
  system?: string;
  items?: boolean;
  shaderDebugMode: ShaderDebugMode;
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
  /**
   * The Sun's neighbourhood (0..1): the Local Bubble cavity around the Sun
   * (makers/galaxy/subsystems/local-ism.ts). The Milky Way scene sets 1.
   */
  localIsm?: number;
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
  nuclearBar?: number;
  gasFraction?: number;
  alfvenMach?: number;
  drivingB?: number;
  lookbackGyr?: number;
  stellarTimeMyr?: number;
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

  /** Boxy/peanut X-shaped pseudobulge strength in [0, 1] (bar buckling). */
  bpPseudobulge?: number;
  /** Local Bubble around the Sun (0 none, 1 measured size); Milky Way only. */
  localBubble?: number;
  softHaloEdge?: boolean;
  barAgeGyr?: number;
  /** Milky Way molecular profile: CMZ, inner deficit and 4-6 kpc ring (Heyer & Dame 2015), not an exponential. */
  molecularRing?: number;
  molecularFraction?: number;
  cloudThreads?: boolean;
  /** Share of the starlight scattered by its dust that is shown, 0 to 1; left out: makers/galaxy/generator/index.ts scatteredLight. */
  scatteredLight?: number;
  starGroups?: 'placed' | 'pattern';
  regionMaker?: 'today' | 'showcase';
  generator?: import('./generator').Generator;
  /** Measured star-formation rate, Msun/yr; sets the depletion time mH2 / SFR. */
  starFormationRate?: number;
  /** Measured gas-phase 12 + log(O/H) profile: [centre, dex/kpc] (direct method); overrides the mass-metallicity relation. */
  gasOH?: readonly [number, number];
  ages?: readonly number[];
  births?: readonly import('../../universe/census/returns').BirthStep[];
  /** Outer disc 3D integral-sign S-warp amplitude in [0, 1.5] h_R. */
  warpStrength?: number;
  warpAngleDeg?: number;
  /** How far the disc departs from the even pattern of its type (makers/galaxy/physics/gas/flow/uneven.ts): 0 none, 1 like measured discs, 2 doubled. */
  uneven?: number;
  placeThick?: number; placeWarp?: number; placeWarpAngle?: number;
  /** m=1 azimuthal lopsidedness amplitude in [0, 0.7]. */
  lopsidedM1?: number;
  /** TNG50 kinetic-AGN inside-out star-formation quenching radius in h_R (0 = unquenched). */
  quenchRadius?: number;
  /** Central AGN point luminosity & bipolar ionization/dust cone strength in [0, 1]. */
  agnStrength?: number;
  agnConeDeg?: number;
  /** High-z violent disc instability (VDI) giant star-forming clumpiness in [0, 1]. */
  clumpVdi?: number;
  /** Phase-wrapped apocentre tidal shells (Pop+18) strength in [0, 1]. */
  tidalShells?: number;
  /** 3D Rosetta minor-merger stellar stream strength in [0, 1]. */
  streamStrength?: number;
  mergerSep?: number;
  mergerAngleDeg?: number;
  /** Companion-to-primary mass ratio in [0.1, 1.0]. */
  mergerMassRatio?: number;
  /** Expanding collisional ring (Cartwheel) strength in [0, 1]. */
  collisionalRing?: number;
  encounterMyr?: number;
  /** Orthogonal polar-ring gas/stellar disc (Smirnov+23) strength in [0, 1]. */
  polarRing?: number;
  polarTiltDeg?: number;
  /** ICM ram-pressure stripping ("Jellyfish", Yun+19) wake strength in [0, 1]. */
  ramPressure?: number;
  ramAngleDeg?: number;
  /** Intracluster light (ICL) cD envelope + globular cluster swarm strength in [0, 1]. */
  gcSwarm?: number;

  winding?: 1 | -1;
  /** Azimuthal & per-arm structural variation amplitude in [0, 1]. */
  vary?: number;
  prolate?: boolean;
  isophoteTwistDeg?: number;
  /** Core-Sérsic break suppression in [0, 0.8] for core-scoured cD ellipticals. */
  coreBreak?: number;
  /** Collimated relativistic synchrotron radio/optical jet strength in [0, 1] (M87 / Her A). */
  jetStrength?: number;
  jetTiltDeg?: number;
  /** Phase-wrapped radial-infall shell age t_shell in [20, 140] (controls rung spacing & count). */
  shellTime?: number;
  /** Major-axis alignment of phase-wrapped shell cones (deg). */
  shellAxisDeg?: number;
  streamCount?: number;
  /** Outer asymmetric swept tidal tail strength in [0, 1]. */
  outerTail?: number;
  /** Pure noise-clump irregular galaxy mode in [0, 1]. */
  irregularMode?: number;

  // --- Dynamical Two-Galaxy KDK Merger Physics (ported from Rosse src/sim/merger.ts) ---
  mergerActive?: boolean;
  groupMembers?: number;
  /** Myr since the group was set going, 0 to 3000. */
  groupTimeMyr?: number;
  placements?: { centre: [number, number, number]; angleDeg: number; scale: number;   redshiftZ?: number }[];
  /** Dynamical merger stage in [-1.5, 6.0] (-1 = first approach, 0.9 = parallel tails, 2.6 = Long Tails, 4.5 = Coalescing). */
  mStage?: number;
  /** Interactive timeline playback scrub coordinate in [0, 30] (modulates orbital evolution / quasar delay). */
  mTime?: number;
  /** Pericentre separation in h_R [0.5, 3.0]. */
  mPeri?: number;
  /** Spin-orbit angle of primary disc (deg, 0..180: <90 prograde long tails, >90 retrograde). */
  mSpin1?: number;
  /** Spin-orbit angle of companion disc (deg, 0..180). */
  mSpin2?: number;
  /** Mutual inclination tilt between companion orbital/disc plane and primary (deg, 0..90). */
  mTilt?: number;
  /** Orbital eccentricity [0.75, 1.25] (1.0 = parabolic, >1 = hyperbolic polar collision). */
  mEcc?: number;
  /** Chandrasekhar dynamical friction strength [0.0, 1.0]. */
  mFriction?: number;
  mType1?: MergerGalaxyType;
  mType2?: MergerGalaxyType;
  mArms1?: number;
  mArms2?: number;
  mBar1?: number;
  mBar2?: number;
  mNode1Deg?: number;
  mNode2Deg?: number;

  /** Nearby 3D dwarf satellite companion density in [0, 1] (spawns 1..3 dwarf satellites at 4..9 h_R). */
  companions?: number;
  subjectMode?: SubjectMode;
  /** Lone star subject brightness in [0, 1]. */
  starSubjectBright?: number;
}

export interface WorldMapObs { id: string; over?: string[]; at?: number }
export interface ObsState extends UniverseSettings, DarkObs, NumbersObs, FirstLightObs, WebObs, SenseObs {
  worldMap?: WorldMapObs;
  surveyPreset: SurveyPresetId;
  bandIds: [string, string, string];
  bandPalette?: import('../../engine/camera/observe/band-colours').BandColour[];
  bandWavelengthsUm: [number, number, number];
  bandWidths?: [number | null, number | null, number | null];
  bandWhiteK?: number;
  bandTint?: [number, number, number];
  bandLabels: [string, string, string];
  distanceMpc: number;
  redshiftZ: number;
  enableDust: boolean;
  presentMode: 0 | 1 | 2;
  viewSurveyMode?: ViewSurveyModeId;
  telescopeOptics?: ModeATelescopeOpticsId;
  provenanceFilter: -1 | 0 | 1 | 2;
  dustShafts?: number;
  displayGainMult?: number;
  exposeForGalaxy?: boolean;
    lookChosen?: boolean;
  ownCamera?: string;
  exposureGlide?: boolean; meterByArea?: boolean; farWings?: boolean;
  hazeShadows?: boolean; litExposure?: boolean; litFilm?: boolean;
  halphaNarrowbandWeight?: number;
  shaderDebugMode?: ShaderDebugMode;

  // --- Stage S0 v3 Cosmological Deep Field & Keeton (2001) Lensing ---
  enableDeepField?: boolean; skyBudgetBytes?: number; skyBudgetMs?: number;
  universeSeed?: number;
  universeAt?: string;
  farSky?: boolean;
  enableForegroundStars?: boolean;
  spikeMode?: DiffractionSpikeMode;

  enableLensing?: boolean;
  /** Einstein radius theta_E in galaxy angular units (h_R equivalent on sky, 0..3.5). */
  einsteinRadius?: number;
  /** Lens projected minor-to-major axis ratio q_L in [0.2, 0.999]. */
  lensAxisRatioQ?: number;
  /** Non-singular isothermal core radius s_c in [0.0, 0.8]. */
  lensCoreRadius?: number;
  lensPaDeg?: number;
  /** External tidal shear magnitude gamma_ext in [0.0, 0.35]. */
  shearGamma?: number;
  shearPhiDeg?: number;
  enableLensedSource?: boolean;
  sourceOffsetX?: number;
  sourceOffsetY?: number;
  sourceScale?: number;
  sourceRedshiftZ?: number;
  lensMode?: StrongLensMode;
  lensedDrawing?: boolean;
  lensLock?: boolean;
  /** Foreground Milky Way Integrated Flux Nebula (IFN) galactic dust cirrus intensity in [0, 1.5] (default 0.15). */
  cirrusStrength?: number;
  artefactMode?: ArtefactOverlayMode;
  /** Vertical CCD saturation bleed column intensity on extreme bright stars in [0, 1]. */
  ccdBleed?: number;
  pressProcessing?: boolean;
  pressShoulder?: number;
  pressDetail?: number;
  pressSaturation?: number;
  luptonQ?: number;

  /** Tier-A 3D dust/PDR forward Mie + reflection-nebula in-scattering strength in [0, 2.5] (default 1.0). */
  volumetricScattering?: number;
  /** Wrenninge 3-octave multiple-scattering internal cloud glow multiplier in [0.2, 1.6] (default 1.0). */
  multiScatterBoost?: number;

  filmDevice?: import('../../engine/film/device').FilmId | 'telescope';
  directRadiance?: boolean;
  surveyReplay?: boolean;
  surveyStretch?: boolean;
  exposureProgram?: 'Auto'|'P'|'Av'|'Tv'|'M';
  flash?: 'auto' | 'on' | 'slow';
  torch?: import('../../core/light/torch').Torch;
  iso?: number;
  filmProgram?: 'Av'|'Tv'|'P'|'Auto';
  filmIndex?: number;
  filmSeconds?: number;
  filmAperture?: number;
  filmAutomatic?: boolean;
  filmTracking?: boolean;
  filmHandHeld?: boolean;
  filmCrop?: number;
  filmSkyMag?: number;
  filmTemperatureC?: number;
  filmDevelopmentMin?: number;
  filmLeak?: number;
  filmLeakStyle?: string;
  filmAgeYears?: number;
  filmStorageC?: number;
  filmDefects?: Partial<Record<import('../../engine/film/parameters').Defect, number>>;
  filmPullSpeed?: number;
  filmShield?: number;
  filmPocket?: boolean;
  filmSpread?: number;
  filmPresentation?: 'image' | 'print' | 'table';
  filmFrameEdition?: string;
  filmDoseMRPerYear?: number;
  filmDust?: number;
  filmHair?: number;
  filmScratches?: number;
  filmLightPiping?: number;
  filmBackingFog?: number;
  filmPressureMarks?: number;
  filmFrameNumber?: number;
  filmExposureIndex?: number;
  filmGrainPerExposure?: boolean;
  rotatorDeg?: number;
  pulseFuv?: number;
  pulseNuv?: number;
  cameraPreset?: CameraPresetSelectionId;
  apertureDiameterM?: number;
  unlockOptics?: boolean;
  zoomLens?: boolean;
  focalLengthM?: number;
  exposureTimeSec?: number;
  gainEPerAdu?: number;
  stackCount?: number;
  fullWellElectrons?: number;
  readNoiseElectrons?: number;
  skyMagArcsec2?: number;
  observerLocation?: 'auto' | 'earth' | 'in_situ';
  eclipticLatitudeDeg?: number;
  freezeDetectorNoise?: boolean;
  detectorFrame?: number;
  enableSaturationBleed?: boolean;
  displayGamut?: 'srgb' | 'display-p3';
  look?: LookId;
  whiteBalance?: 'auto' | 'sunlight' | 'starlight' | 'kelvin';
  whiteKelvin?: number;
  drawn?: import('../../engine/drawn/records').DrawnSettings;
  overlays?: ('DarkMatter' | 'Numbers' | 'WorldMap' | 'Senses' | 'Drawing')[];
  showAtRest?: boolean;
  tonemapMode?: 'cinematic_asinh' | 'lupton_asinh' | 'filmic_aces';
  autoExposure?: boolean;
  meteringMode?: 'matrix' | 'centre' | 'spot' | 'highlight';
  preferHdrDisplay?: boolean;
  displayHeadroom?: number;
  /** Optional camera-velocity flight motion blur strength in [0, 1] (off = 0 by default). */
  motionBlurStrength?: number;
}

export interface PersistentGalaxyState {
  whole?: 1;
  version:
    | 'galaxy-jepa-s0-v2'
    | 'galaxy-jepa-s0-v3'
    | 'galaxy-jepa-s0-v4'
    | 'galaxy-jepa-s0-v5';
  params: ProceduralGalaxyParams;
  camera: CameraState;
  obs: ObsState;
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
    throw new RangeError('Invalid extended splat flags');
  }
  return withProvenance(withComponent(withClassId(flags << SHIFT_FLAGS, clsId), component), provenance);
}

export function copySplatRecords(dst: Float32Array, start: number, src: Float32Array, count: number): void {
  const n = count * RADIATIVE_SPLAT_3D_FLOATS;
  if (!Number.isInteger(count) || count < 0 || n > src.length) throw new RangeError('Invalid splat count');
  new Uint32Array(dst.buffer, dst.byteOffset, dst.length).set(
    new Uint32Array(src.buffer, src.byteOffset, n), start * RADIATIVE_SPLAT_3D_FLOATS,
  );
}
