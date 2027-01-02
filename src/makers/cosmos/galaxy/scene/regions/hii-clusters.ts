import * as det from '../../../../../core/math/det';
import { lightSpeedCmS, parsecM } from '../../../../../core/physics/constants';
import { lineAbundance } from '../../physics/gas/light/line-abundance';
import { clusterGas } from '../../physics/cluster-gas';
import { clump, type SceneDust } from '../../physics/gas/birthplace';
import { fastField } from '../../physics/dust/fast-field';
import { gamerOf } from '../../physics/dust/field';
import { LUT_N, gamerSpectrum, type Drawn } from '../../physics/dust/gamer';
import { birthColumn, drawnGas, gather, gatherPoint, type Gather } from '../../physics/gas/gather';
import { atOnce } from '../../slices';
import { boundEddy, LARSON_KMS } from '../../physics/nebular/regions/stir';
import type { AnalyticDiscGas } from '../../physics/gas/field';
import { denseO3, gridLogU, nebularLines, stromgrenLogU } from '../../physics/gas/light/nebula';
import { leakedPhotons, leftByDust, regionPhotons } from '../../physics/nebular/regions/leaks';
import { PC_CM } from '../../physics/gas/light/ionisation';
import { params as gasParams } from '../../physics/data/params';
import {
  clusterQ,
  ionisedDensity,
  MSUN_PC3_PER_H,
  spitzer,
  PAST_BLASTS,
  PAST_LIGHT,
  type FrontPast,
  type GasDensity,
  freeMyr,
} from '../../physics/nebular/regions/front';
import { dispersionH2, dispersionHI, verticalAt } from '../../physics/gas/flow/vertical';
import { type GalaxyStructureContext } from '../../subsystems/galaxy-field';
import { evalYoungMidplaneZ } from '../../subsystems/disc/warp';
import type { ObRootDonor } from '../../subsystems/stars/star-clusters';
import { PLACES, clumpSize, starPlaces, settle, cloudThere, knowNeighbours, balanced } from './neighbours';
import { starMass, ranks, lifetime, oldestMass, o3Edge, hardShare, clusterSources } from './sources';
import { HII_MIN_Q, CLUMP_EFFICIENCY, CLOUD_N, CLOUD_EFFICIENCY, normal, clusterMass } from './birth';
import { apart, farthest } from './reach';
import { cloudFastBound, cloudMeanBound, fastRowMax, ringBounds } from './cloud-bounds';
import type { Cluster, HiiCluster, HiiPopulation, LineMix } from './population';

export * from './birth';
export * from './population';
export * from './reach';
export * from './undrawn';

type V3 = [number, number, number];
// source: 3D Gaussian with rms radius 60 pc.
export const COMPLEX_SIGMA = 60 / Math.sqrt(3);
const CLOUD_SIGMAS = 3;
// source: Integral of birthGas profile, 14.6 σ³.
export const giantGas = (sigma: number) => 14.6 * CLOUD_N * det.whole(sigma, 3);
// source: ESTIMATE, bowls not balls
const OFFSET = 1;

export { leakedPhotons, regionPhotons } from '../../physics/nebular/regions/leaks';

/**
 * Share of a region's volume its ionised gas fills. Dense gas is as dense in small regions as in wide ones, so it falls
 * about as R^-2 (58 regions of NGC 6946 with both densities: R^-1.8 to R^-2.2, scatter of ten times either way, Cedres+2013 [M]). At 30 pc:
 * 0.03, the middle of 0.01-0.1 (Kennicutt 1984 [M, recalled], giant regions); [S II] densities alone would give ten times
 * less there, as they see only the densest gas. Bounds [A]: 0.01 and 0.3.
 */
const filling = (rPc: number) => Math.min(0.3, Math.max(0.01, 0.03 * det.whole((30 / rPc), 2)));
export const regionOxygen = (logZ: number) => gasParams.solarOH + logZ;

