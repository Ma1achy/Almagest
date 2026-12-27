import { lineAbundance } from '../../physics/gas/light/line-abundance';
import { clusterGas } from '../../physics/cluster-gas';
/**
 * Young clusters that light a nebula, and the birth cloud around each.
 *
 * A star-forming complex (one slot of star-clusters.ts) forms a family of
 * clusters. The Milky Way's brightest H II sources are such complexes, about
 * 60 pc across (Murray & Rahman 2010 [R]); each cluster gets its own front.
 */
import { clump, type SceneDust } from '../../physics/gas/birthplace';
import { fastField } from '../../physics/dust/fast-field';
import { gatherEffect, birthColumn, clumpColumn, drawnGas, gather, gathered, type Gather } from '../../physics/gas/gather';
import type { Drawn } from '../../physics/dust/gamer';
import { boundEddy, LARSON_KMS } from '../../physics/nebular/stir';
import { random } from '../../physics/gas/clouds';
import type { AnalyticDiscGas } from '../../physics/gas/field';
import { denseO3, gridLogU, nebularLines, stromgrenLogU } from '../../physics/gas/light/nebula';
import { leakedPhotons, leftByDust, regionPhotons } from '../../physics/nebular/leaks';
import { PC_CM } from '../../physics/gas/light/ionisation';
import { params as gasParams } from '../../physics/data/params';
import { clusterQ, ionisedDensity, MSUN_PC3_PER_H, spitzer, T_ASSEMBLE, PAST_BLASTS, PAST_LIGHT, type FrontPast, type GasDensity, freeMyr } from '../../physics/nebular/front';
import { dispersionH2, dispersionHI, verticalAt } from '../../physics/gas/flow/vertical';
import { evalYoungMidplaneZ, type GalaxyStructureContext } from '../../subsystems/galaxy-field';
import type { ObRootDonor } from '../../subsystems/stars/star-clusters';

type V3 = [number, number, number];
/** Cluster masses follow dN/dM ~ M^-2 between these, Msun (upper end: the largest young Milky Way clusters) [recalled]. */
export const CLUSTER_MIN = 100, CLUSTER_MAX = 1e5;
/** Ionising light (photons/s at birth) below which a cluster stays in the smooth layer: about one O7 star. */
export const HII_MIN_Q = 1e49;
/** A complex keeps forming clusters over about this long, Myr [A]: a sound-speed crossing is longer, cloud life 14. */
export const SPREAD_MYR = 3;
/** Scatter of clusters in a complex, pc [D from the 60 pc mean radius: 3D Gaussian of that rms radius]. */
export const COMPLEX_SIGMA = 60 / Math.sqrt(3);
/**
 * Peak density of the birth cloud, cm^-3: log-normal about 550, sigma 0.85, so 95% lie in 100-3000, the
 * range that brackets the measured n_e D = 630 cm^-3 pc of Galactic regions (Hunt & Hirashita 2009 [R]).
 */
export const BIRTH_N = 550, BIRTH_SIGMA = 0.85;
/**
 * Share of the dense gas round a cluster that became its stars: 0.15, from the masses and radii of clumps beside those of
 * clusters (Urquhart+2014, section 5.2 [M]; the clump's is its gas).
 */
const CLUMP_EFFICIENCY = 0.15;
/**
 * The giant cloud a complex formed in, shared by its clusters: mean density 100 H per cm^3 (a 40 pc cloud of 100 Msun/pc^2
 * [D]) and 0.05 of its mass in stars (Milky Way star-forming clouds 0.02-0.08, Murray 2011 [M, recalled]).
 */
export const CLOUD_N = 100;
export const CLOUD_EFFICIENCY = 0.05;
/** A giant cloud ends this many of its sigmas out. */
const CLOUD_SIGMAS = 3;
/** Its hydrogen, H per cm^3 x pc^3: the integral of birthGas's shape is 14.6 sigma^3. */
export const giantGas = (sigma: number) => 14.6 * CLOUD_N * sigma ** 3;
/** The cluster sits this many cloud sigmas off its centre, on the thin side [A]: regions are bowls, not balls. */
const OFFSET = 1;

interface Cluster { elements?: import('../../../../universe/elements').Inventory; centre: V3; massMsun: number; ageMyr: number; key: number; /** Seed its stars' masses are drawn with; without it they stand at the middle of each rank. */ drawn?: number }
export interface HiiCluster extends Cluster {
  /** Its complex's cloud, gathered from the disc's gas (gather.ts): on the widest region, which draws it. */
  gather?: Gather;
  /** Every cloud its gas may come from, in the order of the list. */
  gathers?: Gather[];
  /** Density (H cm^-3) of the gas it was placed in, and the width (pc) that was read at. */
  bornIn?: [n: number, width: number];
  /** Pressure P/k outside its cloud (K cm^-3) where it has been through a history (regionPast). */
  pressure?: number;
  /** Speed of its gas's eddies at 1 pc, km/s (stir.ts). */
  eddy: number;
  /** Stable over camera, detail and edits: slot, generation, rank in the complex. */
  id: string;
  /** Scene units. */
  centre: V3;
  massMsun: number; ageMyr: number;
  /** Ionising photons/s emitted now. */
  q: number;
  logZ: number;
  /** Birth cloud: peak density (cm^-3) and Gaussian sigma (pc). */
  nPeak: number; sigmaPc: number;
  /** Giant cloud of its complex: centre (scene units) and Gaussian sigma (pc). */
  cloudAt: V3; cloudPc: number;
  /** Its own random numbers: random(seed, key, lane). */
  key: number;
  /** Other clusters inside the same front; q and massMsun count them in. */
  others: Cluster[];
  /** Hydrogen (H per cm^3 x pc^3) of its complex's giant cloud and birth clumps, on the widest region, which draws the cloud. */
  cloudGas?: number;
  /** Its line light where the maker has set it (makers/galaxy/generator/gas/hii-regions.ts); otherwise lineMix works it out. */
  lines?: LineMix;
  /** Light (1e6 Lsun r) of its association's other stars, drawn elsewhere (star-clusters.ts), which light its gas and dust too. */
  around?: number;
}

