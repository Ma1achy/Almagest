import { Dice } from '../../../../../core/random/dice';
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
  readonly count: number;
  readonly reachMm: Pair;
  readonly rows: number;
  readonly rowStepMm: Millimetres;
  readonly lengthMm: Millimetres;
  readonly longestAt: number;
  readonly diameterMm: Millimetres;
  readonly leaveDeg: Degrees;
  readonly curlDeg: Degrees;
  readonly fanDeg: Degrees;
  readonly clump: UnitInterval;
  readonly missing: UnitInterval;
  readonly crossed: UnitInterval;
  readonly pigment: Pair;
}

export interface LidRecord {
  readonly comesFromDeg: Degrees;
  readonly cornersMm: Pair;
  readonly cornerHeightsMm: Pair;
  readonly peakMm: Millimetres;
  readonly bend: number;
  readonly openMm: Millimetres;
  readonly squintMm: Millimetres;
  readonly shutMm: Millimetres;
  readonly thicknessMm: Millimetres;
  readonly plateMm: Millimetres;
  readonly foldMm: Millimetres;
  readonly tear: { readonly heightMm: Millimetres; readonly radiusMm: Millimetres };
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
  readonly pentafoil: Pair;
}

export interface EyeRecord {
  readonly seed: number;
  readonly ageYears: number;
  readonly pigment: number;
  readonly pupil: readonly PupilLobe[];
  readonly pupilMm?: Millimetres;
  readonly waveUm: EyeWaveUm;
  readonly lids: readonly LidRecord[];
  readonly skin: LivingSkin;
  readonly corona: UnitInterval;
  readonly fringes: UnitInterval;
  readonly directional: boolean;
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

// source: StatPearls, Anatomy, Head and Neck: Eyelash (NBK537278): 90 to 160 lashes above, 75 to 80 below; Elsevier, Complete Anatomy: 2 to 3 rows.
// source: Na et al. (2006) PMID 17107385 lash diameters as quoted by Wikipedia, Eyelash: 61.0 um (Caucasian) and 71.7 um (Asian) means; upper 7 to 8 mm, lower 5 to 6 mm long.
// source: ESTIMATE leaving angle, curl, fan, clumping, missing and crossed shares: no measured table was found.
const UPPER_LASHES: LashRecord = {
  count: 124, reachMm: [-8.5, 12.8], rows: 3, rowStepMm: 0.42, lengthMm: 7.6, longestAt: 5, diameterMm: 0.066,
  leaveDeg: -25, curlDeg: 66, fanDeg: 42, clump: 0.62, missing: 0.06, crossed: 0.05, pigment: HAIRS.dark,
};
const LOWER_LASHES: LashRecord = {
  count: 77, reachMm: [-12.4, 8], rows: 2, rowStepMm: 0.36, lengthMm: 5.4, longestAt: -4.5, diameterMm: 0.058,
  leaveDeg: -20, curlDeg: 52, fanDeg: 38, clump: 0.5, missing: 0.08, crossed: 0.05, pigment: HAIRS.dark,
};

// source: Engiscope (Gray Crawford, 2026): margins 3.8 mm above and 5.2 mm below the pupil. Mid-pupil to upper lid 4.1 (SD 0.6) mm, British Journal of Ophthalmology 107(1):6; lower 5.2 mm.
// source: tear wedge height 0.272 mm, radius 0.309 mm below: ultrahigh resolution OCT of ten healthy eyes, PMC2398653; radius 0.239 mm above, same review.
// source: lid margin some 2 mm thick, fissure some 27 mm wide: textbook anatomy, from memory. How far each lid follows the gaze is an ESTIMATE.
export const HUMAN_LIDS: readonly LidRecord[] = [
  {
    comesFromDeg: 90, cornersMm: [-13, 14], cornerHeightsMm: [-2.3, -0.9], peakMm: 0.35, bend: 2.1,
    openMm: 3.8, squintMm: 0.42, shutMm: -4.3, thicknessMm: 2, plateMm: 10, foldMm: 8.5, tear: { heightMm: 0.23, radiusMm: 0.24 },
    followsGaze: 0.92, passes: [0, 0, 0], lashes: UPPER_LASHES,
  },
  {
    comesFromDeg: -90, cornersMm: [-14, 13], cornerHeightsMm: [0.9, 2.3], peakMm: -0.8, bend: 2,
    openMm: 5.2, squintMm: 0.38, shutMm: 4.2, thicknessMm: 1.8, plateMm: 4, foldMm: 6, tear: { heightMm: 0.27, radiusMm: 0.31 },
    followsGaze: 0.6, passes: [0, 0, 0], lashes: LOWER_LASHES,
  },
];

// source: Engiscope example eye: spherical -.12, astigmatism .08, coma .05 um over 6 mm, OSA normalisation. The spread between persons is an ESTIMATE that brings the whole to some .3 um, usual for a healthy eye without glasses.
export function seededWave(seed: number): EyeWaveUm {
  const dice = new Dice(seed ^ 0x3b72c915);
  const near = (mean: number, spread: number) => mean + dice.normal() * spread;
  return {
    defocus: near(0, 0.08), spherical: near(-0.12, 0.04),
    astigmatism: [near(0.08, 0.1), near(0, 0.1)], coma: [near(0.05, 0.08), near(0, 0.08)],
    trefoil: [near(0, 0.07), near(0, 0.07)], pentafoil: [near(0, 0.025), near(0, 0.025)],
  };
}

// source: melanosomes fill 1 to 43 % of the epidermis from light to dark skin (Jacques, quoted in Applied Optics 2010, Pilon and others). ESTIMATE within it: 6 %.
// source: ESTIMATE: 4 % blood in skin and muscle together, three quarters of it with oxygen, set so that some .5 % of green light passes as Bierman, Figueiro & Rea (2011) measured; epidermis of the lid .05 mm
export const HUMAN_SKIN: LivingSkin = { melanosomes: 0.06, blood: 0.04, oxygen: 0.75, epidermisMm: 0.05 };

export function humanEye(seed = 19): EyeRecord {
  return { seed, ageYears: 28, pigment: 0.5, pupil: PUPILS.round, waveUm: seededWave(seed), lids: HUMAN_LIDS, skin: HUMAN_SKIN, corona: 0.7, fringes: 0.35, directional: true };
}

export function eyeOfMedium(medium: EyeMediumRecord): { readonly record: EyeRecord; readonly state: EyeState } {
  const eye = humanEye();
  const lids = medium.lashStrength > 0 ? eye.lids : eye.lids.map(({ lashes: _, ...lid }) => lid);
  return { record: { ...eye, lids, corona: medium.coronaStrength, directional: medium.stilesCrawford }, state: { ...CALM_EYE, squint: medium.squint } };
}