export function lineMix(c: Pick<HiiCluster, 'key' | 'centre' | 'drawn' | 'q' | 'ageMyr' | 'logZ' | 'massMsun' | 'others' | 'lines' | 'elements'>): LineMix {
  if (c.lines) return c.lines;
  const q = leftByDust(c.q), R = 1.4 * spitzer(c.q, CLOUD_N, c.ageMyr);
  const n = ionisedDensity(q, R) / Math.sqrt(filling(R)), edgeU = det.log10(q / (4 * Math.PI * det.whole((R * PC_CM), 2) * n * lightSpeedCmS)), u = gridLogU(edgeU);
  const ownGas = c.elements && lineAbundance(regionOxygen(c.logZ), c.elements);
  const at = (log10U: number, ageMyr: number, logZ: number | null, neCm3 = 100) => {
    const l = nebularLines({ q: 1, log10U, oh: regionOxygen(logZ ?? 0), abundance: logZ === null ? undefined : ownGas, ageYr: 1e6 * Math.max(ageMyr, 0.1), neCm3 });
    return [l.OIII5007 / l.Ha, l.NII6584 / l.Ha, (l.SII6716 + l.SII6731) / l.Ha] as const;
  };
  const own = c.massMsun - c.others.reduce((a, o) => a + o.massMsun, 0);
  const hot = Math.max(hottest(own, c.ageMyr, c), ...c.others.map(o => hottest(o.massMsun, o.ageMyr, o)));
  const full = at(u, c.ageMyr, c.logZ), thinO3 = full[0] * Math.min(1, hardShare(starTeff(hot)) / hardShare(starTeff(hottest(1e4, c.ageMyr)))), o3 = thinO3 * denseO3(n, starTeff(hot));
  let low = u;
  while (low > -4 && at(low, c.ageMyr, c.logZ)[0] > thinO3) low -= 0.05;
  const [, n2, thin] = at(low, c.ageMyr, c.logZ), ref = at(gridLogU(stromgrenLogU(1e50, 10)), 2, null, 10);
  // source: tables/zones.json (30, 300, 5000 cm^-3)
  const s2 = thin * 0.72 / (1 + n / 2100);
  const edge = o3Edge(starTeff(hot), edgeU + det.log10(2.25));
  return { high: o3 / ref[0], low: n2 / ref[1], rim: s2 / ref[2], edge, ...meanShares(edge), log10U: u, n, o3, n2, s2, hot };
}
export const highShare = (s: number, rho: number, x: number, edge: number) => {
  const r = det.cbrt(1 - edge) / rho, X = s / edge * r * r / x;
  return X * X / (1 + X * X);
};
// source: fit to cloud/nebula-physics tables/zones.json (rms 36% [S II], 24% [N II])
export const lowShare = (s: number, high: number) => (1 - high) / (1 + s / LOW_DEPTH);
export const rimShare = (s: number) => 1 / (1 + s / RIM_DEPTH);
const LOW_DEPTH = 0.15, RIM_DEPTH = 0.028;
export const RIM_MEAN = RIM_DEPTH * det.log(1 + 1 / RIM_DEPTH);
const meanShares = (edge: number) => {
  let mean = 0, meanLow = 0;
  for (let i = 0; i < 40; i++) for (const [z, w] of [[-1.7321, 1 / 6], [0, 2 / 3], [1.7321, 1 / 6]] as const) {
    const s = (i + 0.5) / 40, h = highShare(s, det.cbrt(1 - s), det.exp(0.9 * z), edge);
    mean += w * h / 40; meanLow += w * lowShare(s, h) / 40;
  }
  return { mean: Math.max(mean, 0.02), meanLow };
};
export const sourceSpread = (c: HiiCluster, pcPerUnit: number) => {
  let w = 0, v = 0;
  const own = c.massMsun - c.others.reduce((a, o) => a + o.massMsun, 0);
  for (const [o, mass] of [[c, own] as const, ...c.others.map(o => [o, o.massMsun] as const)]) {
    const q = clusterQ(mass, o.ageMyr), d = det.hypot(...o.centre.map((x, a) => x - c.centre[a]!)) * pcPerUnit;
    w += q; v += q * (d * d / 3 + (CLUSTER_PC * CLUSTER_PC));
  }
  return Math.sqrt(v / Math.max(w, 1e-30));
};
const hottest = (massMsun: number, ageMyr: number, c?: Cluster) => {
  const dead = oldestMass(ageMyr);
  if (c?.drawn === undefined) return Math.min(starMass(massMsun, 0.5), dead);
  const rank = ranks(c);
  for (let k = 0; k < massMsun / 100 + 20; k++) { const m = starMass(massMsun, rank(k)); if (m <= dead) return Math.max(8, m); }
  return 8;
};
export const frontPast = (c: HiiCluster, p: ReturnType<typeof regionPast>): FrontPast => ({ light: p.light,
  blasts: p.blasts, coast: true, vent: true, outside: { eddy: c.eddy, pressure: c.pressure! } });