export const normal = (seed: number, i: number, lane: number) =>
  Math.sqrt(-2 * Math.log(Math.max(1e-9, random(seed, i, lane)))) * Math.cos(2 * Math.PI * random(seed, i, lane + 1));

/** k-th most massive cluster (k from 0) of a complex of mass M: exact inverse of the M^-2 law, so the list is a stable prefix. */
export function clusterMass(total: number, k: number) {
  const top = Math.min(CLUSTER_MAX, total);
  if (top <= CLUSTER_MIN) return 0;
  const A = total / Math.log(top / CLUSTER_MIN);
  return 1 / ((k + 0.5) / A + 1 / top);
}

export { leakedPhotons, regionPhotons } from '../../physics/nebular/leaks';

/**
 * Share of a region's volume its ionised gas fills. Dense gas is as dense in small regions as in wide ones, so it falls
 * about as R^-2 (58 regions of NGC 6946 with both densities: R^-1.8 to R^-2.2, scatter of ten times either way, Cedres+2013 [M]). At 30 pc:
 * 0.03, the middle of 0.01-0.1 (Kennicutt 1984 [M, recalled], giant regions); [S II] densities alone would give ten times
 * less there, as they see only the densest gas. Bounds [A]: 0.01 and 0.3.
 */
const filling = (rPc: number) => Math.min(0.3, Math.max(0.01, 0.03 * (30 / rPc) ** 2));
export const regionOxygen = (logZ: number) => gasParams.solarOH + logZ;
/** high, low, rim: its [O III], [N II] and [S II] over the reference region's. edge: hii_layers of hii-front.wgsl; below 0 the layers of the accepted look. */
export interface LineMix { high: number; low: number; rim: number; edge: number; mean: number; meanLow: number; log10U: number; n: number; o3: number; n2: number; s2: number; hot: number }
/**
 * A region's own [O III] and [N II] light over H-alpha, against the reference region behind the band tables (2 Myr, solar
 * metals, log U of 1e50 photons/s in 10 cm^-3). Same photoionisation grid (Byler+2017), read at this region's age, metals
 * and ionisation parameter U = Q / (4 pi R^2 n c): hot young stars close to dense gas are strong in [O III], old wide ones
 * in [N II] and [S II]. He I follows [O III] here [A: same sense and similar range over the grid].
 */
export function lineMix(c: Pick<HiiCluster, 'key' | 'centre' | 'drawn' | 'q' | 'ageMyr' | 'logZ' | 'massMsun' | 'others' | 'lines' | 'elements'>): LineMix {
  if (c.lines) return c.lines;
  const q = leftByDust(c.q), R = 1.4 * spitzer(c.q, CLOUD_N, c.ageMyr);
  const n = ionisedDensity(q, R) / Math.sqrt(filling(R)), edgeU = Math.log10(q / (4 * Math.PI * (R * PC_CM) ** 2 * n * 2.998e10)), u = gridLogU(edgeU);
  const ownGas = c.elements && lineAbundance(regionOxygen(c.logZ), c.elements);
  const at = (log10U: number, ageMyr: number, logZ: number | null, neCm3 = 100) => {
    const l = nebularLines({ q: 1, log10U, oh: regionOxygen(logZ ?? 0), abundance: logZ === null ? undefined : ownGas, ageYr: 1e6 * Math.max(ageMyr, 0.1), neCm3 });
    return [l.OIII5007 / l.Ha, l.NII6584 / l.Ha, (l.SII6716 + l.SII6731) / l.Ha] as const;
  };
  // The grid has every kind of star; a small cluster lacks the hottest, whose photons above 35 eV make O++.
  const own = c.massMsun - c.others.reduce((a, o) => a + o.massMsun, 0);
  const hot = Math.max(hottest(own, c.ageMyr, c), ...c.others.map(o => hottest(o.massMsun, o.ageMyr, o)));
  const full = at(u, c.ageMyr, c.logZ), thinO3 = full[0] * Math.min(1, hardShare(starTeff(hot)) / hardShare(starTeff(hottest(1e4, c.ageMyr)))), o3 = thinO3 * denseO3(n, starTeff(hot));
  // Gas not in O++ is in O+ and N+: the [N II] of the same grid where its [O III] is this low.
  let low = u;
  while (low > -4 && at(low, c.ageMyr, c.logZ)[0] > thinO3) low -= 0.05;
  const [, n2, thin] = at(low, c.ageMyr, c.logZ), ref = at(gridLogU(stromgrenLogU(1e50, 10)), 2, null, 10);
  // The grid is for thin gas; collisions put [S II] out first. [S II] / [N II] of our own balance (tables/zones.json) at
  // 30, 300 and 5000 cm^-3: 0.65, 0.54, 0.18 of [N II], this times the grid's 0.6, 0.55 and 0.18 [D].
  const s2 = thin * 0.72 / (1 + n / 2100);
  const edge = o3Edge(starTeff(hot), edgeU + Math.log10(2.25));
  return { high: o3 / ref[0], low: n2 / ref[1], rim: s2 / ref[2], edge, ...meanShares(edge), log10U: u, n, o3, n2, s2, hot };
}
/**
 * Share of the gas's doubly ionised oxygen where a share s of the star's photons is left, at rho of the front's radius,
 * in gas x times as dense as around it: hii_layers of hii-march.wgsl. Photons per hydrogen atom set it, so thin gas near
 * the star is O++ and dense skins and the outer zone are O+. In even gas the change falls at s = edge.
 */
export const highShare = (s: number, rho: number, x: number, edge: number) => {
  const r = Math.cbrt(1 - edge) / rho, X = s / edge * r * r / x;
  return X * X / (1 + X * X);
};
/**
 * Lines of gas with a share s of its photons left, over the hydrogen there. N+ (and O+) is what O++ leaves, and shines more
 * the less light is left; S+ is made into S++ by light of 23 eV, so it shines only where nearly all the light is used up.
 * Both laws are fits [D] to our own balance of ionisation and heat in one dimension (cloud/nebula-physics, tables/zones.json:
 * stars of 32 to 45 kK, log U -2.1 and -2.5, 30 to 5000 cm^-3): rms error 36 % for [S II], 24 % for [N II], for s under a half, where nearly all of it is.
 */
