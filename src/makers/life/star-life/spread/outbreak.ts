import { PHYSICS, SOLAR, cellCountForCover } from '../constants';
import { voyage } from '../flight';
import { FOUND, GAS_AT_SUN_PER_CM3, LEAVE, reachM, shareThatArrives } from '../flight/dust';
import { clampRange, exponentialWait, sqrtExact, unitDraw, wordHash } from '../random';
import {
  LAW,
  OWNERS,
  chooseQuarry,
  course,
  dose,
  grown,
  heldCover,
  nitrogen,
  survive,
  type Course,
  type Laws,
  type RuleStar,
  type RuleWorld,
} from '../rules';

export interface Seeding {
  readonly star: number;
  readonly world: number;
  readonly year: number;
  readonly line: number;
  readonly steps: number;
}

export interface Kinship {
  readonly chem: 'water-carbon';
  readonly hand: 1 | -1;
  readonly blocks: readonly [number, number];
  readonly metal: 'iron' | 'nickel' | 'manganese' | 'cobalt';
  readonly oil: number;
}

const CATALYST_METALS = ['iron', 'nickel', 'manganese', 'cobalt'] as const;

export function kinship(outbreakLine: number, stepsFromOrigin: number, branchId = 0): Kinship {
  const mask: [number, number] = [0, 0];
  let chosen = 0;
  let drawIndex = 0;
  while (chosen < 20) {
    const slot = wordHash(outbreakLine, 41, drawIndex++) & 63;
    const wordSlot = slot >> 5;
    const bit = 1 << (slot & 31);
    if (mask[wordSlot]! & bit) continue;
    mask[wordSlot]! |= bit;
    chosen++;
  }
  for (let step = 0; step < stepsFromOrigin; step++) {
    if (unitDraw(outbreakLine, 43, branchId, step) < 0.12) {
      const slot = wordHash(outbreakLine, 44, branchId, step) & 63;
      mask[slot >> 5]! ^= 1 << (slot & 31);
    }
  }
  return {
    chem: 'water-carbon',
    hand: unitDraw(outbreakLine, 40) < 0.5 ? 1 : -1,
    blocks: mask,
    metal: CATALYST_METALS[wordHash(outbreakLine, 42) & 3]!,
    oil: 14 + (wordHash(outbreakLine, 45) % 7),
  };
}

function popcount32(word: number): number {
  let count = 0;
  for (let bits = word >>> 0; bits; bits &= bits - 1) count++;
  return count;
}

export function relation(first: Kinship, second: Kinship): number {
  if (first.hand !== second.hand) return 0;
  const shared = popcount32(first.blocks[0] & second.blocks[0]) + popcount32(first.blocks[1] & second.blocks[1]);
  const aboveChance = clampRange((shared / 20 - 20 / 64) / (1 - 20 / 64), 0, 1);
  return aboveChance * (first.metal === second.metal ? 1 : 0.6);
}

export interface Outbreak {
  readonly line: number;
  readonly origin: number;
  readonly begins: number;
  readonly courses: Map<number, Course>;
  readonly seeded: readonly Seeding[];
}

const LEAST_BIRTH_BAR = 0.3;

export const huntersLive = (world: RuleWorld, laws: Laws): boolean => survive(nitrogen(world), laws.dose) > 0.5;

const huntersArise = (star: RuleStar, quarryIndex: number, laws: Laws): boolean => {
  const world = star.worlds[quarryIndex];
  return world !== undefined && world.p >= LEAST_BIRTH_BAR && huntersLive(world, laws);
};

export const reachPc = (star: RuleStar, { cell }: Laws = OWNERS): number =>
  reachM(star.gas ?? GAS_AT_SUN_PER_CM3, cell) / PHYSICS.parsecM;

export const yearsUnderWay = (distancePc: number, { cell }: Laws = OWNERS): number =>
  voyage(distancePc * PHYSICS.parsecM, cell).durationS / PHYSICS.julianYearS;

// source: free: LEAVE is what has gone for other stars when a hundredth of a star like the Sun is covered; they part by how bright each star stands in their sky
const GONE_AT = 0.01;

function leavesFor(star: RuleStar, c: Course, distancePc: number, shareOfSky: number, laws: Laws): number | undefined {
  if (distancePc > reachPc(star, laws)) return undefined;
  const radiusM = star.Rs * SOLAR.radiusM;
  const arrive = shareOfSky * shareThatArrives(distancePc * PHYSICS.parsecM, star.gas ?? GAS_AT_SUN_PER_CM3, laws.cell);
  const perCell = LEAVE / cellCountForCover(GONE_AT, SOLAR.radiusM, laws.cell);
  const cells = FOUND / (arrive * perCell);
  const cover = cells / cellCountForCover(1, radiusM, laws.cell);
  // source: a star held at one level loses in each round what a growing one loses while it grows by e
  if (c.home) return c.t0 + cover / heldCover(c, laws) * c.days / 365.25;
  if (cover >= 0.97 * c.K) return undefined;
  return c.t0 + Math.max(0, grown(c.first, c.K, c.r, Math.max(cover, c.first)));
}

