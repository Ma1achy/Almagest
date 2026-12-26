import { failed, succeeded, type Result } from '../../core/result';
import {
  ASTROPHAGE_CELL,
  FIRST_PASS_CELL,
  PHYSICS,
  SOLAR,
  cellCountForCover,
  coatMassKg,
  crossingFlight,
  dimmedLuminosity,
  drivePowerW,
  feastRadiusM,
  feedDays,
  liftRatio,
  shellHeatW,
  warmYears,
  type CellKind,
} from './constants';
import { clampRange, expExact, exponentialWait, lnExact, sqrtExact, unitDraw, wordHash } from './random';

export type Stage = 'none' | 'early' | 'bloom' | 'collapse';

export interface RuleWorld {
  readonly au: number;
  readonly mass: number;
  readonly p: number;
  readonly co2: number;
  readonly n2: number;
  readonly ch4?: number;
  readonly mu: number;
  readonly g: number;
  readonly wet: boolean;
  readonly R: number;
}

export interface RuleStar {
  readonly id: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly L: number;
  readonly M: number;
  readonly Rs: number;
  readonly T: number;
  readonly worlds: readonly RuleWorld[];
}

export type SolSearchFault = {
  readonly kind: 'stage-never-reached';
  readonly stage: Stage;
  readonly targetCover: number;
};

// source: cloud/star-life, old/rules.ts: every number as the port has it
export const LAW = {
  float: [0.45, 2.2] as readonly [number, number],
  divide: 6,
  quarry: 9,
  push: 10,
  landing: 1e9,
  early: 1e-6,
  bloom: 0.03,
  ripe: 0.01,
  speed: [0.05, 0.12] as readonly [number, number],
  warm: 0.6,
  land: 0.55,
  tries: 260,
  steep: 3,
  deck: 0.05,
  seed: 0.12,
  cube: 400,
  span: 12000,
  far: 60,
  births: 0.35,
} as const;

export interface Laws {
  readonly cell: CellKind;
  readonly live: readonly [least: number, most: number];
  readonly dose: number;
  readonly held: readonly [least: number, most: number];
  readonly holdsAtHome: boolean;
  readonly storeOut: number;
  readonly storeBack: number;
}

// source: cloud/star-life, old/rules.ts and old/cell.ts
export const PORTED: Laws = { cell: FIRST_PASS_CELL, live: [0.512, 0.545], dose: 0.06, held: [0.05, 0.10], holdsAtHome: false, storeOut: 0, storeBack: 0.2 };
// source: STAR-LIFE.md part 3 (1.5 MJ, a low dose, home in balance) and the owner's wish of a bloom that takes ages; the numbers of `live`, `dose` and `held` are ours
export const OWNERS: Laws = { cell: ASTROPHAGE_CELL, live: [0.92, 0.96], dose: 0.015, held: [0.0006, 0.0018], holdsAtHome: true, storeOut: 1 / 3, storeBack: 1 / 6 };

export function carbon(world: RuleWorld): number {
  const areaM2 = 4 * Math.PI * world.R * world.R;
  const airKg = world.p * PHYSICS.barPa / world.g * areaM2;
  return airKg * 12 / world.mu * (world.co2 + (world.ch4 ?? 0));
}

export const quarry = (world: RuleWorld): boolean =>
  (world.co2 + (world.ch4 ?? 0)) * world.p > 1e-5 && carbon(world) > 1e14;

export function host(star: RuleStar, laws: Laws = PORTED): boolean {
  const lift = liftRatio(star.L * SOLAR.luminosityW, star.M * SOLAR.massKg, 0, laws.cell);
  return lift >= LAW.float[0] && lift <= LAW.float[1];
}

