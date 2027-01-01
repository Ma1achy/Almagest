import * as det from '../../../../../core/math/det';
import { smoothstep01 as smooth } from '../../../../../core/math/smooth';
import { gatherEffect, clumpColumn, type Gather } from '../../physics/gas/gather';
import { random } from '../../physics/gas/clouds';
import { T_ASSEMBLE } from '../../physics/nebular/regions/front';
import type { ObRootDonor } from '../../subsystems/stars/star-clusters';
import type { Vec3 as V3 } from '../../../../../core/physics/frames/coordinates';
import { CLUMP_EFFICIENCY } from './birth';
import type { HiiCluster, HiiPopulation } from './population';
import { frontReach, apart, farthest } from './reach';
import { undrawnShares } from './undrawn';

// source: GK_MAX in gather.wgsl.
export const MOST_CLOUDS = 8;
const nearest = (g: Gather[], at: readonly number[], pcs: number) => {
  if (g.length <= MOST_CLOUDS) return g;
  const kept = new Set([...g].map(x => ({ x, e: gatherEffect(x, apart(x.at, at) * pcs) })).sort((a, b) => b.e - a.e).slice(0, MOST_CLOUDS).map(o => o.x));
  return g.filter(x => kept.has(x));
};
export const PLACES = 4000;
const CLUMP_PC = 1;
export const clumpSize = (massMsun: number) => { const m = massMsun / CLUMP_EFFICIENCY; return Math.max(CLUMP_PC, Math.sqrt(m / Math.PI / clumpColumn(m))); };
const WALK = { n: 32, from: 8, to: 1 };
/**
 * Places for stars in a cloud, best first: drawn without putting back, each with chance n^1.5 (a constant share of the gas per
 * free-fall time, Krumholz & McKee 2005 [R], as birthplace.ts), from points spread evenly in the bound ball.
 */