export function frontAge(c: HiiCluster): { ageMyr: number; past?: FrontPast } {
  if (c.pressure === undefined) return { ageMyr: Math.max(c.ageMyr, 0.02) };
  const p = regionPast(c);
  return { ageMyr: p.ageMyr, past: frontPast(c, p) };
}
export function regionPast(c: Cluster & Pick<HiiCluster, 'others'>): { ageMyr: number; light: number[]; blasts: [number, number][] } {
  const own = c.massMsun - c.others.reduce((a, o) => a + o.massMsun, 0), all = [[c, own] as const, ...c.others.map(o => [o, o.massMsun] as const)];
  const ageMyr = Math.max(0.02, ...all.map(([o]) => o.ageMyr)), at = (t: number) => all.reduce((a, [o, m]) => a + clusterQ(m, t - ageMyr + o.ageMyr), 0), now = Math.max(at(ageMyr), 1e-30);
  const light = Array.from({ length: PAST_LIGHT }, (_, i) => at(ageMyr * det.whole((i / (PAST_LIGHT - 1)), 2)) / now), times: number[] = [];
  for (const [o, m] of all) {
    const rank = ranks(o);
    for (let k = 0; k < 4000; k++) {
      const star = starMass(m, rank(k)), t = lifetime(star);
      if (star < 8 || t >= o.ageMyr) break;
      times.push(ageMyr - o.ageMyr + t);
    }
  }
  times.sort((a, b) => a - b);
  const blasts: [number, number][] = [], n = Math.min(PAST_BLASTS, times.length);
  for (let i = 0; i < n; i++) {
    const part = times.slice(Math.floor(i * times.length / n), Math.floor((i + 1) * times.length / n));
    blasts.push([part.reduce((a, x) => a + x, 0) / part.length, part.length]);
  }
  return { ageMyr, light, blasts };
}

const GATHERING = .1;

export const meanFront = (c: { q: number; ageMyr: number }) => 2.6 * det.pow((c.q / 1e49), -0.27) * spitzer(c.q, CLOUD_N, c.ageMyr);
export function shareFronts(clusters: readonly HiiCluster[], pc: number) {
  const regions: HiiCluster[] = [];
  for (const c of [...clusters].sort((a, b) => b.q - a.q || a.key - b.key)) {
    const host = regions.find(r => det.hypot(...r.centre.map((x, a) => x - c.centre[a]!)) / pc < meanFront(r));
    if (host) { host.q += c.q; host.massMsun += c.massMsun; host.others.push(c); } else regions.push(c);
  }
  return regions;
}
// source: ESTIMATE, Martins+2005 recalled (K)
export const starTeff = (m: number) => {
  const M = [8, 18, 26, 37, 58, 120], T = [21000, 31500, 35500, 41500, 44600, 48000], x = Math.min(120, Math.max(8, m));
  const i = Math.min(4, Math.max(0, M.findIndex(v => v >= x) - 1));
  return T[i]! + (T[i + 1]! - T[i]!) * det.log(x / M[i]!) / det.log(M[i + 1]! / M[i]!);
};

export function hiiClusters(gas: AnalyticDiscGas, dust: SceneDust, donors: readonly ObRootDonor[], opts?: {
  fromDisc?: boolean;
  history?: boolean;
  total?: number;
  onShare?: (share: number) => void;
}): HiiPopulation {
  return atOnce(hiiClustersSteps(gas, dust, donors, opts));
}