export function chooseQuarry(star: RuleStar, laws: Laws = PORTED): number {
  if (!host(star, laws)) return -1;
  let bestIndex = -1;
  let bestScore = Infinity;
  const feastAu = feastRadiusM(star.L * SOLAR.luminosityW, laws.cell) / PHYSICS.astronomicalUnitM;
  star.worlds.forEach((world, index) => {
    if (!quarry(world)) return;
    const score = Math.abs(lnExact(world.au / feastAu)) - 0.15 * lnExact(carbon(world) / 1e16) / 2.3;
    if (score < bestScore) {
      bestScore = score;
      bestIndex = index;
    }
  });
  return bestIndex;
}

export const nitrogen = (world: RuleWorld): number => world.n2 * Math.min(LAW.deck, world.p);

// source: Hill inhibition curve 1 / (1 + (P_N2 / dose)^steep), nitrogen competing at metal-sulphur catalytic site.
export const survive = (nitrogenBar: number, lethalDoseBar: number, steepness: number = LAW.steep): number =>
  1 / (1 + (nitrogenBar / lethalDoseBar) ** steepness);

export const dose = (world: RuleWorld): number => world.n2 * Math.min(world.p, 10 * LAW.deck);

export function round(star: RuleStar, world: RuleWorld, survivalShare: number, laws: Laws = PORTED): {
  readonly flight: number;
  readonly feed: number;
  readonly days: number;
  readonly rate: number;
} {
  const flight = crossingFlight(world.au * PHYSICS.astronomicalUnitM, LAW.push).durationS / PHYSICS.dayS;
  const feed = feedDays(star.L * SOLAR.luminosityW, star.Rs * SOLAR.radiusM, 0, laws.cell);
  const days = 2 * flight + feed + LAW.divide + LAW.quarry;
  return { flight, feed, days, rate: lnExact(2 * survivalShare) * 365.25 / days };
}

export interface Course {
  readonly t0: number;
  readonly first: number;
  readonly K: number;
  readonly r: number;
  readonly quarry: number;
  readonly days: number;
  readonly flight: number;
  readonly hunter: number;
  readonly visit: number;
  readonly spent: number;
  readonly seed: number;
  readonly from: number;
  readonly steps: number;
  readonly line: number;
  readonly home: boolean;
}

export function course(
  star: RuleStar,
  landingYear: number,
  seed: number,
  fromStarId: number,
  stepsFromOrigin: number,
  outbreakLine: number,
  laws: Laws = PORTED,
): Course | null {
  const quarryIndex = chooseQuarry(star, laws);
  if (quarryIndex < 0) return null;
  const world = star.worlds[quarryIndex]!;
  const survivalShare = laws.live[0] + (laws.live[1] - laws.live[0]) * unitDraw(seed, star.id, 1);
  const cycle = round(star, world, survivalShare, laws);
  const cap = 0.12 + 0.30 * unitDraw(seed, star.id, 2) ** 1.3;
  const firstCover = LAW.landing / cellCountForCover(1, star.Rs * SOLAR.radiusM, laws.cell);
  const carbonLostPerYearKg =
    cellCountForCover(cap, star.Rs * SOLAR.radiusM, laws.cell) *
    coatMassKg(laws.cell) *
    0.5 *
    365.25 /
    cycle.days;
  const spentYear = landingYear + grown(firstCover, cap, cycle.rate, 0.5 * cap) + 0.5 * carbon(world) / carbonLostPerYearKg;
  return {
    t0: landingYear,
    first: firstCover,
    K: cap,
    r: cycle.rate,
    quarry: quarryIndex,
    days: cycle.days,
    flight: cycle.flight,
    hunter: Infinity,
    visit: Infinity,
    spent: spentYear,
    seed,
    from: fromStarId,
    steps: stepsFromOrigin,
    line: outbreakLine,
    home: false,
  };
}

export const grown = (fromCover: number, cap: number, ratePerYear: number, toCover: number): number =>
  lnExact((toCover / (cap - toCover)) * ((cap - fromCover) / fromCover)) / ratePerYear;

const logisticCover = (startCover: number, cap: number, ratePerYear: number, elapsedYears: number): number =>
  cap / (1 + (cap / startCover - 1) * expExact(-ratePerYear * elapsedYears));