export const lowShare = (s: number, high: number) => (1 - high) / (1 + s / LOW_DEPTH);
export const rimShare = (s: number) => 1 / (1 + s / RIM_DEPTH);
const LOW_DEPTH = 0.15, RIM_DEPTH = 0.028;
/** Mean of rimShare over a region's photons. */
export const RIM_MEAN = RIM_DEPTH * Math.log(1 + 1 / RIM_DEPTH);
/** Means of highShare and lowShare over a region's photons (even gas, clumped like the dust field: ln x of rms 0.9 [M, field at 0.35 of a step]). */
const meanShares = (edge: number) => {
  let mean = 0, meanLow = 0;
  for (let i = 0; i < 40; i++) for (const [z, w] of [[-1.7321, 1 / 6], [0, 2 / 3], [1.7321, 1 / 6]] as const) {
    const s = (i + 0.5) / 40, h = highShare(s, Math.cbrt(1 - s), Math.exp(0.9 * z), edge);
    mean += w * h / 40; meanLow += w * lowShare(s, h) / 40;
  }
  return { mean: Math.max(mean, 0.02), meanLow };
};
/** Rms distance of a region's ionising stars from its centre, pc an axis. */
export const sourceSpread = (c: HiiCluster, pcPerUnit: number) => {
  let w = 0, v = 0;
  const own = c.massMsun - c.others.reduce((a, o) => a + o.massMsun, 0);
  for (const [o, mass] of [[c, own] as const, ...c.others.map(o => [o, o.massMsun] as const)]) {
    const q = clusterQ(mass, o.ageMyr), d = Math.hypot(...o.centre.map((x, a) => x - c.centre[a]!)) * pcPerUnit;
    w += q; v += q * (d * d / 3 + CLUSTER_PC ** 2);
  }
  return Math.sqrt(v / Math.max(w, 1e-30));
};
/** Mass of the hottest living star of a cluster, Msun: first of the ranks in starsOf, if it still lives. */
const hottest = (massMsun: number, ageMyr: number, c?: Cluster) => {
  const dead = oldestMass(ageMyr);
  if (c?.drawn === undefined) return Math.min(starMass(massMsun, 0.5), dead);
  const rank = ranks(c);
  for (let k = 0; k < massMsun / 100 + 20; k++) { const m = starMass(massMsun, rank(k)); if (m <= dead) return Math.max(8, m); }
  return 8;
};
/** Mass of the star with this many above it, on average, in a cluster of this mass. */
export const starMass = (massMsun: number, rank: number) => 8 * (massMsun / 100 / rank) ** (1 / 1.35);
/** Ranks of a cluster's stars, most massive first, to be asked for in order: a Poisson process, so a small cluster may have no massive star at all. */
function ranks(c: Cluster) {
  if (c.drawn === undefined) return (k: number) => k + 0.5;
  let sum = 0, at = -1;
  return (k: number) => { while (at < k) sum -= Math.log(Math.max(1e-9, 1 - random(c.drawn!, c.key, 40000 + ++at))); return sum; };
}
/** Age at which a star of this mass dies, Myr (oldestMass turned round). */
const lifetime = (m: number) => 3 * (Math.min(m, 120) / 120) ** -0.75;
/** The same as FrontSource takes it. */
export const frontPast = (c: HiiCluster, p: ReturnType<typeof regionPast>): FrontPast => ({ light: p.light, blasts: p.blasts, coast: true, vent: true, outside: { eddy: c.eddy, pressure: c.pressure! } });
/** Age and past of a region's front, for FrontSource. */
export function frontAge(c: HiiCluster): { ageMyr: number; past?: FrontPast } {
  if (c.pressure === undefined) return { ageMyr: Math.max(c.ageMyr, 0.02) };
  const p = regionPast(c);
  return { ageMyr: p.ageMyr, past: frontPast(c, p) };
}
/**
 * A region's past: the light of all its clusters at each past time over today's, and the supernovae of the stars that are
 * missing from it now. Its clock starts with its oldest cluster.
 */
export function regionPast(c: HiiCluster): { ageMyr: number; light: number[]; blasts: [number, number][] } {
  const own = c.massMsun - c.others.reduce((a, o) => a + o.massMsun, 0), all = [[c, own] as const, ...c.others.map(o => [o, o.massMsun] as const)];
  const ageMyr = Math.max(0.02, ...all.map(([o]) => o.ageMyr)), at = (t: number) => all.reduce((a, [o, m]) => a + clusterQ(m, t - ageMyr + o.ageMyr), 0), now = Math.max(at(ageMyr), 1e-30);
  const light = Array.from({ length: PAST_LIGHT }, (_, i) => at(ageMyr * (i / (PAST_LIGHT - 1)) ** 2) / now), times: number[] = [];
  for (const [o, m] of all) {
    const rank = ranks(o);
    for (let k = 0; k < 4000; k++) {
      const star = starMass(m, rank(k)), t = lifetime(star);
      if (star < 8 || t >= o.ageMyr) break;
      times.push(ageMyr - o.ageMyr + t);
    }
  }
  times.sort((a, b) => a - b);
  // Few slots: neighbours in time go off as one.
  const blasts: [number, number][] = [], n = Math.min(PAST_BLASTS, times.length);
  for (let i = 0; i < n; i++) { const part = times.slice(Math.floor(i * times.length / n), Math.floor((i + 1) * times.length / n)); blasts.push([part.reduce((a, x) => a + x, 0) / part.length, part.length]); }
  return { ageMyr, light, blasts };
}
export const oldestMass = (ageMyr: number) => 120 * (Math.max(ageMyr, 3) / 3) ** (-1 / 0.75);
/** Effective temperature of a hydrogen-burning O star, K: 18 Msun 31.5 kK, 26 35.5, 37 41.5, 58 44.6 (Martins+2005 [recalled]). */
export const starTeff = (m: number) => {
  const M = [8, 18, 26, 37, 58, 120], T = [21000, 31500, 35500, 41500, 44600, 48000], x = Math.min(120, Math.max(8, m));
  const i = Math.min(4, Math.max(0, M.findIndex(v => v >= x) - 1));
  return T[i]! + (T[i + 1]! - T[i]!) * Math.log(x / M[i]!) / Math.log(M[i + 1]! / M[i]!);
};
/**
 * Share of a region's photons left where O++ gives way to O+, by its hottest star: a cool star has a small [O III] core or
 * none (zone runs of docs/objects/nebula-physics.md on cloud/nebula-physics, correction 8 [D there]).
 */
