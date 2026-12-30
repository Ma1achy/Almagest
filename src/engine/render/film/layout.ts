import type { Medium } from '../../../makers/cosmos/galaxy/spectrum/film-device';

export const FILM_CFG_ROWS = 1024;
export const INSTANT_CFG_ROWS = 36;

export const FILM_SLOT = {
  gate: 0,
  radiance: 1,
  exposure: 2,
  aperture: 3,
  stock: 4,
  shutter: 5,
  focusShift: 6,
  mtf: 7,
  grain: 9,
  flags: 10,
  baseDensity: 11,
  reciprocity: 12,
  densityScale: 13,
  reversalAndStops: 14,
  skyFilter: 15,
  hdCurveStart: 16,
  hdCurveEnd: 272,
  dyeBasisStart: 273,
  dyeWeightsStart: 304,
  readerClear: 335,
  printLutStart: 336,
  exposureLimit: 465,
  printHalf: 466,
  baseOptics: 467,
  ghostRay: 468,
  ghostColourAndAim: 469,
  meterControl: 470,
  reciprocityTableStart: 471,
  grainTableStart: 530,
  grainKernelHeader: 787,
  grainKernelWeights: 788,
  defects: 985,
  leaks: 986,
  defectBounds: 987,
  leakTint: 988,
  discreteStops: 989,
  interimageStart: 1000,
  interimageGamma: 1003,
  scanBalance: 1004,
  scanBlack: 1005,
  pipelineFlags: 1006,
  instantDiffusion: 1020,
  halationFlatStart: 1021,
} as const;

export const INSTANT_SLOT = {
  controls: 0,
  gateHalfUm: 1,
  leakSpec: 2,
  leakColour: 3,
  leakWidth: 4,
  crosstalkRow0: 5,
  crosstalkRow1: 6,
  crosstalkRow2: 7,
  toneAndFog: 8,
  rollerAndDeficit: 9,
  bubbleCounts: 10,
  unspreadColour: 11,
  ageContrast: 12,
  ageStain: 13,
  whiteAndFlare: 14,
  veilOd: 15,
  residual: 16,
  dmin: 17,
  printGeometry: 18,
  frameEdition: 19,
  tableMode: 20,
  edgeRagged: 21,
  defectWaves: 22,
  sheetFlags: 23,
  notchStart: 24,
  edgeCodeSpec: 28,
  edgeCodeLayout: 29,
  devTauAndTime: 30,
  devKinetics: 31,
  devNorm: 32,
  devYield: 33,
  veilHalfS: 34,
  veilFastS: 35,
} as const;

export function slotOffset(slot: number, lane = 0): number {
  return slot * 4 + lane;
}

export function writeSlot(data: Float32Array, slot: number, ...values: number[]): void {
  data.set(values, slot * 4);
}

export function isReversalMedium(stock: Pick<Medium, 'impl'>): boolean {
  return stock.impl === 'photochemical_reversal';
}