export function starPlaces(
  cloud: Gather,
  seed: number,
  key: number,
  pc: number,
  width: number,
  n: (p: V3, width: number, minNeeded?: number) => number,
  need = PLACES,
  hand: 1 | -1 = 1,
) {
  const limit = Math.min(PLACES, need);
  if (limit <= 0) return [];
  const widthPc = width * pc;
  if (limit >= PLACES) {
    const out: { at: V3; order: number }[] = [];
    for (let i = 0; i < PLACES; i++) {
      const u = (a: number) => random(seed, key, 4 * i + a), z = 2 * u(0) - 1, f = hand * 2 * Math.PI * u(1), s = Math.sqrt(1 - z * z), r = cloud.radius * det.cbrt(u(2)) * pc;
      const at: V3 = [cloud.at[0] + r * s * det.cos(f), cloud.at[1] + r * s * det.sin(f), cloud.at[2] + r * z];
      out.push({ at, order: det.log(Math.max(1e-300, u(3))) / Math.max(1e-30, det.pow(n(at, widthPc), 1.5)) });
    }
    return out.sort((a, b) => b.order - a.order).map(o => o.at);
  }
  const xs = new Float64Array(PLACES);
  const ys = new Float64Array(PLACES);
  const zs = new Float64Array(PLACES);
  const logUs = new Float64Array(PLACES);
  const orderIdx = new Int32Array(PLACES);
  const cx = cloud.at[0], cy = cloud.at[1], cz = cloud.at[2];
  for (let i = 0; i < PLACES; i++) {
    const z = 2 * random(seed, key, 4 * i) - 1;
    const f = hand * 2 * Math.PI * random(seed, key, 4 * i + 1);
    const s = Math.sqrt(1 - z * z);
    const r = cloud.radius * det.cbrt(random(seed, key, 4 * i + 2)) * pc;
    xs[i] = cx + r * s * det.cos(f);
    ys[i] = cy + r * s * det.sin(f);
    zs[i] = cz + r * z;
    logUs[i] = det.log(Math.max(1e-300, random(seed, key, 4 * i + 3)));
    orderIdx[i] = i;
  }
  orderIdx.sort((a, b) => logUs[b]! - logUs[a]! || a - b);
  const top: { at: V3; order: number; index: number }[] = [];
  const probe: V3 = [0, 0, 0];
  for (let k = 0; k < PLACES; k++) {
    const index = orderIdx[k]!;
    const logU = logUs[index]!;
    const threshold = top.length === limit ? top[limit - 1]!.order : -Infinity;
    const minNeeded = threshold < 0 && logU < 0 ? det.pow((logU / threshold), (2 / 3)) : 0;
    probe[0] = xs[index]!; probe[1] = ys[index]!; probe[2] = zs[index]!;
    const density = n(probe, widthPc, minNeeded);
    if (minNeeded > 0 && density === 0) continue;
    const order = logU / Math.max(1e-30, det.pow(density, 1.5));
    if (top.length === limit && (order < threshold || (order === threshold && index > top[limit - 1]!.index))) continue;
    let pos = top.length;
    while (pos > 0 && (order > top[pos - 1]!.order || (order === top[pos - 1]!.order && index < top[pos - 1]!.index))) pos--;
    const entry = { at: [probe[0], probe[1], probe[2]] as V3, order, index };
    if (top.length < limit) top.splice(pos, 0, entry);
    else if (pos < limit) { top.splice(pos, 0, entry); top.pop(); }
  }
  return top.map(o => o.at);
}
export function settle(
  at: V3,
  seed: number,
  key: number,
  pc: number,
  width: number,
  n: (p: V3, width: number, minNeeded?: number) => number,
  hand: 1 | -1 = 1,
): { at: V3; n: number } {
  const widthPc = width * pc;
  let best = at, was = n(at, widthPc, 0);
  const probe: V3 = [0, 0, 0];
  for (let i = 0; i < WALK.n; i++) {
    const z = 2 * random(seed, key, 600 + 4 * i) - 1;
    const f = hand * 2 * Math.PI * random(seed, key, 600 + 4 * i + 1);
    const s = Math.sqrt(1 - z * z);
    const r = WALK.from * det.pow((WALK.to / WALK.from), (i / (WALK.n - 1))) * 2 * random(seed, key, 600 + 4 * i + 2) * pc;
    const u3 = random(seed, key, 600 + 4 * i + 3);
    probe[0] = best[0] + r * s * det.cos(f);
    probe[1] = best[1] + r * s * det.sin(f);
    probe[2] = best[2] + r * z;
    const minNeeded = was > 0 && u3 > 0 ? was * (det.pow(u3, (2 / 3))) : 0;
    const now = n(probe, widthPc, minNeeded);
    if (u3 * det.pow(was, 1.5) < det.pow(now, 1.5)) { best = [probe[0], probe[1], probe[2]]; was = now; }
  }
  return { at: best, n: was };
}
// source: ESTIMATE, cloud clearing 9 to 12 Myr
export const cloudThere = (ageMyr: number) => smooth(0, T_ASSEMBLE, ageMyr) * (1 - smooth(9, 12, ageMyr));
export function knowNeighbours(clusters: readonly HiiCluster[], pcs: number, moves: ReadonlyMap<Gather, number>) {
  const there = (g?: Gather) => g && g.pull > 0 ? [g] : [], all = clusters.flatMap(c => there(c.gather)), far = all.map(g => moves.get(g) ?? farthest(g));
  all.forEach((g, i) => { g.pad = Math.max(0, ...all.map((o, j) => i !== j && apart(g.at, o.at) * pcs < g.reach + o.reach + far[i]! + far[j]! ? far[j]! : 0)); });
  for (const c of clusters) { const far = frontReach(c); c.gathers = nearest(all.filter(g => apart(g.at, c.centre) * pcs < g.reach + g.pad! + far), c.centre, pcs); }
}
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