const o3Edge = (teff: number, log10U: number) => {
  const T = [30000, 32000, 36000, 40000, 45000, 50000], E = [1, 0.62, 0.42, 0.24, 0.11, 0.05], x = Math.min(50000, Math.max(30000, teff));
  const i = Math.min(4, Math.max(0, T.findIndex(v => v >= x) - 1));
  return Math.min(0.95, Math.max(0.03, (E[i]! + (E[i + 1]! - E[i]!) * (x - T[i]!) / (T[i + 1]! - T[i]!)) * 10 ** (-0.45 * (log10U + 2.3))));
};
/** Photons above 35.1 eV (O+ to O++) over those above 13.6 eV, of a black body [D]. */
export const hardShare = (teff: number) => {
  const n = (eV: number) => { const x = eV / (8.617e-5 * teff); return (x * x + 2 * x + 2) * Math.exp(-x); };
  return n(35.1) / n(13.6);
};

/** Part of the time that goes into gathering the clouds, before the clusters are placed in them. */
const GATHERING = .1;

/** usedQ: photons/s the mapped regions turn into lines. smoothQ: ionising light of clusters too faint for a nebula of their own; smoothUsed: what they turn into lines. diffuseQ: what the disc's thin gas turns into lines. massShare: the others' share of the young stars' mass. */
export interface HiiPopulation { clusters: HiiCluster[]; q: number; smoothQ: number; smoothUsed: number; /** What leaves the others' regions; diffuseQ holds it too. */ smoothLeaked: number; usedQ: number; diffuseQ: number; mass: number; massShare: number }
/**
 * Mean front radius expected, pc: the law for even gas times 2.6 Q49^-0.27 [M: 100 front maps; medians 2.3, 1.5, 1.3 and
 * 1.0 at Q49 2, 5, 17 and 50, single regions 0.5 to 4]. Bright clusters are born in the densest gas, faint ones leak out of it.
 */
export const meanFront = (c: { q: number; ageMyr: number }) => 2.6 * (c.q / 1e49) ** -0.27 * spitzer(c.q, CLOUD_N, c.ageMyr);
/**
 * A cluster whose stars stand inside a brighter one's front shares its region; outside, it has a front of its own, which
 * may overlap (hii_step opens the walls between). Brightest first, each front with what it has taken so far; the key
 * breaks ties, so the order of the list never matters. pc: scene units.
 */
export function shareFronts(clusters: readonly HiiCluster[], pc: number) {
  const regions: HiiCluster[] = [];
  for (const c of [...clusters].sort((a, b) => b.q - a.q || a.key - b.key)) {
    const host = regions.find(r => Math.hypot(...r.centre.map((x, a) => x - c.centre[a]!)) / pc < meanFront(r));
    if (host) { host.q += c.q; host.massMsun += c.massMsun; host.others.push(c); } else regions.push(c);
  }
  return regions;
}
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** Clouds one place can be drawn from (gather.wgsl GK_MAX): those that change the gas least there give way. */
export const MOST_CLOUDS = 8;
const nearest = (g: Gather[], at: readonly number[], pcs: number) => {
  if (g.length <= MOST_CLOUDS) return g;
  const kept = new Set([...g].map(x => ({ x, e: gatherEffect(x, apart(x.at, at) * pcs) })).sort((a, b) => b.e - a.e).slice(0, MOST_CLOUDS).map(o => o.x));
  return g.filter(x => kept.has(x));
};
/** Places tried in a cloud, for all its clusters together: a cloud's dense gas fills about a hundredth of it. */
const PLACES = 4000;
/** The least width at which gas is read for this, pc. */
const CLUMP_PC = 1;
/** Size (pc) of the gas a cluster forms from, where it must be dense: a clump of its stars over the share that become stars, by clumpColumn. */
const clumpSize = (massMsun: number) => { const m = massMsun / CLUMP_EFFICIENCY; return Math.max(CLUMP_PC, Math.sqrt(m / Math.PI / clumpColumn(m))); };
/** Then a walk from each place found: steps, and their length from and to, pc. */
const WALK = { n: 32, from: 8, to: 1 };
/**
 * Places for stars in a cloud, best first: drawn without putting back, each with chance n^1.5 (a constant share of the gas per
 * free-fall time, Krumholz & McKee 2005 [R], as birthplace.ts), from points spread evenly in the bound ball.
 */
function starPlaces(cloud: Gather, seed: number, key: number, pc: number, width: number, n: (p: V3, width: number) => number) {
  const out: { at: V3; order: number }[] = [];
  for (let i = 0; i < PLACES; i++) {
    const u = (a: number) => random(seed, key, 4 * i + a), z = 2 * u(0) - 1, f = 2 * Math.PI * u(1), s = Math.sqrt(1 - z * z), r = cloud.radius * Math.cbrt(u(2)) * pc;
    const at: V3 = [cloud.at[0] + r * s * Math.cos(f), cloud.at[1] + r * s * Math.sin(f), cloud.at[2] + r * z];
    out.push({ at, order: Math.log(Math.max(1e-300, u(3))) / Math.max(1e-30, n(at, width * pc) ** 1.5) });
  }
  return out.sort((a, b) => b.order - a.order).map(o => o.at);
}
/** The walk (Metropolis): each step is kept with chance (n / n before)^1.5, so places already drawn with chance n^1.5 stay so, and others come closer to it. */
function settle(at: V3, seed: number, key: number, pc: number, width: number, n: (p: V3, width: number) => number): { at: V3; n: number } {
  let best = at, was = n(at, width * pc);
  for (let i = 0; i < WALK.n; i++) {
    const u = (a: number) => random(seed, key, 600 + 4 * i + a), z = 2 * u(0) - 1, f = 2 * Math.PI * u(1), s = Math.sqrt(1 - z * z);
    const r = WALK.from * (WALK.to / WALK.from) ** (i / (WALK.n - 1)) * 2 * u(2) * pc;
    const p: V3 = [best[0] + r * s * Math.cos(f), best[1] + r * s * Math.sin(f), best[2] + r * z], now = n(p, width * pc);
    if (u(3) * was ** 1.5 < now ** 1.5) { best = p; was = now; }
  }
  return { at: best, n: was };
}
/** Clouds gather while their stars assemble and are gone when the last regions are [A: the end over 9 to 12 Myr]. */
const cloudThere = (ageMyr: number) => smooth(0, T_ASSEMBLE, ageMyr) * (1 - smooth(9, 12, ageMyr));
/**
 * What becomes of the photons of clusters that a seed has not drawn: the mean of the laws of leaks.ts over the cluster masses (as
 * many photons per factor of mass) and over the ages of a steady rate. used: turned into lines in their regions, leaked: outside.
 */