export function* hiiClustersSteps(gas: AnalyticDiscGas, dust: SceneDust, donors: readonly ObRootDonor[], { fromDisc = true, history = true, total, onShare }: {
  fromDisc?: boolean;
  history?: boolean;
  total?: number;
  onShare?: (share: number) => void;
} = {}): Generator<void, HiiPopulation> {
  const layers = discLayers(gas, dust.plane), fast = fastField(dust), field: SceneField = (p, width, drawn) => fast(p[0], p[1], p[2], width, undefined, drawn), pcs = 1000 * gas.kpcPerUnit;
  const { f } = gamerSpectrum(gamerOf(dust), dust.ratio);
  const fastScale = f.map(x => x / dust.topPeriod);
  const fastPeaks = fastRowMax(gamerOf(dust), dust.ratio);
  const gasBounds = ringBounds(gas);
  const scene = (p: readonly number[], width: number) => layers.mean(p) * field(p as V3, width);
  const seed = gas.frame.params.seed >>> 0, clusters: HiiCluster[] = [];
  const pc = 1 / (1000 * gas.kpcPerUnit);
  let q = 0, smoothQ = 0, smoothUsed = 0, leaked = 0, smoothLeaked = 0, born = 0;
  const smooth = (c: { q: number; ageMyr: number }) => { smoothQ += c.q; smoothUsed += regionPhotons(c); smoothLeaked += leakedPhotons(c); };
  const placeOf = (d: ObRootDonor) => d.positionHr.map((x, a) => x - d.movedHr[a]!) as V3, keyOf = (d: ObRootDonor) => 7919 * d.id.candidateIndex + 104729 * (d.id.generation ?? 0);
  const clouds = new Map<ObRootDonor, Gather>();
  const active = donors.filter(d => d.ageMyr <= 12).map(d => {
    const key = keyOf(d);
    return { d, key, ...clusterSources(d, seed, key) };
  });
  let done = 0;
  if (fromDisc) for (const { d, key, sources } of active) {
    onShare?.(GATHERING * done++ / active.length);
    if (!sources.some(source => source.now >= HII_MIN_Q)) continue;
    const site = placeOf(d),
      g = gather(site, d.birthMsun / CLOUD_EFFICIENCY, birthColumn(layers.pressure(site), Math.min(2.5, Math.max(-2.5, normal(seed, 2e8 + key, 0)))), pcs, scene, cloudThere(d.ageMyr), dust.hand);
    if (g.pull > 0) clouds.set(d, g);
    yield;
  }
  const drawnBy = [...clouds.values()], moves = new Map(drawnBy.map(g => [g, farthest(g)]));
  const gatherScratch = new Float64Array(6);
  const fromScratch: V3 = [0, 0, 0];
  const atScratch: V3 = [0, 0, 0];
  const drawnScratch: Drawn = { at: atScratch, inner: 0, stretch: 1 };
  done = 0;
  for (const { d, key, left, drawn, sources } of active) {
    onShare?.(GATHERING + (1 - GATHERING) * done++ / active.length);
    born += d.birthMsun;
    const slot = d.id.candidateIndex, site = placeOf(d);
    const cloudPc = det.cbrt(d.birthMsun / CLOUD_EFFICIENCY / (CLOUD_N * MSUN_PC3_PER_H)) / Math.sqrt(2 * Math.PI);
    const cloud = clouds.get(d), within = (pad: number) => drawnBy.filter(g => apart(g.at, site) * pcs < g.reach + cloud!.radius + pad);
    const round = cloud ? within(within(moves.get(cloud)!).reduce((a, g) => a + moves.get(g)!, 0)) : [];
    const padPc = cloud ? cloud.radius + round.reduce((a, g) => a + g.reach, 0) : 0;
    const meanBound = cloud ? cloudMeanBound(gas, gasBounds, site, padPc) : 0;
    const allBandsCap = det.exp(fastPeaks[0]! + fastPeaks[LUT_N]! + fastPeaks[2 * LUT_N]! + fastPeaks[3 * LUT_N]!) * 1.001;
    const fastCapFor = (width: number) => cloudFastBound(dust, fastScale, fastPeaks, width, 1);
    const placeWidth = cloud ? clumpSize(clusterMass(d.birthMsun, 0)) : 0;
    const placeFastCap = cloud ? fastCapFor(placeWidth * pc) : 0;
    const evalDrawn = (p: V3, width: number, minNeeded: number, fastCap: number) => {
      gatherScratch[0] = p[0]; gatherScratch[1] = p[1]; gatherScratch[2] = p[2];
      gatherScratch[3] = 1; gatherScratch[4] = 1; gatherScratch[5] = 0;
      for (let gi = 0; gi < round.length; gi++) {
        fromScratch[0] = gatherScratch[0]!; fromScratch[1] = gatherScratch[1]!; fromScratch[2] = gatherScratch[2]!;
        gatherPoint(round[gi]!, fromScratch, pcs, gatherScratch);
      }
      const denseVal = gatherScratch[3]!;
      const cap = gatherScratch[4]! >= 1 ? fastCap : cloudFastBound(dust, fastScale, fastPeaks, width, Math.max(0, gatherScratch[4]!));
      if (minNeeded > 1e-20 && denseVal * meanBound * Math.min(cap, allBandsCap) < minNeeded) return 0;
      fromScratch[0] = gatherScratch[0]!; fromScratch[1] = gatherScratch[1]!; fromScratch[2] = gatherScratch[2]!;
      const base = denseVal * layers.mean(fromScratch);
      if (minNeeded > 1e-20 && base * Math.min(cap, allBandsCap) < minNeeded) return 0;
      atScratch[0] = p[0]; atScratch[1] = p[1]; atScratch[2] = p[2];
      const inner = gatherScratch[5]! > 0 ? 1 / Math.sqrt(gatherScratch[5]!) : 0;
      drawnScratch.inner = inner;
      drawnScratch.stretch = gatherScratch[4]!;
      return base * fast(fromScratch[0], fromScratch[1], fromScratch[2], width, undefined, drawnScratch);
    };
    const therePlaces = (p: V3, width: number, minNeeded = 0) => evalDrawn(p, width, minNeeded, placeFastCap);
    const here: HiiCluster[] = [], places = cloud ? starPlaces(cloud, seed, 3e8 + key, pc, placeWidth, therePlaces, sources.length, dust.hand) : [];
    for (const { k, m, i, age, now, nPeak } of sources) {
      let place: V3;
      let found: { at: V3; n: number } | undefined;
      const wide = clumpSize(m);
      if (cloud) {
        const settleFastCap = fastCapFor(wide * pc);
        const dense = (p: V3, width: number, minNeeded = 0) =>
          apart(p, site) * pcs > cloud.radius ? 0 : evalDrawn(p, width, minNeeded, settleFastCap);
        found = settle(places[here.length % PLACES]!, seed, i, pc, wide, dense, dust.hand);
        place = found.at;
      } else {
        const p = clump(dust, seed, i, [site[0], site[1], site[2] - dust.plane(site[0], site[1])], pc, [{ n: 24, scatter: k ? COMPLEX_SIGMA : 4, width: 5 }, { n: 12, scatter: 4, width: 1.5 }]);
        place = [p[0], p[1], p[2] + dust.plane(p[0], p[1])];
      }
      const clumpMsun = m / CLUMP_EFFICIENCY;
      const gone = Math.max(0, freeMyr(age)) / Math.max(1e-9, freeMyr(d.ageMyr));
      const birth = clusterGas(gas.tables.profiles, det.hypot(site[0], site[1]) * gas.kpcPerUnit, Math.max(0, age) / 1000, i);
      here.push({ ...birth && { elements: birth.elements },
        ...(history ? { drawn: seed, pressure: layers.pressure(site) } : {}), key: i, others: [],
        id: `${slot}.${d.id.generation ?? 0}.${k}`, massMsun: m, ageMyr: age, q: now,
        logZ: birth ? birth.oh - regionOxygen(0) : d.logZSolar,
        centre: place.map((x, a) => x + gone * d.movedHr[a]!) as V3, cloudAt: site, cloudPc: cloud ? 0.6 * cloud.radius : cloudPc,
        ...(found ? { bornIn: [found.n, wide] as [number, number] } : {}),
        eddy: cloud ? boundEddy(cloud.column) : LARSON_KMS, nPeak: cloud ? 0 : nPeak,
        sigmaPc: cloud ? 1 : det.cbrt(clumpMsun / (nPeak * MSUN_PC3_PER_H)) / Math.sqrt(2 * Math.PI) });
    }
    const regions = shareFronts(here, pc);
    const size = (c: HiiCluster) => spitzer(c.q, CLOUD_N, c.ageMyr), bright = regions.filter(r => r.q >= HII_MIN_Q);
    if (bright.length && cloud) bright.reduce((a, b) => size(b) > size(a) ? b : a).gather = cloud;
    else if (bright.length) bright.reduce((a, b) => size(b) > size(a) ? b : a).cloudGas = giantGas(cloudPc)
      + bright.reduce((s, c) => s + det.pow((2 * Math.PI), 1.5) * c.nPeak * det.whole(c.sigmaPc, 3), 0);
    for (const r of bright) r.around = d.luminosity1e6LsunR * r.massMsun / d.birthMsun;
    for (const r of regions) if (r.q >= HII_MIN_Q) { clusters.push(r); leaked += leakedPhotons(r); } else smooth(r);
    const rest = clusterQ(left, d.ageMyr);
    q += drawn + rest;
    if (rest > 0) { const n = Math.max(1, rest / HII_MIN_Q), one = { q: rest / n, ageMyr: d.ageMyr }; smoothQ += rest; smoothUsed += n * regionPhotons(one); smoothLeaked += n * leakedPhotons(one); }
    yield;
  }
  if (fromDisc) knowNeighbours(clusters, pcs, moves);
  const mass = clusters.reduce((a, c) => a + c.massMsun, 0);
  const result = {
    clusters, q, smoothQ, smoothUsed, smoothLeaked, diffuseQ: leaked + smoothLeaked,
    usedQ: clusters.reduce((a, c) => a + regionPhotons(c), 0), mass, massShare: mass / Math.max(born, 1)
  };
  return total === undefined ? result : balanced(result, total, leaked);
}

