import { gatherEffect, clumpColumn, type Gather } from '../../physics/gas/gather';
import { random } from '../../physics/gas/clouds';
import { T_ASSEMBLE } from '../../physics/nebular/front';
import type { ObRootDonor } from '../../subsystems/stars/star-clusters';
import type { Vec3 as V3 } from '../../../../../core/physics/frames/coordinates';
import { CLUMP_EFFICIENCY } from './birth';
import type { HiiCluster, HiiPopulation } from './population';
import { frontReach, apart, farthest } from './reach';
import { undrawnShares } from './undrawn';

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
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
export function starPlaces(cloud: Gather, seed: number, key: number, pc: number, width: number, n: (p: V3, width: number) => number) {
  const out: { at: V3; order: number }[] = [];
  for (let i = 0; i < PLACES; i++) {
    const u = (a: number) => random(seed, key, 4 * i + a), z = 2 * u(0) - 1, f = 2 * Math.PI * u(1), s = Math.sqrt(1 - z * z), r = cloud.radius * Math.cbrt(u(2)) * pc;
    const at: V3 = [cloud.at[0] + r * s * Math.cos(f), cloud.at[1] + r * s * Math.sin(f), cloud.at[2] + r * z];
    out.push({ at, order: Math.log(Math.max(1e-300, u(3))) / Math.max(1e-30, n(at, width * pc) ** 1.5) });
  }
  return out.sort((a, b) => b.order - a.order).map(o => o.at);
}
export function settle(at: V3, seed: number, key: number, pc: number, width: number, n: (p: V3, width: number) => number): { at: V3; n: number } {
  let best = at, was = n(at, width * pc);
  for (let i = 0; i < WALK.n; i++) {
    const u = (a: number) => random(seed, key, 600 + 4 * i + a), z = 2 * u(0) - 1, f = 2 * Math.PI * u(1), s = Math.sqrt(1 - z * z);
    const r = WALK.from * (WALK.to / WALK.from) ** (i / (WALK.n - 1)) * 2 * u(2) * pc;
    const p: V3 = [best[0] + r * s * Math.cos(f), best[1] + r * s * Math.sin(f), best[2] + r * z], now = n(p, width * pc);
    if (u(3) * was ** 1.5 < now ** 1.5) { best = p; was = now; }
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
