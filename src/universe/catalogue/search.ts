import { failed, succeeded, unhandled, type Result } from '../../core/result';
import { dot } from '../../core/math/vec';
import { acos, log10 } from '../../core/math/det';
import { keyOf, compareAddress, type CellFault } from '../rows';
import type { Galaxy } from '../census/galaxy';
import type { Address, Vec3, Wish } from '../interface';

export type Range = readonly [number, number];
export const contains = (range: Range | undefined, value: number) => !range || value >= range[0] && value <= range[1];

export interface GalaxyMatch {
  readonly address: Address;
  readonly galaxy: Galaxy;
  readonly distanceMpc: number;
  readonly inclinationDeg?: number;
}

// source: the original catalogue wish's default search radius
export const GALAXY_REACH_MPC = 400;

export type GalaxyOrder = 'nearest' | 'brightest' | 'faintest' | 'heaviest' | 'lightest' | 'largest' | 'smallest';

export interface GalaxySearch {
  readonly wish: Wish;
  readonly anchor?: Address;
  readonly order?: GalaxyOrder;
  readonly skipFarther?: true;
  readonly most: number;
  readonly budget: number;
}

export interface GalaxyBatch {
  readonly candidate?: { address: Address; haloMassSun: number };
  readonly matches: readonly GalaxyMatch[];
  readonly examined: number;
  readonly coveredMpc: number;
  readonly truncated: boolean;
}

export function inclinationTo(axis: Vec3, towards: Vec3, distanceMpc: number): number | undefined {
  if (distanceMpc === 0) return undefined;
  return acos(Math.min(1, Math.abs(dot(axis, towards)) / distanceMpc)) * 180 / Math.PI;
}

type VisibleShape = Pick<Galaxy, 'arms' | 'bar' | 'bulge' | 'hi' | 'h2' | 'sfr'>;

export const GALAXY_SHAPE_TAGS: Readonly<Record<string, (shape: VisibleShape) => boolean>> = {
  'spiral arms': g => g.arms > 0,
  barred: g => g.bar > 0,
  unbarred: g => g.bar === 0,
  'forming stars': g => g.sfr > 0,
  'cold gas': g => g.hi + g.h2 > 0,
  bulge: g => g.bulge > 0,
};

export const GALAXY_TAG_TESTS: Readonly<Record<string, (galaxy: Galaxy) => boolean>> = {
  ...GALAXY_SHAPE_TAGS,
  galaxy: () => true,
  spiral: g => g.kind === 'spiral' || g.kind === 'barred spiral',
  'ring galaxy': g => g.ring > 0,
  'many arms': g => g.arms >= 4,
  'dwarf galaxy': g => g.stars < 1e9,
  merging: g => g.kind === 'merger',
  'active nucleus': g => g.eddington > .02 && g.blackHole > 1e6,
  'newborn stars': g => g.offset > .4,
};

export function matchesGalaxy(wish: Wish, g: Galaxy, inclinationDeg?: number): boolean {
  return (!wish.kinds || wish.kinds.includes(g.kind)) &&
    (!wish.tags || wish.tags.every(tag => tag === g.kind || GALAXY_TAG_TESTS[tag]?.(g))) &&
    contains(wish.logStars, log10(g.stars)) && contains(wish.logHalo, log10(g.halo)) &&
    contains(wish.sfrSolarPerYear, g.sfr) && contains(wish.ageGyr, g.age) &&
    contains(wish.bulgeShare, g.bulge) && (!wish.arms || wish.arms.includes(g.arms)) &&
    (wish.bar === undefined || wish.bar === (g.bar > 0)) &&
    (wish.merging === undefined || wish.merging === (g.disturbed > 0.5)) &&
    (!wish.inclinationDeg || inclinationDeg !== undefined && contains(wish.inclinationDeg, inclinationDeg));
}

function matchOrder({ wish, order }: GalaxySearch): (a: GalaxyMatch, b: GalaxyMatch) => number {
  const score = ({ galaxy, distanceMpc }: GalaxyMatch) => {
    switch (order) {
      case 'brightest': return -galaxy.seen.r / (distanceMpc * distanceMpc);
      case 'faintest': return galaxy.seen.r / (distanceMpc * distanceMpc);
      case 'heaviest': return -galaxy.stars;
      case 'lightest': return galaxy.stars;
      case 'largest': return -galaxy.radius;
      case 'smallest': return galaxy.radius;
      case 'nearest': case undefined: return distanceMpc;
      default: return unhandled(order);
    }
  };
  const preference = (match: GalaxyMatch) => wish.arms?.indexOf(match.galaxy.arms) ?? 0;
  return (a, b) => preference(a) - preference(b) || score(a) - score(b) ||
    a.distanceMpc - b.distanceMpc || compareAddress(a.address, b.address);
}

export type GalaxyCandidate = Omit<GalaxyMatch, 'galaxy'> & { readonly haloMassSun?: number; readonly read: () => Galaxy | null };

export function* rankGalaxies(
  request: GalaxySearch, scan: (innerMpc: number, outerMpc: number) => Iterable<GalaxyCandidate | CellFault | undefined>,
): Generator<Result<GalaxyBatch, CellFault> | undefined> {
  const { wish, most, budget } = request, reachMpc = wish.reach ?? GALAXY_REACH_MPC;
  const order = matchOrder(request), best: GalaxyMatch[] = [];
  let examined = 0, coveredMpc = 0;
  const previewed = new Set<string>();
  const batch = (truncated = false) => succeeded({ matches: best.slice(), examined, coveredMpc, truncated });
  const ranksBeforeDistance = (wish.arms?.length ?? 0) > 1 || request.order !== undefined && request.order !== 'nearest';
  // source: the web's factor-of-two LOD spacing. Finish each shell before certifying the nearest matches.
  for (let outerMpc = ranksBeforeDistance ? reachMpc : Math.min(2, reachMpc); coveredMpc < reachMpc; outerMpc = Math.min(2 * outerMpc, reachMpc)) {
    for (const candidate of scan(coveredMpc, outerMpc)) {
      if (!candidate) { yield undefined; continue; }
      if ('kind' in candidate) { yield failed(candidate); return; }
      if (request.skipFarther && budget === Infinity && !ranksBeforeDistance && best.length === most) {
        const last = best[best.length - 1]!;
        if (candidate.distanceMpc > last.distanceMpc ||
            candidate.distanceMpc === last.distanceMpc && compareAddress(candidate.address, last.address) >= 0) {
          yield undefined;
          continue;
        }
      }
      if (examined === budget) { yield batch(true); return; }
      const { read, haloMassSun, ...at } = candidate;
      if (haloMassSun !== undefined) {
        if (!previewed.size) yield succeeded({ matches: [], examined, coveredMpc, truncated: false, candidate: { address: at.address, haloMassSun } });
        previewed.add(keyOf(at.address));
      } else if (previewed.size && previewed.has(keyOf(at.address))) continue;
      const galaxy = read();
      if (!galaxy) { yield undefined; continue; }
      examined++;
      if (matchesGalaxy(wish, galaxy, at.inclinationDeg)) {
        const match = { ...at, galaxy };
        if (best.length < most || order(match, best[best.length - 1]!) < 0) {
          best.push(match);
          best.sort(order);
          if (best.length > most) best.pop();
          yield batch();
          continue;
        }
      }
      yield undefined;
    }
    coveredMpc = outerMpc;
    yield batch();
    if ((!request.order || request.order === 'nearest') && best.length === most &&
        (!wish.arms || best.every(match => match.galaxy.arms === wish.arms![0]))) return;
  }
}