export function outbreak(
  stars: readonly RuleStar[],
  origin: RuleStar,
  beginsYear: number,
  outbreakLine: number,
  laws: Laws = OWNERS,
): Outbreak {
  const sorted = [...stars].sort((left, right) => left.id - right.id);
  const courses = new Map<number, Course>();
  const distancePc = (left: RuleStar, right: RuleStar): number =>
    sqrtExact((left.x - right.x) ** 2 + (left.y - right.y) ** 2 + (left.z - right.z) ** 2);
  const near = sorted.filter(star => distancePc(star, origin) <= LAW.far), candidates = near.filter(star => chooseQuarry(star, laws) >= 0);
  const heldAtHome = laws.holdsAtHome && candidates.includes(origin) && huntersArise(origin, chooseQuarry(origin, laws), laws);
  const light = (star: RuleStar, target: RuleStar): number => target.L / Math.max(distancePc(star, target), 1e-6) ** 2;
  const skies = new Map<number, number>();
  const skyOf = (star: RuleStar): number => {
    const had = skies.get(star.id) ?? near.reduce((sum, other) => (other === star ? sum : sum + light(star, other)), 0);
    skies.set(star.id, had);
    return had;
  };
  const arrivals = new Map<number, { readonly t: number; readonly from: number; readonly steps: number }>();
  arrivals.set(origin.id, { t: beginsYear, from: -1, steps: 0 });
  const settled = new Set<number>();
  const byId = new Map(candidates.map(star => [star.id, star]));

  for (;;) {
    let bestId = -1;
    let bestTime = Infinity;
    for (const [id, arrival] of arrivals) {
      if (!settled.has(id) && (arrival.t < bestTime || (arrival.t === bestTime && id < bestId))) {
        bestId = id;
        bestTime = arrival.t;
      }
    }
    if (bestId < 0 || bestTime > beginsYear + LAW.span) break;
    settled.add(bestId);
    const star = byId.get(bestId);
    if (!star) continue;
    const arrival = arrivals.get(bestId)!;
    const starCourse = course(star, arrival.t, wordHash(outbreakLine, star.id, 5), arrival.from, arrival.steps, outbreakLine, laws);
    if (!starCourse) continue;
    const home = heldAtHome && star.id === origin.id;
    courses.set(bestId, home ? { ...starCourse, home } : starCourse);
    for (const target of candidates) {
      if (settled.has(target.id)) continue;
      const leaves = leavesFor(star, courses.get(bestId)!, distancePc(star, target), light(star, target) / skyOf(star), laws);
      if (leaves === undefined) continue;
      const arrivalYear = leaves + yearsUnderWay(distancePc(star, target), laws);
      const previous = arrivals.get(target.id);
      if (arrivalYear < beginsYear + LAW.span && (!previous || arrivalYear < previous.t)) {
        arrivals.set(target.id, { t: arrivalYear, from: star.id, steps: arrival.steps + 1 });
      }
    }
  }

  spreadHunters(sorted, courses, outbreakLine, laws);
  const seeded: Seeding[] = [];
  for (const [id, starCourse] of [...courses].sort((left, right) => left[0] - right[0])) {
    if (starCourse.visit < Infinity) {
      byId.get(id)!.worlds.forEach((world, worldIndex) => {
        if (
          worldIndex !== starCourse.quarry &&
          world.wet &&
          survive(dose(world), laws.dose) < 0.05 &&
          unitDraw(outbreakLine, id, worldIndex, 9) < LAW.seed
        ) {
          seeded.push({
            star: id,
            world: worldIndex,
            year: starCourse.visit + exponentialWait(400, outbreakLine, id, worldIndex, 10),
            line: outbreakLine,
            steps: starCourse.steps,
          });
        }
      });
    }
  }
  return { line: outbreakLine, origin: origin.id, begins: beginsYear, courses, seeded };
}

function spreadHunters(
  stars: readonly RuleStar[],
  courses: Map<number, Course>,
  outbreakLine: number,
  laws: Laws,
): void {
  const byId = new Map(stars.map(star => [star.id, star]));
  const hunterLives = (id: number): boolean => huntersLive(byId.get(id)!.worlds[courses.get(id)!.quarry]!, laws);
  let homeId = -1;
  let firstOriginYear = Infinity;
  for (const [id, starCourse] of courses) {
    const quarryWorld = byId.get(id)!.worlds[starCourse.quarry]!;
    if (!hunterLives(id) || quarryWorld.p < LEAST_BIRTH_BAR) continue;
    const aroseAt = starCourse.home ? starCourse.t0 : starCourse.t0 + exponentialWait(9000, outbreakLine, id, 21);
    if (aroseAt < firstOriginYear || (aroseAt === firstOriginYear && id < homeId)) {
      firstOriginYear = aroseAt;
      homeId = id;
    }
  }
  if (homeId < 0) return;
  const visits = new Map<number, number>([[homeId, firstOriginYear]]);
  const settled = new Set<number>();
  for (;;) {
    let bestId = -1;
    let bestTime = Infinity;
    for (const [id, visitTime] of visits) {
      if (!settled.has(id) && (visitTime < bestTime || (visitTime === bestTime && id < bestId))) {
        bestId = id;
        bestTime = visitTime;
      }
    }
    if (bestId < 0) break;
    settled.add(bestId);
    const current = courses.get(bestId)!;
    courses.set(bestId, { ...current, visit: bestTime, hunter: hunterLives(bestId) ? bestTime : Infinity });
    if (!hunterLives(bestId)) continue;
    const sourceStar = byId.get(bestId)!;
    for (const [targetId, targetCourse] of courses) {
      if (settled.has(targetId)) continue;
      const targetStar = byId.get(targetId)!;
      const dist = sqrtExact((sourceStar.x - targetStar.x) ** 2 + (sourceStar.y - targetStar.y) ** 2 + (sourceStar.z - targetStar.z) ** 2);
      if (dist > reachPc(sourceStar, laws) || unitDraw(outbreakLine, bestId, targetId, 22) > 0.5) continue;
      const arrivalYear = Math.max(targetCourse.t0, bestTime)
        + exponentialWait(500 * (dist / 3) ** 2, outbreakLine, bestId, targetId, 23)
        + yearsUnderWay(dist, laws);
      const previous = visits.get(targetId);
      if (previous === undefined || arrivalYear < previous) visits.set(targetId, arrivalYear);
    }
  }
}