export interface Phase {
  readonly cover: number;
  readonly falling: boolean;
  readonly cause: 'hunters' | 'carbon' | 'crowding' | null;
  readonly window: number;
}

const LOW_COVER_FLOOR = 0.004;

const heldCover = (c: Course, laws: Laws): number => laws.held[0] + (laws.held[1] - laws.held[0]) * unitDraw(c.seed, 33);

export function phase(c: Course, year: number, laws: Laws = PORTED): Phase {
  if (year < c.t0) return { cover: 0, falling: false, cause: null, window: -1 };
  if (c.home) return { cover: heldCover(c, laws), falling: false, cause: 'hunters', window: 0 };
  const nearCap = 0.97 * c.K;
  const fullYear = c.t0 + grown(c.first, c.K, c.r, nearCap);
  const fallYears = 7.5 * c.days / 365.25;
  const heavyMat = c.K > 0.24;
  const standYears = heavyMat ? 4 + 14 * unitDraw(c.seed, 31) : Infinity;
  const endYear = Math.min(fullYear + standYears, Math.max(c.hunter, c.t0), c.spent);
  const endCause: Phase['cause'] =
    endYear === c.spent ? 'carbon' : endYear === fullYear + standYears ? 'crowding' : c.hunter <= endYear ? 'hunters' : null;
  if (year < endYear) {
    return { cover: logisticCover(c.first, c.K, c.r, year - c.t0), falling: false, cause: null, window: 0 };
  }
  const peakCover = logisticCover(c.first, c.K, c.r, endYear - c.t0);
  if (endCause === 'carbon') {
    return { cover: peakCover * expExact(-(year - endYear) / fallYears), falling: true, cause: endCause, window: 0 };
  }
  const hunted = c.hunter < Infinity;
  const cycleCap = hunted ? Math.min(c.K, heldCover(c, laws)) : c.K;
  const lowCover = Math.min(LOW_COVER_FLOOR, 0.5 * peakCover, 0.5 * cycleCap);
  const dropYears = fallYears * lnExact(peakCover / lowCover);
  if (year < endYear + dropYears) {
    return { cover: peakCover * expExact(-(year - endYear) / fallYears), falling: true, cause: endCause, window: 0 };
  }
  const riseYears = grown(lowCover, cycleCap, c.r, 0.97 * cycleCap);
  const crestCover = 0.97 * cycleCap;
  const secondDropYears = fallYears * lnExact(crestCover / lowCover);
  const windowYears = riseYears + secondDropYears + (hunted ? 6 : 20);
  const spareYears = windowYears - riseYears - secondDropYears;
  const windowPos = (year - endYear - dropYears) / windowYears;
  const windowIndex = Math.floor(windowPos);
  const localYears = (windowPos - windowIndex) * windowYears;
  const startWait = spareYears * 0.6 * unitDraw(c.seed, 35, windowIndex);
  const crestHold = spareYears * (0.2 + 0.2 * unitDraw(c.seed, 36, windowIndex));
  if (year > c.spent) {
    const atExhaustion = phase({ ...c, spent: Infinity }, c.spent, laws);
    return {
      cover: atExhaustion.cover * expExact(-(year - c.spent) / fallYears),
      falling: true,
      cause: 'carbon',
      window: atExhaustion.window,
    };
  }
  if (localYears < startWait) return { cover: lowCover, falling: false, cause: null, window: windowIndex + 1 };
  const growingYears = localYears - startWait;
  if (growingYears < riseYears) {
    return { cover: logisticCover(lowCover, cycleCap, c.r, growingYears), falling: false, cause: null, window: windowIndex + 1 };
  }
  if (growingYears < riseYears + crestHold) {
    return { cover: crestCover, falling: false, cause: null, window: windowIndex + 1 };
  }
  const fallElapsed = Math.min(secondDropYears, growingYears - riseYears - crestHold);
  const stillFalling = fallElapsed < secondDropYears;
  return {
    cover: crestCover * expExact(-fallElapsed / fallYears),
    falling: stillFalling,
    cause: stillFalling ? (hunted ? 'hunters' : 'crowding') : null,
    window: windowIndex + 1,
  };
}

