import type { mergerInputs } from './inputs';
import type { initialOrbit } from './dynamics/orbit';
import type { traceCores } from './cores';
import type { seedTracers } from './tracers';
import type { Fraction } from '../../laws/types';
import type { MergerGalaxyType } from '../../types';

export interface MergerGalFrame {
  type: MergerGalaxyType;
  mass: number;
  bulgeFrac: number;
  aBulge: number;
  aDisc: number;
  bDisc: number;
  mHalo: number;
  aHalo: number;
  soft: number;
  rd: number;
  rmax: number;
  arms: number;
  bar: boolean;
  spinDeg: number;
  nodeDeg: number;
  cosSpinOrbit: number;
  n: [number, number, number];
  e1: [number, number, number];
  e2: [number, number, number];
}

export interface MergerProgenitorInputs {
  type: MergerGalaxyType;
  mass: number;
  arms: number;
  bar: Fraction;
}

export interface MergerFlowLattice {
  gal: 0 | 1;
  nR: number;
  nPhi: number;
  refR: Float64Array;
  refPhase: Float64Array;
  refZ: Float64Array;
  disp: Float32Array;
  stretch: Float32Array;
  // source: Material element azimuth θ + ψ − reference phase.
  psi: Float64Array;
  // source: Phase mixing over about 1.5 local orbital periods.
  relax?: Float32Array;
}

export interface EvaluatedMergerState {
  core0: [number, number, number];
  core1: [number, number, number];
  coreSim: [[number, number, number], [number, number, number]];
  unframedBarycentre: [number, number, number];
  orbitNormal: [number, number, number];
  sep: number;
  unframedSep: number;
  scaleFactor: number;
  frameCentre: [number, number, number];
  gals: [MergerGalFrame, MergerGalFrame];
  flows: [MergerFlowLattice | null, MergerFlowLattice | null];
  jacobiR: [number, number];
  // source: Ellison 2008/2013 (cap [1, 3.5])
  sfrEnhancement: number;
  shockDissipation: number;
  gasFraction: number;
  starburstGain: number;
  timeSincePericentre: number;
  presetTimeSincePericentre: number;
  periRadii: number[];
  apoRadii: number[];
  timeSinceCoalescence: number;
  /**
   * Unit direction (simulation frame) of the secondary's final radial plunge onto the primary.
   * Stars released on radial orbits along it phase-wrap into interleaved shells (Quinn 1984).
   */
  plungeAxis: [number, number, number];
  remnantVc: Float64Array;
  remnantR: Float64Array;
}

export interface MergerEvalOptions {
  isolate?: boolean;
}
export interface GalSheetMeta {
  gal: 0 | 1;
  offset: number;
  nR: number;
  nPhi: number;
  rInit: Float64Array;
  refBase: number;
}

export interface GalGasMeta {
  gal: 0 | 1;
  offset: number;
  nR: number;
  nPhi: number;
}

export interface CachedMergerSim {
  nTracers: number;
  nStellar: number;
  sheetsMeta: GalSheetMeta[];
  nRefRings: number;
  nSnapsChosen: number;
  nSnapsFuture: number;
  coreSnaps: Float32Array;
  posSnaps: Float32Array;
  refSnaps: Float64Array;
  shockSnaps: Float32Array;
  gasSnaps: Float32Array;
  psiSnaps: Float64Array;
  relaxSnaps: Float32Array;
  recorded: number;
  advanceTo: (snap: number, budgetMs?: number) => void;
  snapSteps: Int32Array;
  firstPeriStep: number;
  gals: [MergerGalFrame, MergerGalFrame];
  orbitNormal: [number, number, number];
  frameCentre: [number, number, number];
  frameScale: number;
  periRadii: number[];
  apoRadii: number[];
  coalescedStep: number;
  coreTrack: Float32Array;
  plungeAxis: [number, number, number];
  remnantR: Float64Array;
  remnantVc: Float64Array;
}

export interface MergerRun {
  inputs: ReturnType<typeof mergerInputs>;
  orbit: ReturnType<typeof initialOrbit>;
  cores: ReturnType<typeof traceCores>;
  tracers: ReturnType<typeof seedTracers>;
}
