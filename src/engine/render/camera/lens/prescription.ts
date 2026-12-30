import type { Degrees, Millimetres } from '../../../../core/units';
import type { CoatingKind, LensDesignRecord, OpticalSurface } from '../capture/records';
import { LENS_PRESCRIPTIONS } from './tables';

export interface ThinFilmLayer {
  readonly index: number;
  readonly opticalThicknessNm: number;
}

export interface LensSurface extends OpticalSurface {
  readonly isStop?: boolean;
  readonly isMirror?: boolean;
  readonly mirrorReflectance?: number;
  readonly innerSemiDiameterMm?: Millimetres;
  readonly conic?: number;
  readonly asphereA4?: number;
  readonly asphereA6?: number;
  readonly mouldRingAmplitudeUm?: number;
  readonly mouldRingCycles?: number;
  readonly coatingLayers?: readonly ThinFilmLayer[];
}

export interface IrisRecord {
  readonly bladeCount: number;
  readonly bladeRadiusRatio: number;
  readonly turnDeg: Degrees;
  readonly bladeErrorFrac: number;
  readonly seed: number;
  readonly dustCount: number;
  readonly scratchCount: number;
}

export interface LensPrescription {
  readonly id: string;
  readonly name: string;
  readonly nominalFocalLengthMm: Millimetres;
  readonly fNumberRange: readonly [wideOpen: number, minimum: number];
  readonly sensorWidthMm: Millimetres;
  readonly sensorHeightMm: Millimetres;
  readonly surfaces: readonly LensSurface[];
  readonly iris: IrisRecord;
}

// source: Fraunhofer d (587.56 nm), F (486.13 nm), C (656.27 nm) spectral lines
const LAMBDA_D_UM = 0.58756;
const LAMBDA_F_UM = 0.48613;
const LAMBDA_C_UM = 0.65627;
const INV_D2 = 1 / (LAMBDA_D_UM * LAMBDA_D_UM);
const INV_FC_SPAN = 1 / (LAMBDA_F_UM * LAMBDA_F_UM) - 1 / (LAMBDA_C_UM * LAMBDA_C_UM);

// source: Cauchy two-term dispersion matched to Schott n_d and Abbe v_d across F-C lines
export function glassIndexAtNm(nd: number, vd: number, wavelengthNm: number): number {
  if (!(nd > 1.0001) || !(vd > 1)) return Math.max(1.0, nd);
  const lambdaUm = Math.max(0.25, Math.min(2.5, wavelengthNm * 1e-3));
  const dispersionB = (nd - 1) / (vd * INV_FC_SPAN);
  return Math.max(1.01, nd + dispersionB * (1 / (lambdaUm * lambdaUm) - INV_D2));
}

// source: Macleod, Thin-Film Optical Filters (quarter-wave MgF2 and Q-H-Q MgF2/ZrO2/Al2O3 AR stacks)
export function coatingLayersForSurface(surface: LensSurface): readonly ThinFilmLayer[] {
  if (surface.coatingLayers) return surface.coatingLayers;
  const refNm = surface.referenceNm ?? 550;
  if (surface.coating === 'single-mgf2') {
    return [{ index: 1.38, opticalThicknessNm: 0.25 * refNm }];
  }
  if (surface.coating === 'multi-coat') {
    return [
      { index: 1.38, opticalThicknessNm: 0.25 * refNm },
      { index: 2.05, opticalThicknessNm: 0.5 * refNm },
      { index: 1.70, opticalThicknessNm: 0.25 * refNm },
    ];
  }
  return [];
}

export function surfaceIsStop(surface: OpticalSurface): boolean {
  return 'isStop' in surface && (surface as LensSurface).isStop === true;
}

export function surfaceAsLens(surface: OpticalSurface): LensSurface {
  return surface as LensSurface;
}

export function prescriptionFromLensDesign(lens: LensDesignRecord): LensPrescription {
  const surfaces = lens.surfaces.map(surfaceAsLens);
  const blades = lens.blades;
  const bladeCount = blades && blades.count >= 3 ? Math.floor(blades.count) : 0;
  const curvature = blades ? Math.max(0, Math.min(1, blades.curvature)) : 0;
  const bladeRadiusRatio = curvature <= 1e-3 ? Infinity : 1 / curvature;
  const source = LENS_PRESCRIPTIONS[lens.id];
  const sensorScale = source?.sensorWidthMm ?? (lens.focalLengthMm < 12 ? 9.8 : 36);
  return {
    id: lens.id,
    name: lens.name,
    nominalFocalLengthMm: lens.focalLengthMm,
    fNumberRange: lens.fNumberRange,
    sensorWidthMm: sensorScale,
    sensorHeightMm: source?.sensorHeightMm ?? sensorScale * (2 / 3),
    surfaces,
    iris: {
      bladeCount,
      bladeRadiusRatio,
      turnDeg: blades?.turnDeg ?? 0,
      bladeErrorFrac: bladeCount > 0 ? source?.iris.bladeErrorFrac ?? 0 : 0,
      seed: lens.condition.dustSeed ?? source?.iris.seed ?? 17,
      dustCount: Math.round(Math.max(0, Math.min(1, lens.condition.dirt)) * 18),
      scratchCount: Math.round(Math.max(0, Math.min(1, lens.condition.scratches)) * 6),
    },
  };
}

export function coatingKindFromLayers(layers: readonly ThinFilmLayer[], ideal = false): CoatingKind {
  if (ideal) return 'ideal';
  if (layers.length === 0) return 'uncoated';
  if (layers.length === 1) return 'single-mgf2';
  return 'multi-coat';
}
