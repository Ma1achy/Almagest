import { lightSpeedKmS, lightSpeedUmS } from '../../../core/physics/constants';
import { grainOptics } from '../../../core/physics/light/dust/grain';
import {
  TWELVE_BANDS,
  integrateBandWatts,
  narrowLineShare,
  type SpectralBand,
} from '../../../core/physics/light/spectrum/bands';
import { FLOW_SPECTRA, RADIO, radioWeights } from '../galaxy/physics/gas/flow/spectra';
import { ageingCutoff } from './synchrotron';

// source: jets-nuclei/yso.py & Ray et al. 2023 HH 211 JWST, molecular H2 2.122 um and 4.69 um ro-vibrational lines.
export const MOLECULAR_JET_LINES: readonly (readonly [um: number, share: number])[] = [
  [2.1218, 0.55],
  [2.2477, 0.10],
  [4.6946, 0.22],
  [5.5112, 0.13],
];

// source: jets-2/develop.py HA, S2, O3, linear sRGB colours of shock line groups for eye-band display.
export const SHOCK_GROUP_RGB: readonly [
  readonly [number, number, number],
  readonly [number, number, number],
  readonly [number, number, number],
] = [
  [1.0, 0.08, 0.20],
  [1.0, 0.14, 0.04],
  [0.18, 0.92, 1.0],
];

// source: live-jets/twin.py ROWS, F625W/F555W/F475W band flux weights for the three shock line groups.
export const OPENING_FILTER_ROWS: readonly [
  readonly [number, number, number],
  readonly [number, number, number],
  readonly [number, number, number],
] = [
  [0.4791, 0.1146, 0.1432],
  [0.6058, 0.01426, 0.0228],
  [0.0, 0.6099, 0.4763],
];

// source: jets-2/yso.py & jets-nuclei/nucleus.py, representative visible, near-IR, mid-IR and radio wavelengths.
export const BAND_WAVELENGTHS_UM = {
  visible: [0.63, 0.54, 0.45] as const,
  nearIr: [2.12, 1.64, 1.26] as const,
  midIr: [30.0, 12.0, 3.6] as const,
  radioGHz: RADIO.ghz,
} as const;

export function shockGroupBandShare(
  band: SpectralBand,
  groupIndex: 0 | 1 | 2 | 3,
  velocityKmS: number,
  redshiftZ: number,
): number {
  const lines = groupIndex === 3 ? MOLECULAR_JET_LINES : FLOW_SPECTRA.shock[groupIndex]!;
  const stretch = 1 + redshiftZ;
  let share = 0;
  for (const [restUm, weight] of lines) {
    const nu0 = lightSpeedUmS / (restUm * stretch);
    const sigmaHz = nu0 * Math.max(velocityKmS, 20) / lightSpeedKmS;
    share += weight * narrowLineShare(band, nu0, sigmaHz);
  }
  return share;
}

export function dustBandExtinction(band: SpectralBand, rV = 3.1): { readonly kRel: number; readonly albedo: number; readonly asymmetryG: number } {
  const midUm = Math.sqrt(band.umLo * band.umHi);
  if (midUm >= 1000) return { kRel: 0, albedo: 0, asymmetryG: 0 };
  const optics = grainOptics(Math.min(Math.max(midUm, 0.09), 950), rV);
  return { kRel: optics.k, albedo: optics.albedo, asymmetryG: optics.g };
}

export function synchrotronBandWatts(
  band: SpectralBand,
  totalSynchWatts: number,
  spectralIndex: number,
  breakGHz: number,
  redshiftZ: number,
): number {
  if (!(totalSynchWatts > 0)) return 0;
  const nuMinHz = 1e7;
  const nuBreakHz = Math.max(1e6, breakGHz * 1e9) / (1 + redshiftZ);
  const shape = (nuHz: number) => {
    if (nuHz < nuMinHz) return 0;
    const logRatio = Math.log10(nuHz / nuBreakHz);
    const aged = ageingCutoff(logRatio, spectralIndex);
    if (aged <= 0) return 0;
    return Math.pow(nuHz / 1.4e9, -spectralIndex) * aged;
  };
  const radioBand = TWELVE_BANDS.find(b => b.id === 'radio')!;
  const microBand = TWELVE_BANDS.find(b => b.id === 'microwave')!;
  const normBand = { ...radioBand, nuLoHz: nuMinHz, nuHiHz: Math.max(microBand.nuHiHz, nuBreakHz * 20) };
  const norm = integrateBandWatts(normBand, shape).watts;
  if (!(norm > 0)) return 0;
  return totalSynchWatts * (integrateBandWatts(band, shape).watts / norm);
}

export function radioChannelWeightsAtUm(restUm: number): readonly [number, number, number] {
  return radioWeights(restUm);
}

// source: jets-2/radio.py colour, nu^0.65 white-balance weights at (0.15, 1.4, 8.0) GHz so fresh alpha=0.65 is neutral.
const RADIO_WHITE_WEIGHTS: readonly [number, number, number] = [
  Math.pow(RADIO.ghz[0] / RADIO.ghz[1], 0.65),
  1,
  Math.pow(RADIO.ghz[2] / RADIO.ghz[1], 0.65),
];

export function bandTripletRgb(
  bandKind: 'visible' | 'near-ir' | 'mid-ir' | 'radio',
  channels: readonly [number, number, number],
  molecularChannel = 0,
): readonly [number, number, number] {
  if (bandKind === 'radio') {
    // source: jets-nuclei/views.py radio_rgb & jets-2/radio.py, nu^0.65 weighted 0.15/1.4/8 GHz mapped to R/G/B.
    const r = Math.max(0, channels[0] * RADIO_WHITE_WEIGHTS[0]);
    const g = Math.max(0, channels[1] * RADIO_WHITE_WEIGHTS[1]);
    const b = Math.max(0, channels[2] * RADIO_WHITE_WEIGHTS[2]);
    return [r, g, b];
  }
  if (bandKind === 'visible') {
    return [
      channels[0] * SHOCK_GROUP_RGB[0][0] + channels[1] * SHOCK_GROUP_RGB[1][0] + channels[2] * SHOCK_GROUP_RGB[2][0],
      channels[0] * SHOCK_GROUP_RGB[0][1] + channels[1] * SHOCK_GROUP_RGB[1][1] + channels[2] * SHOCK_GROUP_RGB[2][1],
      channels[0] * SHOCK_GROUP_RGB[0][2] + channels[1] * SHOCK_GROUP_RGB[1][2] + channels[2] * SHOCK_GROUP_RGB[2][2],
    ];
  }
  if (bandKind === 'near-ir') {
    // source: jets-2/yso.py & JWST NIRCam F212N (H2 inner cavity/shell, copper-amber), F164N ([Fe II]/shock knots, sage-green), F128N/fast tips (icy blue-white).
    return [
      molecularChannel * 0.94 + channels[1] * 0.46 + channels[0] * 0.16 + channels[2] * 0.72,
      molecularChannel * 0.38 + channels[0] * 0.92 + channels[1] * 0.48 + channels[2] * 1.06,
      channels[2] * 1.55 + channels[0] * 0.34 + molecularChannel * 0.08,
    ];
  }
  return [channels[0], channels[1], channels[2]];
}
