import type { LivingSkin } from '../../../../../core/physics/matter/substances/living';
import { HAIRS } from '../../../../../core/physics/matter/substances/hair';
import type { EyeMediumRecord } from '../../capture/records';
import type { Degrees, Millimetres, Seconds, UnitInterval } from '../../../../../core/units';

export type Pair = readonly [number, number];
export type Rgb = readonly [number, number, number];

export interface PupilLobe {
  readonly at: Pair;
  readonly half: Pair;
  readonly power: number;
  readonly turnDeg: Degrees;
}

export interface LashRecord {
  readonly follicles: number;
  readonly grown: UnitInterval;
  readonly reachMm: Pair;
  readonly rows: number;
  readonly rowStepMm: Millimetres;
  readonly hangsMm: Millimetres;
  readonly shares: readonly Pair[];
  readonly diameterMm: Millimetres;
  readonly beforePupilMm: Millimetres;
  readonly fanDeg: Degrees;
  readonly strayDeg: Degrees;
  readonly clump: UnitInterval;
  readonly clumpMm: Millimetres;
  readonly curl: UnitInterval;
  readonly pigment: Pair;
}

export interface LidRecord {
  readonly comesFromDeg: Degrees;
  readonly cornersMm: Pair;
  readonly peakMm: Millimetres;
  readonly bendPerMm: number;
  readonly openMm: Millimetres;
  readonly squintMm: Millimetres;
  readonly shuts: { readonly atMm: Millimetres } | { readonly onLid: number };
  readonly blink: { readonly flattens: number; readonly slidesMm: Millimetres; readonly tilt: number };
  readonly thicknessMm: Millimetres;
  readonly plateMm: Millimetres;
  readonly foldMm: Millimetres;
  readonly followsGaze: UnitInterval;
  readonly passes: Rgb;
  readonly lashes?: LashRecord;
}

export interface EyeWaveUm {
  readonly defocus: number;
  readonly spherical: number;
  readonly astigmatism: Pair;
  readonly coma: Pair;
  readonly trefoil: Pair;
}

export interface EyeRecord {
  readonly seed: number;
  readonly ageYears: number;
  readonly pigment: number;
  readonly pupil: readonly PupilLobe[];
  readonly pupilMm?: Millimetres;
  readonly waveUm: EyeWaveUm;
  readonly colourFocus: UnitInterval;
  readonly scatter: UnitInterval;
  readonly lids: readonly LidRecord[];
  readonly skin: LivingSkin;
  readonly facets?: { readonly apartDeg: Degrees; readonly acceptDeg: Degrees };
}

export interface EyeState {
  readonly squint: UnitInterval;
  readonly shut: UnitInterval;
  readonly gazeUpDeg: Degrees;
  readonly blinks: boolean;
  readonly momentS: Seconds;
}

export const CALM_EYE: EyeState = { squint: 0, shut: 0, gazeUpDeg: 0, blinks: false, momentS: 0 };

const lobe = (halfX: number, halfY: number, power: number, at: Pair = [0, 0], turnDeg = 0): PupilLobe => ({ at, half: [halfX, halfY], power, turnDeg });

export const PUPILS = {
  round: [lobe(1, 1, 2)],
  'vertical-slit': [lobe(0.22, 1.15, 1.35)],
  'horizontal-slit': [lobe(1.3, 0.34, 4)],
  square: [lobe(0.886, 0.886, 9)],
  multi: [lobe(0.32, 0.32, 2), ...Array.from({ length: 6 }, (_, k) => lobe(0.32, 0.32, 2, [0.72 * Math.cos((k * Math.PI) / 3), 0.72 * Math.sin((k * Math.PI) / 3)]))],
} as const satisfies Record<string, readonly PupilLobe[]>;
export type PupilName = keyof typeof PUPILS;