// source: ESTIMATE, Portegies Zwart+2010 recalled (1-3 pc)
export const CLUSTER_PC = 1;
const CLUSTER_STARS = 24;
// source: Kroupa IMF; ESTIMATE Ekstroem+2012 recalled (<20%) and L(m)
function starsOf(c: Cluster, massMsun: number, seed: number, hand: 1 | -1) {
  const above8 = massMsun / 100, dead = oldestMass(c.ageMyr), rank = ranks(c);
  const stars: { at: V3; light: number }[] = [];
  let sum = 0, total = 22.8 * above8;
  for (let k = 0; k < (c.drawn === undefined ? above8 + 0.5 : 4000) && k < 4000; k++) {
    const m = starMass(massMsun, rank(k));
    if (m > dead) continue;
    if (c.drawn !== undefined && m < 8) break;
    const light = det.pow(Math.min(m, 120), 1.6);
    total += light;
    if (stars.length >= CLUSTER_STARS) continue;
    sum += light;
    stars.push({ light, at: [0, 1, 2].map(a => (a === 1 ? hand : 1) * CLUSTER_PC * normal(seed, c.key, 10 + 8 * k + 2 * a)) as V3 });
  }
  return { stars: stars.map(s => ({ at: s.at, light: s.light / total })), share: total > 0 ? sum / total : 0 };
}
export function clusterStars(c: HiiCluster, seed: number, pcPerUnit: number, hand: 1 | -1 = 1) {
  const own = c.massMsun - c.others.reduce((a, o) => a + o.massMsun, 0), stars: { at: V3; light: number; key: number }[] = [];
  let share = 0;
  for (const [o, mass] of [[c, own] as const, ...c.others.map(o => [o, o.massMsun] as const)]) {
    if (clusterQ(mass, o.ageMyr) < HII_MIN_Q) continue;
    const part = starsOf(o, mass, seed, hand), w = mass / c.massMsun;
    share += w * part.share;
    for (const s of part.stars) stars.push({ key: o.key, light: w * s.light, at: s.at.map((x, a) => x + (o.centre[a]! - c.centre[a]!) * pcPerUnit) as V3 });
  }
  return { stars, share };
}