export const stageOf = (p: Phase): Stage =>
  p.cover < LAW.early ? 'none' : p.falling && p.cover >= LOW_COVER_FLOOR * 1.01 ? 'collapse' : p.cover >= LAW.bloom ? 'bloom' : 'early';

export interface ArcFlow {
  readonly out: number;
  readonly back: number;
  readonly flight: number;
  readonly powerOut: number;
  readonly powerBack: number;
  readonly push: number;
}

export interface Infection {
  readonly star: number;
  readonly stage: Stage;
  readonly cover: number;
  readonly age: number;
  readonly source: number;
  readonly predator: boolean;
  readonly cause: Phase['cause'];
  readonly line: number;
  readonly steps: number;
  readonly L: number;
  readonly arc: ArcFlow;
  readonly stored: number;
  readonly seed: number;
}

export function infection(star: RuleStar, c: Course | null, year: number, laws: Laws = PORTED): Infection {
  const emptyInfection: Infection = {
    star: star.id,
    stage: 'none',
    cover: 0,
    age: 0,
    source: -1,
    predator: false,
    cause: null,
    line: 0,
    steps: 0,
    L: star.L,
    arc: { out: 0, back: 0, flight: 0, powerOut: 0, powerBack: 0, push: 0 },
    stored: 0,
    seed: 0,
  };
  if (!c || year < c.t0) return emptyInfection;
  const currentPhase = phase(c, year, laws);
  const totalCells = cellCountForCover(currentPhase.cover, star.Rs * SOLAR.radiusM, laws.cell);
  const survival = 0.5 * expExact(c.r * c.days / 365.25);
  const cycleS = c.days * PHYSICS.dayS;
  const outPerS = 0.5 * totalCells / cycleS;
  const backPerS = outPerS * survival;
  const shellKg = coatMassKg(laws.cell);
  const joulesPerCell = (massKg: number): number => drivePowerW(LAW.push, massKg) * c.flight * PHYSICS.dayS;
  return {
    star: star.id,
    stage: stageOf(currentPhase),
    cover: currentPhase.cover,
    age: year - c.t0,
    source: c.quarry,
    predator: c.home || year >= c.hunter,
    cause: currentPhase.cause,
    line: c.line,
    steps: c.steps,
    L: dimmedLuminosity(star.L, currentPhase.cover),
    arc: {
      out: outPerS,
      back: backPerS,
      flight: c.flight * PHYSICS.dayS,
      powerOut: outPerS * joulesPerCell(shellKg * (1 + laws.storeOut * laws.cell.storeMassOverShell)),
      powerBack: backPerS * joulesPerCell(shellKg * (1 + laws.storeBack * laws.cell.storeMassOverShell)),
      push: LAW.push,
    },
    stored: dimmedLuminosity(star.L * SOLAR.luminosityW, 0) * currentPhase.cover - totalCells * shellHeatW(laws.cell) / 2,
    seed: c.seed,
  };
}

// source: Solar System reference planets (Mercury, Venus, Earth, Mars) in SI/bar units for checks against cloud/star-life.
export const SOL: RuleStar = {
  id: 1,
  x: 0,
  y: 0,
  z: 0,
  L: 1,
  M: 1,
  Rs: 1,
  T: 5772,
  worlds: [
    { au: 0.387, mass: 0.055, p: 1e-14, co2: 0, n2: 0, mu: 30, g: 3.7, wet: false, R: 2.44e6 },
    { au: 0.723, mass: 0.815, p: 92, co2: 0.965, n2: 0.035, mu: 43.4, g: 8.87, wet: false, R: 6.052e6 },
    { au: 1, mass: 1, p: 1.013, co2: 0.00042, n2: 0.78, mu: 28.97, g: 9.81, wet: true, R: 6.371e6 },
    { au: 1.524, mass: 0.107, p: 0.0061, co2: 0.95, n2: 0.028, mu: 43.3, g: 3.72, wet: false, R: 3.39e6 },
  ],
};