export const undrawnShares = (() => {
  let all = 0, used = 0, leaked = 0;
  const n = 60, top = Math.log(CLUSTER_MAX / CLUSTER_MIN);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const m = CLUSTER_MIN * Math.exp(top * (i + .5) / n), ageMyr = 12 * (j + .5) / n, w = clusterQ(m, ageMyr) / m, c = { q: Math.max(clusterQ(m, ageMyr), HII_MIN_Q), ageMyr };
    all += w; used += w * regionPhotons(c) / c.q; leaked += w * leakedPhotons(c) / c.q;
  }
  return { used: used / all, leaked: leaked / all };
})();
/**
 * Clusters bright enough for a nebula of their own. total: ionising photons/s that the star formation rate implies. What the drawn
 * clusters fall short of it is light of unresolved regions, spread as the young stars are; what they have too much comes off that light. fromDisc: their clouds are drawn from the disc's own gas; false: smooth
 * birth clouds on top of it, debited from the disc's ring.
 */
export function hiiClusters(gas: AnalyticDiscGas, dust: SceneDust, donors: readonly ObRootDonor[], { fromDisc = true, history = true, total, onShare }: { fromDisc?: boolean; history?: boolean; total?: number; /** How far it is, 0 to 1. */ onShare?: (share: number) => void } = {}): HiiPopulation {
  const layers = discLayers(gas, dust.plane), fast = fastField(dust), field: SceneField = (p, width, drawn) => fast(p[0], p[1], p[2], width, undefined, drawn), pcs = 1000 * gas.kpcPerUnit;
  const scene = (p: readonly number[], width: number) => layers.mean(p) * field(p as V3, width);
  const seed = gas.frame.params.seed >>> 0, clusters: HiiCluster[] = [];
  const pc = 1 / (1000 * gas.kpcPerUnit);
  let q = 0, smoothQ = 0, smoothUsed = 0, leaked = 0, smoothLeaked = 0, born = 0;
  const smooth = (c: { q: number; ageMyr: number }) => { smoothQ += c.q; smoothUsed += regionPhotons(c); smoothLeaked += leakedPhotons(c); };
  // Every cloud first: neighbours overlap, and a cluster must find its place in the gas as all of them leave it.
  const placeOf = (d: ObRootDonor) => d.positionHr.map((x, a) => x - d.movedHr[a]!) as V3, keyOf = (d: ObRootDonor) => 7919 * d.id.candidateIndex + 104729 * (d.id.generation ?? 0);
  const clouds = new Map<ObRootDonor, Gather>();
  let done = 0;
  if (fromDisc) for (const d of donors) {
    onShare?.(GATHERING * done++ / donors.length);
    if (d.ageMyr > 12 || clusterQ(clusterMass(d.birthMsun, 0), 1) < HII_MIN_Q) continue;
    // One with no cluster bright enough for a region of its own is not drawn.
    let lit = false, left = d.birthMsun;
    for (let k = 0; k < 400 && !lit && left > CLUSTER_MIN; k++) {
      const m = Math.min(left, clusterMass(d.birthMsun, k));
      if (clusterQ(m, 1) < HII_MIN_Q) break;
      left -= m; lit = clusterQ(m, d.ageMyr - SPREAD_MYR * random(seed, 1e6 + 512 * keyOf(d) + k, 0)) >= HII_MIN_Q;
    }
    if (!lit) continue;
    const site = placeOf(d), g = gather(site, d.birthMsun / CLOUD_EFFICIENCY, birthColumn(layers.pressure(site), Math.min(2.5, Math.max(-2.5, normal(seed, 2e8 + keyOf(d), 0)))), pcs, scene, cloudThere(d.ageMyr));
    if (g.pull > 0) clouds.set(d, g);
  }
  const drawnBy = [...clouds.values()], moves = new Map(drawnBy.map(g => [g, farthest(g)]));
  done = 0;
  for (const d of donors) {
    onShare?.(GATHERING + (1 - GATHERING) * done++ / donors.length);
    if (d.ageMyr > 12) continue;
    born += d.birthMsun;
    const slot = d.id.candidateIndex, key = keyOf(d), site = placeOf(d);
    const cloudPc = Math.cbrt(d.birthMsun / CLOUD_EFFICIENCY / (CLOUD_N * MSUN_PC3_PER_H)) / Math.sqrt(2 * Math.PI);
    const cloud = clouds.get(d), within = (pad: number) => drawnBy.filter(g => apart(g.at, site) * pcs < g.reach + cloud!.radius + pad);
    // Each cloud can move a point into the next one's reach.
    const round = cloud ? within(within(moves.get(cloud)!).reduce((a, g) => a + moves.get(g)!, 0)) : [];
    /** The gas with every cloud in place. */
    const there = (p: V3, width: number) => { const o = drawnGas(round, p, pcs); return o.dense * layers.mean(o.from) * field(o.from, width, o.drawn); };
    // Clusters form where the gathered gas is dense: both parts of its density decide between the places tried.
    const dense = cloud && ((p: V3, width: number) => {
      // None beyond the bound cloud.
      return apart(p, site) * pcs > cloud.radius ? 0 : there(p, width);
    });
    const here: HiiCluster[] = [], places = cloud ? starPlaces(cloud, seed, 3e8 + key, pc, clumpSize(clusterMass(d.birthMsun, 0)), there) : [];
    let left = d.birthMsun, drawn = 0;
    for (let k = 0; k < 400 && left > CLUSTER_MIN; k++) {
      const m = Math.min(left, clusterMass(d.birthMsun, k));
      if (clusterQ(m, 1) < HII_MIN_Q) break;
      left -= m;
      const i = 1e6 + 512 * key + k, age = d.ageMyr - SPREAD_MYR * random(seed, i, 0), now = clusterQ(m, age);
      drawn += now;
      if (now < 1e-3 * HII_MIN_Q) continue;
      const nPeak = BIRTH_N * Math.exp(BIRTH_SIGMA * Math.min(2.5, Math.max(-2.5, normal(seed, i, 1))));
      const flat = () => clump(dust, seed, i, [site[0], site[1], site[2] - dust.plane(site[0], site[1])], pc, [{ n: 24, scatter: k ? COMPLEX_SIGMA : 4, width: 5 }, { n: 12, scatter: 4, width: 1.5 }]);
      const wide = clumpSize(m), found = cloud && settle(places[here.length % PLACES]!, seed, i, pc, wide, dense!);
      const place: V3 = found ? found.at : ((p: V3) => [p[0], p[1], p[2] + dust.plane(p[0], p[1])])(flat());
      const clumpMsun = m / CLUMP_EFFICIENCY;
      // Its own motion, for its own age: one born late has not left yet.
      const gone = Math.max(0, freeMyr(age)) / Math.max(1e-9, freeMyr(d.ageMyr));
      const birth = clusterGas(gas.tables.profiles, Math.hypot(site[0], site[1]) * gas.kpcPerUnit, Math.max(0, age) / 1000, i);
      here.push({ ...birth && { elements: birth.elements }, ...(history ? { drawn: seed, pressure: layers.pressure(site) } : {}), key: i, others: [], id: `${slot}.${d.id.generation ?? 0}.${k}`, massMsun: m, ageMyr: age, q: now, logZ: birth ? birth.oh - regionOxygen(0) : d.logZSolar,
        centre: place.map((x, a) => x + gone * d.movedHr[a]!) as V3, cloudAt: site, cloudPc: cloud ? 0.6 * cloud.radius : cloudPc,
        ...(found ? { bornIn: [found.n, wide] as [number, number] } : {}), eddy: cloud ? boundEddy(cloud.column) : LARSON_KMS, nPeak: cloud ? 0 : nPeak, sigmaPc: cloud ? 1 : Math.cbrt(clumpMsun / (nPeak * MSUN_PC3_PER_H)) / Math.sqrt(2 * Math.PI) });
    }
    const regions = shareFronts(here, pc);
    const size = (c: HiiCluster) => spitzer(c.q, CLOUD_N, c.ageMyr), bright = regions.filter(r => r.q >= HII_MIN_Q);
    if (bright.length && cloud) bright.reduce((a, b) => size(b) > size(a) ? b : a).gather = cloud;
    else if (bright.length) bright.reduce((a, b) => size(b) > size(a) ? b : a).cloudGas = giantGas(cloudPc)
      + bright.reduce((s, c) => s + (2 * Math.PI) ** 1.5 * c.nPeak * c.sigmaPc ** 3, 0);
    for (const r of bright) r.around = d.luminosity1e6LsunR * r.massMsun / d.birthMsun;
    for (const r of regions) if (r.q >= HII_MIN_Q) { clusters.push(r); leaked += leakedPhotons(r); } else smooth(r);
    const rest = clusterQ(left, d.ageMyr);
    q += drawn + rest;
    // Many small clusters: each as bright as the faintest region with a nebula of its own.
    if (rest > 0) { const n = Math.max(1, rest / HII_MIN_Q), one = { q: rest / n, ageMyr: d.ageMyr }; smoothQ += rest; smoothUsed += n * regionPhotons(one); smoothLeaked += n * leakedPhotons(one); }
  }
  if (fromDisc) knowNeighbours(clusters, pcs, moves);
  const mass = clusters.reduce((a, c) => a + c.massMsun, 0);
  const drawn = { clusters, q, smoothQ, smoothUsed, smoothLeaked, diffuseQ: leaked + smoothLeaked, usedQ: clusters.reduce((a, c) => a + regionPhotons(c), 0), mass, massShare: mass / Math.max(born, 1) };
  return total === undefined ? drawn : balanced(drawn, total, leaked);
}
/** A cloud can move a point into the next one: each knows how far. */
function knowNeighbours(clusters: readonly HiiCluster[], pcs: number, moves: ReadonlyMap<Gather, number>) {
  const there = (g?: Gather) => g && g.pull > 0 ? [g] : [], all = clusters.flatMap(c => there(c.gather)), far = all.map(g => moves.get(g) ?? farthest(g));
  all.forEach((g, i) => { g.pad = Math.max(0, ...all.map((o, j) => i !== j && apart(g.at, o.at) * pcs < g.reach + o.reach + far[i]! + far[j]! ? far[j]! : 0)); });
  for (const c of clusters) { const far = frontReach(c); c.gathers = nearest(all.filter(g => apart(g.at, c.centre) * pcs < g.reach + g.pad! + far), c.centre, pcs); }
}
/** With the ionising light the star formation rate implies: the unresolved regions take what is owed or too much. */
export function balanced(h: HiiPopulation, total: number, leaked = h.diffuseQ - h.smoothLeaked): HiiPopulation {
  let { q, smoothQ, smoothUsed, smoothLeaked } = h;
  const owed = total - q;
  if (owed > 0) { smoothQ += owed; smoothUsed += owed * undrawnShares.used; smoothLeaked += owed * undrawnShares.leaked; q += owed; }
  else if (owed < 0 && smoothQ > 0) {
    const kept = Math.max(0, 1 + owed / smoothQ);
    q -= (1 - kept) * smoothQ; smoothQ *= kept; smoothUsed *= kept; smoothLeaked *= kept;
  }
  return { ...h, q, smoothQ, smoothUsed, smoothLeaked, diffuseQ: leaked + smoothLeaked };
}
/**
 * The same clusters in a disc of another thickness or warp than they were drawn in (makers/galaxy/physics/gas/flow/place-disc.ts): each complex goes as a whole with
 * its place there (`donors`), so that nothing in it is drawn anew. `drawn` is left as it is.
 */