export function clusterStarLum(ctx: GalaxyStructureContext) {
  if (!ctx.hii || !ctx.gas || ctx.params.enableCameraStars === false) return 0;
  const seed = ctx.params.seed >>> 0, unit = ctx.gas.ionised.mappedStars / ctx.hii.mass, pc = 1000 * ctx.gas.kpcPerUnit;
  return ctx.hii.clusters.reduce((a, c) => a + unit * c.massMsun * clusterStars(c, seed, pc).share, 0);
}

export type SceneField = (p: V3, footprint: number, drawn?: Drawn) => number;
export type SceneMean = (p: V3) => number;

// source: prepareGasMaps, Gaussian birth clump plus the truncated giant cloud exp(−4.5 x²) − exp(−4.5) at fractional radius x.
export interface BirthCloud { at: V3; sigma: number; peak: number; giantAt: V3; giantPeak: number; wide: number }
export function birthCloud(c: HiiCluster, pcPerUnit: number, field: SceneField, mean: SceneMean, kept = 1): BirthCloud {
  const s = c.sigmaPc, u = 1 / pcPerUnit, g: V3 = [0, 0, 0];
  if (c.gathers) return { at: [0, 0, 0], sigma: s, peak: 0, giantPeak: 0, wide: c.gather?.reach ?? 0,
    giantAt: (c.gather?.at ?? c.cloudAt).map((x, a) => (x - c.centre[a]!) * pcPerUnit) as V3 };
  const at = (o: V3): V3 => [c.centre[0] + o[0] * u, c.centre[1] + o[1] * u, c.centre[2] + o[2] * u];
  for (let a = 0; a < 3; a++) for (const e of [-1, 1]) {
    const d: V3 = [0, 0, 0]; d[a] = 2 * e * s;
    g[a]! += e * det.log(Math.max(1e-6, field(at(d), s * u) * mean(at(d))));
  }
  const n = det.hypot(...g) || 1, cloud = g.map(x => x / n * OFFSET * s) as V3;
  const giantAt = c.cloudAt.map((x, a) => (x - c.centre[a]!) * pcPerUnit) as V3;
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
    const from = (o: V3) => det.whole((d[0] * r - o[0]), 2) + det.whole((d[1] * r - o[1]), 2) + det.whole((d[2] * r - o[2]), 2), g = from(b.giantAt);
    const x = g / det.whole(b.wide, 2);
    return field(p, width * u) * (mean(p)
      + b.peak * det.exp(-0.5 * from(b.at) / det.whole(b.sigma, 2)) + b.giantPeak * Math.max(0, det.exp(-4.5 * x) - det.exp(-4.5)) / (1 - det.exp(-4.5)));
  };
  return { density, ...b };
}