export function findSolAt(stage: Stage, targetCover: number, seed = 77): Result<Infection & { readonly year: number }, SolSearchFault> {
  const solCourse = course(SOL, 0, seed, -1, 0, 5);
  if (!solCourse) return failed({ kind: 'stage-never-reached', stage, targetCover });
  let previousCover = infection(SOL, solCourse, 0).cover;
  for (let year = 0; year < 400; year += 0.01) {
    const current = infection(SOL, solCourse, year);
    if (current.stage === stage && (current.cover - targetCover) * (previousCover - targetCover) <= 0) {
      return succeeded({ year, ...current });
    }
    previousCover = current.cover;
  }
  return failed({ kind: 'stage-never-reached', stage, targetCover });
}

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

export function outbreak(stars: readonly RuleStar[], origin: RuleStar, beginsYear: number, outbreakLine: number, laws: Laws = PORTED): Outbreak {
  const sorted = [...stars].sort((left, right) => left.id - right.id);
  const courses = new Map<number, Course>();
  const distancePc = (left: RuleStar, right: RuleStar): number =>
    sqrtExact((left.x - right.x) ** 2 + (left.y - right.y) ** 2 + (left.z - right.z) ** 2);
  const candidates = sorted.filter(star => distancePc(star, origin) <= LAW.far && chooseQuarry(star, laws) >= 0);
  const heldAtHome = laws.holdsAtHome && candidates.includes(origin) && huntersArise(origin, chooseQuarry(origin, laws), laws);
  const speedOverC = LAW.speed[0] + (LAW.speed[1] - LAW.speed[0]) * unitDraw(outbreakLine, 3);
  const pcPerYear = speedOverC * PHYSICS.speedOfLightMps * PHYSICS.julianYearS / PHYSICS.parsecM;
  const maxHopPc = pcPerYear * warmYears(laws.cell) * LAW.warm;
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
    if (starCourse.K <= LAW.ripe) continue;
    const ripeYear = home ? starCourse.t0 : starCourse.t0 + grown(starCourse.first, starCourse.K, starCourse.r, LAW.ripe);
    for (const target of candidates) {
      if (settled.has(target.id)) continue;
      const dist = distancePc(star, target);
      if (dist > maxHopPc || unitDraw(outbreakLine, star.id, target.id, 6) > LAW.land) continue;
      const waitYears = exponentialWait(LAW.tries * (dist / 3) ** 2 / Math.max(0.05, sqrtExact(target.L)), outbreakLine, star.id, target.id, 7);
      const arrivalYear = ripeYear + waitYears + dist / pcPerYear;
      const previous = arrivals.get(target.id);
      if (arrivalYear < beginsYear + LAW.span && (!previous || arrivalYear < previous.t)) {
        arrivals.set(target.id, { t: arrivalYear, from: star.id, steps: arrival.steps + 1 });
      }
    }
  }

  spreadHunters(sorted, courses, outbreakLine, pcPerYear, maxHopPc, laws);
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
  pcPerYear: number,
  maxHopPc: number,
  laws: Laws,
): void {
  const byId = new Map(stars.map(star => [star.id, star]));
  const hunterLives = (id: number): boolean =>
    huntersLive(byId.get(id)!.worlds[courses.get(id)!.quarry]!, laws);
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
      if (dist > maxHopPc || unitDraw(outbreakLine, bestId, targetId, 22) > 0.5) continue;
      const arrivalYear = Math.max(targetCourse.t0, bestTime) + exponentialWait(500 * (dist / 3) ** 2, outbreakLine, bestId, targetId, 23) + dist / pcPerYear;
      const previous = visits.get(targetId);
      if (previous === undefined || arrivalYear < previous) visits.set(targetId, arrivalYear);
    }
  }
}

export const seenAt = (observerYear: number, distancePc: number): number =>
  observerYear - distancePc * PHYSICS.parsecM / (PHYSICS.speedOfLightMps * PHYSICS.julianYearS);