export function carriedClusters(drawn: HiiPopulation, at: readonly ObRootDonor[], donors: readonly ObRootDonor[], kpcPerUnit: number, total?: number): HiiPopulation {
  const h = structuredClone(drawn), slot = (d: ObRootDonor) => `${d.id.candidateIndex}.${d.id.generation ?? 0}`, was = new Map(at.map(d => [slot(d), d]));
  const by = new Map(donors.map(d => { const o = was.get(slot(d)); return [slot(d), o ? d.positionHr.map((x, a) => x - o.positionHr[a]!) : [0, 0, 0]] as const; })), done = new Set<object>();
  const move = (o: object, key: 'centre' | 'at' | 'cloudAt', v: readonly number[]) => { const p = o as Record<string, V3>; p[key] = p[key]!.map((x, a) => x + v[a]!) as V3; };
  for (const c of h.clusters) {
    const v = by.get(c.id.split('.').slice(0, 2).join('.')) ?? [0, 0, 0];
    move(c, 'centre', v); move(c, 'cloudAt', v);
    for (const o of c.others) if (!done.has(o)) { done.add(o); move(o, 'centre', v); }
    if (c.gather && !done.has(c.gather)) { done.add(c.gather); move(c.gather, 'at', v); }
  }
  if (h.clusters.some(c => c.gathers)) knowNeighbours(h.clusters, 1000 * kpcPerUnit, new Map());
  return total === undefined ? h : balanced(h, total);
}