// source: P/k = density times speed squared divided by the Boltzmann constant, from Msun pc^-3 (km/s)^2 to K cm^-3.
const PRESSURE_K = 1.98847e36 / det.whole(parsecM, 3) / 1.380649e-17;
// source: Phase pressure from density times velocity dispersion squared.
export function discLayers(gas: AnalyticDiscGas, plane: (x: number, y: number) => number) {
  const g = gas.tables.profiles;
  const at = (p: readonly number[], speeds: boolean) => {
    const r = det.hypot(p[0]!, p[1]!) * gas.kpcPerUnit, phi = det.atan2(p[1]!, p[0]!), v = verticalAt(gas.tables.vertical, r);
    const z = (p[2]! - plane(p[0]!, p[1]!)) * 1000 * gas.kpcPerUnit, u = r / g.r25;
    const layer = (sigma: number, h: number) => sigma / (Math.sqrt(2 * Math.PI) * h) * det.exp(-0.5 * det.whole((z / h), 2));
    const h2 = layer(gas.sigma('H2', r, phi), v.H2.rms), hi = layer(gas.sigma('HI', r, phi), v.HI.rms);
    return speeds ? PRESSURE_K * (h2 * det.whole(dispersionH2(u, g), 2) + hi * det.whole(dispersionHI(u), 2)) : (h2 + hi) / MSUN_PC3_PER_H;
  };
  return { mean: (p: readonly number[]) => at(p, false), pressure: (p: readonly number[]) => at(p, true) };
}
export const discMean = (ctx: GalaxyStructureContext, gas: AnalyticDiscGas): SceneMean =>
  discLayers(gas, (x, y) => evalYoungMidplaneZ(ctx, det.hypot(x, y), det.atan2(y, x))).mean;

export interface MappedStars { logAge: number; logZ: number; light1e6LsunR: number }
export function mappedStars(ctx: GalaxyStructureContext): MappedStars[] {
  const hii = ctx.hii, all = ctx.gas?.ionised?.mappedStars ?? 0;
  return hii && all > 0 && hii.mass > 0 ? hii.clusters.map(c => ({ logAge: 6 + det.log10(1 + c.ageMyr), logZ: c.logZ, light1e6LsunR: all * c.massMsun / hii.mass })) : [];
}