// source: Engiscope (Gray Crawford, 2026), its numbers for lashes, lids and the wave of a typical eye. It names as measured: 90 to 160 lashes above and 75 to 80 below, shafts of 61 to 72 um some 3 to 10 mm before the pupil, a fan of some 50 degrees; and as its own estimates: the place of the peak, the tilt during a blink and how a squint is shared between the lids.
const UPPER_LASHES: LashRecord = {
  follicles: 180, grown: 0.5, reachMm: [-10, 10], rows: 3, rowStepMm: 0.07, hangsMm: 1.8, shares: [[-6, 0.6], [-1, 1], [3, 1], [8, 0.75]], diameterMm: 0.07,
  beforePupilMm: 6, fanDeg: 40, strayDeg: 9, clump: 0.35, clumpMm: 0.9, curl: 0.45, pigment: HAIRS.dark,
};
const LOWER_LASHES: LashRecord = {
  follicles: 90, grown: 0.5, reachMm: [-9, 9], rows: 3, rowStepMm: 0.07, hangsMm: 0.7, shares: [[-2, 1], [4, 0.55]], diameterMm: 0.056,
  beforePupilMm: 6, fanDeg: 40, strayDeg: 9, clump: 0.35, clumpMm: 1.1, curl: 0.45, pigment: HAIRS.dark,
};

// source: lid margin some 2 mm thick, fissure some 27 mm wide: textbook anatomy, from memory. How far each lid follows the gaze is an ESTIMATE.
export const HUMAN_LIDS: readonly LidRecord[] = [
  {
    comesFromDeg: 90, cornersMm: [-13, 14], peakMm: -0.4, bendPerMm: 0.034, openMm: 3.8, squintMm: 0.9, shuts: { onLid: 1 },
    blink: { flattens: 1.5, slidesMm: 0, tilt: 0.14 }, thicknessMm: 2, plateMm: 10, foldMm: 8.5, followsGaze: 0.92, passes: [0, 0, 0], lashes: UPPER_LASHES,
  },
  {
    comesFromDeg: -90, cornersMm: [-14, 13], peakMm: 0.5, bendPerMm: 0.02, openMm: 5.2, squintMm: 1.15, shuts: { atMm: 4.3 },
    blink: { flattens: 0, slidesMm: 3, tilt: 0 }, thicknessMm: 1.8, plateMm: 4, foldMm: 6, followsGaze: 0.6, passes: [0, 0, 0], lashes: LOWER_LASHES,
  },
];

export const NO_WAVE_ERROR: EyeWaveUm = { defocus: 0, spherical: 0, astigmatism: [0, 0], coma: [0, 0], trefoil: [0, 0] };
// source: Engiscope, its typical eye, um over a pupil of 6 mm, OSA normalisation
export const TYPICAL_WAVE: EyeWaveUm = { ...NO_WAVE_ERROR, spherical: -0.12, astigmatism: [0.08, 0], coma: [0, 0.05] };

// source: melanosomes fill 1 to 43 % of the epidermis from light to dark skin (Jacques, quoted in Applied Optics 2010, Pilon and others). ESTIMATE within it: 6 %.
// source: ESTIMATE: 4 % blood in skin and muscle together, three quarters of it with oxygen, set so that some .5 % of green light passes as Bierman, Figueiro & Rea (2011) measured; epidermis of the lid .05 mm
export const HUMAN_SKIN: LivingSkin = { melanosomes: 0.06, blood: 0.04, oxygen: 0.75, epidermisMm: 0.05 };

export function humanEye(seed = 42): EyeRecord {
  return { seed, ageYears: 28, pigment: 0.5, pupil: PUPILS.round, waveUm: TYPICAL_WAVE, colourFocus: 0, scatter: 1, lids: HUMAN_LIDS, skin: HUMAN_SKIN };
}

export function eyeOfMedium(medium: EyeMediumRecord): { readonly record: EyeRecord; readonly state: EyeState } {
  const eye = humanEye();
  const lids = medium.lashStrength > 0 ? eye.lids : eye.lids.map(({ lashes: _, ...lid }) => lid);
  return { record: { ...eye, lids }, state: { ...CALM_EYE, squint: medium.squint } };
}