/** Rms size of a young cluster per axis, pc: they are 1-3 pc across (Portegies Zwart+2010 [M, recalled]). */
export const CLUSTER_PC = 1;
/** Single stars drawn per cluster at most; the rest of its light is a smooth core. */
const CLUSTER_STARS = 24;
/**
 * A cluster's brightest living stars. Kroupa's mass function has one star above 8 Msun per 100 Msun formed and
 * N(>m) ~ m^-1.35, so the k-th most massive follows from its rank; those past their lifetime
 * (120 Msun: 3 Myr, then t ~ m^-0.75 [recalled, within 20% of Ekstroem+2012 over 15-120 Msun]) are gone.
 * Red light ~ m^1.6 above 8 Msun and ~ m^3 below [A]: the stars below 8 Msun give 22.8 per star above it.
 * share: part of the cluster's light in the stars listed.
 */
function starsOf(c: Cluster, massMsun: number, seed: number) {
  const above8 = massMsun / 100, dead = oldestMass(c.ageMyr), rank = ranks(c);
  const stars: { at: V3; light: number }[] = [];
  let sum = 0, total = 22.8 * above8;
  for (let k = 0; k < (c.drawn === undefined ? above8 + 0.5 : 4000) && k < 4000; k++) {
    const m = starMass(massMsun, rank(k));
    if (m > dead) continue;
    if (c.drawn !== undefined && m < 8) break;
    const light = Math.min(m, 120) ** 1.6;
    total += light;
    if (stars.length >= CLUSTER_STARS) continue;
    sum += light;
    stars.push({ light, at: [0, 1, 2].map(a => CLUSTER_PC * normal(seed, c.key, 10 + 8 * k + 2 * a)) as V3 });
  }
  return { stars: stars.map(s => ({ at: s.at, light: s.light / total })), share: total > 0 ? sum / total : 0 };
}
/**
 * The same for all the clusters of a region: light as a share of the region's, places in pc from its centre, key: whose and which. Only
 * clusters bright enough for a region of their own: whether a small one lies inside a neighbour's front hangs on where the gas puts it, and
 * its stars would come and go with that.
 */
export function clusterStars(c: HiiCluster, seed: number, pcPerUnit: number) {
  const own = c.massMsun - c.others.reduce((a, o) => a + o.massMsun, 0), stars: { at: V3; light: number; key: number }[] = [];
  let share = 0;
  for (const [o, mass] of [[c, own] as const, ...c.others.map(o => [o, o.massMsun] as const)]) {
    if (clusterQ(mass, o.ageMyr) < HII_MIN_Q) continue;
    const part = starsOf(o, mass, seed), w = mass / c.massMsun;
    share += w * part.share;
    for (const s of part.stars) stars.push({ key: o.key, light: w * s.light, at: s.at.map((x, a) => x + (o.centre[a]! - c.centre[a]!) * pcPerUnit) as V3 });
  }
  return { stars, share };
}

/** Red light (1e6 Lsun r) of all the single stars above. */
export function clusterStarLum(ctx: GalaxyStructureContext) {
  if (!ctx.hii || !ctx.gas || ctx.params.enableCameraStars === false) return 0;
  const seed = ctx.params.seed >>> 0, unit = ctx.gas.ionised.mappedStars / ctx.hii.mass, pc = 1000 * ctx.gas.kpcPerUnit;
  return ctx.hii.clusters.reduce((a, c) => a + unit * c.massMsun * clusterStars(c, seed, pc).share, 0);
}

/** How far a front map looks, pc: past the clouds, and past where thin gas lets the light go (fronts reach 0.6-3.6 times the even-gas radius [M, 100 maps]). */
export const frontReach = (c: HiiCluster) => Math.max(8 * c.sigmaPc, 2.5 * c.cloudPc, 30, 5 * spitzer(c.q, CLOUD_N, c.ageMyr));

/** The scene's density structure: unit-mean field at a scene point and footprint (scene units). */
export type SceneField = (p: V3, footprint: number, drawn?: Drawn) => number;
/** Mean density of the disc gas, cm^-3, at a scene point. */
export type SceneMean = (p: V3) => number;

