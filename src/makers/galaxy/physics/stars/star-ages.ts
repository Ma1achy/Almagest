// A galaxy's own starlight, split by age, as the renderer takes it: one flat list
// in `params.ages`, so links and workers carry it like any other setting.
//   0 surviving stars, Msun per r-band Lsun; 1..3 spheroid: share of the light,
//   log10 age (yr), log10 metals (solar); then four discs of
//   share, log10 age, metals at the centre, metals per scene unit, scale length (scene units).
// Groups: under 10 Myr, 10 to 100, 100 to 1000, older. Shares are of the r light before dust.
// The four are drawn as: young = the first and what is still in clumps of the second;
// drifting = the rest of the second and the third; old = the fourth (thin and thick disc, bar, halo).
import type { ProceduralGalaxyParams } from '../../types';

export interface AgeLayer { share: number; logAge: number; metals: number; slope: number; scale: number }
export interface StarAges {
  massPerLight: number;
  spheroid: { share: number; logAge: number; metals: number };
  layers: [AgeLayer, AgeLayer, AgeLayer, AgeLayer];
}
/** Share of the light of 10 to 100 Myr still in the clumps it was born in. */
export const STILL_CLUMPED = 0.41;

/** Share of the young light in clusters and associations that stand out one by one; the rest is patchy light between them. PRIOR. */
export const COMPACT = 0.8;

export const packAges = (a: StarAges): number[] => [a.massPerLight, a.spheroid.share, a.spheroid.logAge, a.spheroid.metals,
  ...a.layers.flatMap(l => [l.share, l.logAge, l.metals, l.slope, l.scale])];

export function starAges(p: Pick<ProceduralGalaxyParams, 'ages'>): StarAges | undefined {
  const a = p.ages;
  if (!a || a.length !== 24 || !a.every(Number.isFinite)) return undefined;
  const layer = (i: number): AgeLayer => ({ share: a[i]!, logAge: a[i + 1]!, metals: a[i + 2]!, slope: a[i + 3]!, scale: a[i + 4]! });
  return { massPerLight: a[0]!, spheroid: { share: a[1]!, logAge: a[2]!, metals: a[3]! }, layers: [layer(4), layer(9), layer(14), layer(19)] };
}
/** Light of the young, drifting and old parts of the disc. */
export function discShares(s: StarAges) {
  const [a, b, c, d] = s.layers;
  return { young: a.share + STILL_CLUMPED * b.share, drifting: (1 - STILL_CLUMPED) * b.share + c.share, old: d.share };
}
/** Gas is too thin to form stars far out: young light ends softly near three scale lengths. */
const thin = (x: number) => 1 / (1 + Math.exp((x - 3) / 0.35));
let kept = 0;
for (let i = 0; i < 2000; i++) { const x = (i + 0.5) * 0.01; kept += x * Math.exp(-x) * thin(x) * 0.01; }
/** Surface density at r of a set of young layers, each weighted; its integral over the plane is one. */
export function mixedDisc(parts: readonly { weight: number; scale: number }[], r: number) {
  let sum = 0, w = 0;
  for (const p of parts) { const x = r / p.scale; sum += p.weight * Math.exp(-x) * thin(x) / (2 * Math.PI * p.scale ** 2 * kept); w += p.weight; }
  return w > 0 ? sum / w : 0;
}
