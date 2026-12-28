import { fromVotesPhotometricFull, type Gz2CatalogExtras, type MappedGz2Scenario } from '../galaxy/presets/from-votes-photometric';

export type Votes = Record<
  | 'smooth' | 'feat' | 'star' | 'edge' | 'bar' | 'spiral'
  | 'b0' | 'b1' | 'b2' | 'b3' | 'odd' | 'ring' | 'lens'
  | 'disturbed' | 'irregular' | 'other' | 'merger' | 'dust'
  | 'bround' | 'bboxy' | 'bnone' | 'tight' | 'medium' | 'loose'
  | 'a1' | 'a2' | 'a3' | 'a4' | 'amore' | 'acant',
  number
>;

export interface Extras {
  conc?: number;
  r90?: number;
  gr?: number;
  z?: number;
  fdev?: number;
}

export const catalogueSeed = (objid: bigint) => Number(objid % 9973n) + 1;

const QUESTIONS: Record<keyof Votes, string> = {
  smooth: 't01_smooth_or_features_a01_smooth',
  feat: 't01_smooth_or_features_a02_features_or_disk',
  star: 't01_smooth_or_features_a03_star_or_artifact',
  edge: 't02_edgeon_a04_yes',
  bar: 't03_bar_a06_bar',
  spiral: 't04_spiral_a08_spiral',
  b0: 't05_bulge_prominence_a10_no_bulge',
  b1: 't05_bulge_prominence_a11_just_noticeable',
  b2: 't05_bulge_prominence_a12_obvious',
  b3: 't05_bulge_prominence_a13_dominant',
  odd: 't06_odd_a14_yes',
  ring: 't08_odd_feature_a19_ring',
  lens: 't08_odd_feature_a20_lens_or_arc',
  disturbed: 't08_odd_feature_a21_disturbed',
  irregular: 't08_odd_feature_a22_irregular',
  other: 't08_odd_feature_a23_other',
  merger: 't08_odd_feature_a24_merger',
  dust: 't08_odd_feature_a38_dust_lane',
  bround: 't09_bulge_shape_a25_rounded',
  bboxy: 't09_bulge_shape_a26_boxy',
  bnone: 't09_bulge_shape_a27_no_bulge',
  tight: 't10_arms_winding_a28_tight',
  medium: 't10_arms_winding_a29_medium',
  loose: 't10_arms_winding_a30_loose',
  a1: 't11_arms_number_a31_1',
  a2: 't11_arms_number_a32_2',
  a3: 't11_arms_number_a33_3',
  a4: 't11_arms_number_a34_4',
  amore: 't11_arms_number_a36_more_than_4',
  acant: 't11_arms_number_a37_cant_tell',
};

// source: ESTIMATE, round b/a >= 0.85, cigar < 0.45
export function made(
  g: { votes: Votes; q: number; pa: number; windSign: number; extras: Extras; seed: number },
): MappedGz2Scenario {
  const row: Record<string, number> = {};
  for (const [k, name] of Object.entries(QUESTIONS)) {
    row[`${name}_fraction`] = Math.min(1, g.votes[k as keyof Votes]);
  }
  const round = Math.min(1, Math.max(0, (g.q - .55) / .3));
  const cigar = Math.min(1, Math.max(0, (.5 - g.q) / .1));
  Object.assign(row, {
    t07_rounded_a16_completely_round_fraction: round,
    t07_rounded_a17_in_between_fraction: Math.max(0, 1 - round - cigar),
    t07_rounded_a18_cigar_shaped_fraction: cigar,
  });
  const extras: Gz2CatalogExtras = {
    ...g.extras,
    q: g.q,
    pa: g.pa,
    ...(g.windSign ? { wind: g.windSign } : {}),
  };
  return fromVotesPhotometricFull(row, g.seed, 24000, extras);
}