/**
 * Gas around a cluster: the scene's own field on the disc's mean gas plus two
 * smooth Gaussians, the cluster's birth clump and its complex's giant cloud:
 *   n = field x (mean + peak e^(-q/2) + giant (e^(-4.5 x^2) - e^-4.5)), x = distance / wide.
 * They add no structure of their own; their gas is taken out of the disc's dense clouds (prepareGasMaps).
 * The clump centre lies up the gradient of the gas, so the thin side opens.
 * All offsets in pc from the star. kept: share of the clouds' gas the disc could give.
 */
export interface BirthCloud { at: V3; sigma: number; peak: number; giantAt: V3; giantPeak: number; wide: number }
const apart = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
/** Farthest a cloud moves a point, pc. */
const farthest = (g: Gather) => { let m = 0; for (let i = 1; i < 40; i++) { const r = g.reach * i / 40; m = Math.max(m, gathered(g, r).from - r); } return m; };
export function birthCloud(c: HiiCluster, pcPerUnit: number, field: SceneField, mean: SceneMean, kept = 1): BirthCloud {
  const s = c.sigmaPc, u = 1 / pcPerUnit, g: V3 = [0, 0, 0];
  if (c.gathers) return { at: [0, 0, 0], sigma: s, peak: 0, giantPeak: 0, wide: c.gather?.reach ?? 0,
    giantAt: (c.gather?.at ?? c.cloudAt).map((x, a) => (x - c.centre[a]!) * pcPerUnit) as V3 };
  const at = (o: V3): V3 => [c.centre[0] + o[0] * u, c.centre[1] + o[1] * u, c.centre[2] + o[2] * u];
  for (let a = 0; a < 3; a++) for (const e of [-1, 1]) {
    const d: V3 = [0, 0, 0]; d[a] = 2 * e * s;
    g[a]! += e * Math.log(Math.max(1e-6, field(at(d), s * u) * mean(at(d))));
  }
  const n = Math.hypot(...g) || 1, cloud = g.map(x => x / n * OFFSET * s) as V3;
  const giantAt = c.cloudAt.map((x, a) => (x - c.centre[a]!) * pcPerUnit) as V3;
  // The peaks are densities of the clouds themselves, so the field's own height there is divided out.
  const giantField = Math.max(1, field(at(giantAt), c.cloudPc * u)), wide = CLOUD_SIGMAS * c.cloudPc;
  return { at: cloud, sigma: s, peak: kept * c.nPeak / Math.max(1, field(at(cloud), 2 * s * u)),
    giantAt, giantPeak: kept * CLOUD_N / giantField, wide };
}
export function birthGas(c: HiiCluster, pcPerUnit: number, field: SceneField, mean: SceneMean, kept = 1) {
  const b = birthCloud(c, pcPerUnit, field, mean, kept), u = 1 / pcPerUnit;
  const density: GasDensity = (d, r, width) => {
    const p: V3 = [c.centre[0] + d[0] * r * u, c.centre[1] + d[1] * r * u, c.centre[2] + d[2] * r * u];
    if (c.gathers) {
      const o = drawnGas(c.gathers, p, pcPerUnit);
      return o.dense * field(o.from, width * u, o.drawn) * mean(o.from);
    }
    const from = (o: V3) => (d[0] * r - o[0]) ** 2 + (d[1] * r - o[1]) ** 2 + (d[2] * r - o[2]) ** 2, g = from(b.giantAt);
    const x = g / b.wide ** 2;
    return field(p, width * u) * (mean(p)
      + b.peak * Math.exp(-0.5 * from(b.at) / b.sigma ** 2) + b.giantPeak * Math.max(0, Math.exp(-4.5 * x) - Math.exp(-4.5)) / (1 - Math.exp(-4.5)));
  };
  return { density, ...b };
}

// source: P/k = density times speed squared divided by the Boltzmann constant, from Msun pc^-3 (km/s)^2 to K cm^-3.
const PRESSURE_K = 1.98847e36 / 3.0856776e16 ** 3 / 1.380649e-17;
/**
 * The disc's gas at a scene point, before the dust field: H per cm^3, and pressure P/k in K cm^-3 (each phase's density
 * times its speed squared, so it falls with height as the gas does). plane: the midplane's height, scene units.
 */
export function discLayers(gas: AnalyticDiscGas, plane: (x: number, y: number) => number) {
  const g = gas.tables.profiles;
  const at = (p: readonly number[], speeds: boolean) => {
    const r = Math.hypot(p[0]!, p[1]!) * gas.kpcPerUnit, phi = Math.atan2(p[1]!, p[0]!), v = verticalAt(gas.tables.vertical, r);
    const z = (p[2]! - plane(p[0]!, p[1]!)) * 1000 * gas.kpcPerUnit, u = r / g.r25;
    const layer = (sigma: number, h: number) => sigma / (Math.sqrt(2 * Math.PI) * h) * Math.exp(-0.5 * (z / h) ** 2);
    const h2 = layer(gas.sigma('H2', r, phi), v.H2.rms), hi = layer(gas.sigma('HI', r, phi), v.HI.rms);
    return speeds ? PRESSURE_K * (h2 * dispersionH2(u, g) ** 2 + hi * dispersionHI(u) ** 2) : (h2 + hi) / MSUN_PC3_PER_H;
  };
  return { mean: (p: readonly number[]) => at(p, false), pressure: (p: readonly number[]) => at(p, true) };
}
/** Mean density of the disc's gas (H per cm^3), for `mean` above. */
export const discMean = (ctx: GalaxyStructureContext, gas: AnalyticDiscGas): SceneMean =>
  discLayers(gas, (x, y) => evalYoungMidplaneZ(ctx, Math.hypot(x, y), Math.atan2(y, x))).mean;

export interface MappedStars { logAge: number; logZ: number; light1e6LsunR: number }
export function mappedStars(ctx: GalaxyStructureContext): MappedStars[] {
  const hii = ctx.hii, all = ctx.gas?.ionised?.mappedStars ?? 0;
  return hii && all > 0 && hii.mass > 0 ? hii.clusters.map(c => ({ logAge: 6 + Math.log10(1 + c.ageMyr), logZ: c.logZ, light1e6LsunR: all * c.massMsun / hii.mass })) : [];
}
