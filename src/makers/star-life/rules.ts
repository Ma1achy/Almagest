import { failed, succeeded, type Result } from '../../core/result';
import {
  ASTROPHAGE_CELL,
  FIRST_PASS_CELL,
  PHYSICS,
  SOLAR,
  cellCountForCover,
  cellMassKg,
  coatMassKg,
  crossingFlight,
  dimmedLuminosity,
  drivePowerW,
  feastRadiusM,
  feedDays,
  liftRatio,
  shellHeatW,
  type CellKind,
} from './constants';
import { FOUND, GAS_AT_SUN_PER_CM3, LEAVE, reachM, shareThatArrives } from './flight/dust';
import { legInSystem, voyage } from './flight';
import { longerThanStraight, straightFlightS } from './flight/flown';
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
  readonly gas?: number;
  readonly worlds: readonly RuleWorld[];
}

export type SolSearchFault = {
  readonly kind: 'stage-never-reached';
  readonly stage: Stage;
  readonly targetCover: number;
};

// source: cloud/star-life, old/rules.ts: every number as the port has it
export const LAW = {
  divide: 6,
  quarry: 9,
  push: 10,
  landing: 1e9,
  early: 1e-6,
  bloom: 0.03,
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
  readonly leastLift: number;
  readonly mostLift: number;
  round(star: RuleStar, world: RuleWorld, survivalShare: number, laws: Laws): Round;
}

export interface Round {
  readonly flight: number;
  readonly flightBack: number;
  readonly feed: number;
  readonly days: number;
  readonly rate: number;
  readonly outJ: number;
  readonly backJ: number;
  readonly fullOut: number;
  readonly fullBack: number;
}
const paceOf = (survivalShare: number, days: number): number => lnExact(2 * survivalShare) * 365.25 / days;

const PORTED_BACK = 0.2;
function portedRound(star: RuleStar, world: RuleWorld, survivalShare: number, { cell }: Laws): Round {
  const flight = crossingFlight(world.au * PHYSICS.astronomicalUnitM, LAW.push).durationS / PHYSICS.dayS;
  const feed = feedDays(star.L * SOLAR.luminosityW, star.Rs * SOLAR.radiusM, 0, cell), days = 2 * flight + feed + LAW.divide + LAW.quarry;
  const joules = (full: number): number => drivePowerW(LAW.push, cellMassKg(full, cell)) * flight * PHYSICS.dayS;
  return { flight, flightBack: flight, feed, days, rate: paceOf(survivalShare, days), outJ: joules(0), backJ: joules(PORTED_BACK), fullOut: 0, fullBack: PORTED_BACK };
}

// source: STAR-LIFE.md part 2 and "Born in Fire" 6.2: a cell feeds until it is full, divides, carries both cores to the carbon, and two go home on what is left
function ownRound(star: RuleStar, world: RuleWorld, survivalShare: number, { cell }: Laws): Round {
  const luminosityW = star.L * SOLAR.luminosityW, orbitM = world.au * PHYSICS.astronomicalUnitM, from = { starMassKg: star.M * SOLAR.massKg, starRadiusM: star.Rs * SOLAR.radiusM };
  const straightS = straightFlightS(orbitM), longer = longerThanStraight(), out = legInSystem({ ...from, fullness: 1, durationS: longer.out * straightS }, cell), back = legInSystem({ ...from, fullness: out.fullnessLeft / 2, durationS: longer.back * straightS }, cell);
  const feed = (1 - back.fullnessLeft) * feedDays(luminosityW, from.starRadiusM, 0, cell), flight = out.durationS / PHYSICS.dayS, flightBack = back.durationS / PHYSICS.dayS, days = flight + flightBack + feed + LAW.divide + LAW.quarry;
  return { flight, flightBack, feed, days, rate: paceOf(survivalShare, days), outJ: out.spentJ, backJ: back.spentJ, fullOut: 1, fullBack: back.fullnessLeft };
}

// source: cloud/star-life, old/rules.ts and old/cell.ts
export const PORTED: Laws = { cell: FIRST_PASS_CELL, live: [0.512, 0.545], dose: 0.06, held: [0.05, 0.10], holdsAtHome: false, leastLift: 0.45, mostLift: 2.2, round: portedRound };
// source: `dose`: design, "Born in Fire" 16.2: any nitrogen one can measure is deadly, and the 3.5 % of Venus kills; the value within that is free. `leastLift`: an empty shell that eats 2 F and is pushed by F hovers down to a lift of a half. `held` is free
export const OWNERS: Laws = { cell: ASTROPHAGE_CELL, get live() { const share = bookSurvival(); return [share, share] as const; }, dose: 1e-4, held: [0.0006, 0.0018], holdsAtHome: true, leastLift: 0.5, mostLift: Infinity, round: ownRound };

// source: cloud/star-life, old/rules.ts: how much of a star a mat covers before it crowds itself out
const CROWD = { least: 0.12, more: 0.30, power: 1.3 }, USUAL_CROWD = CROWD.least + CROWD.more / (1 + CROWD.power);
// source: set so that the pace is the book's: the Sun 1 % dimmer after 9 years and 5 % after 20, as told by thescience360.com and projecthailmary.net, not read in the novel itself; of a star of the usual crowding
export const BOOK = { years: [9, 20], cover: [0.01, 0.05], crowd: USUAL_CROWD } as const;
export const bookRate = (): number => grown(BOOK.cover[0], BOOK.crowd, 1, BOOK.cover[1]) / (BOOK.years[1] - BOOK.years[0]);
export const bookStart = (): number => logisticCover(BOOK.cover[0], BOOK.crowd, bookRate(), -BOOK.years[0]);
let survival: number | undefined;
export const bookSurvival = (): number => survival ??= expExact(bookRate() * ownRound(SOL, SOL.worlds[1]!, 1, OWNERS).days / 365.25) / 2;

export function carbon(world: RuleWorld): number {
  const areaM2 = 4 * Math.PI * world.R * world.R;
  const airKg = world.p * PHYSICS.barPa / world.g * areaM2;
  return airKg * 12 / world.mu * (world.co2 + (world.ch4 ?? 0));
}

export const quarry = (world: RuleWorld): boolean =>
  (world.co2 + (world.ch4 ?? 0)) * world.p > 1e-5 && carbon(world) > 1e14;

export function host(star: RuleStar, laws: Laws = PORTED): boolean {
  const lift = liftRatio(star.L * SOLAR.luminosityW, star.M * SOLAR.massKg, 0, laws.cell);
  return lift >= laws.leastLift && lift <= laws.mostLift;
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

export interface Course {
  readonly t0: number;
  readonly first: number;
  readonly K: number;
  readonly r: number;
  readonly quarry: number;
  readonly days: number;
  readonly round: Round;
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
  const cycle = laws.round(star, world, survivalShare, laws);
  const cap = CROWD.least + CROWD.more * unitDraw(seed, star.id, 2) ** CROWD.power;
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
    round: cycle,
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
  readonly flightBack: number;
  readonly fullOut: number;
  readonly fullBack: number;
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
    arc: { out: 0, back: 0, flight: 0, flightBack: 0, fullOut: 0, fullBack: 0, powerOut: 0, powerBack: 0, push: 0 },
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
      flight: c.round.flight * PHYSICS.dayS,
      flightBack: c.round.flightBack * PHYSICS.dayS,
      fullOut: c.round.fullOut,
      fullBack: c.round.fullBack,
      powerOut: outPerS * c.round.outJ,
      powerBack: backPerS * c.round.backJ,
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

export const reachPc = (star: RuleStar, { cell }: Laws = OWNERS): number => reachM(star.gas ?? GAS_AT_SUN_PER_CM3, cell) / PHYSICS.parsecM;
export const yearsUnderWay = (distancePc: number, { cell }: Laws = OWNERS): number => voyage(distancePc * PHYSICS.parsecM, cell).durationS / PHYSICS.julianYearS;

// source: free: LEAVE is what has gone for other stars when a hundredth of a star like the Sun is covered; they part by how bright each star stands in their sky
const GONE_AT = 0.01;
function leavesFor(star: RuleStar, c: Course, distancePc: number, shareOfSky: number, laws: Laws): number | undefined {
  if (distancePc > reachPc(star, laws)) return undefined;
  const radiusM = star.Rs * SOLAR.radiusM, arrive = shareOfSky * shareThatArrives(distancePc * PHYSICS.parsecM, star.gas ?? GAS_AT_SUN_PER_CM3, laws.cell), perCell = LEAVE / cellCountForCover(GONE_AT, SOLAR.radiusM, laws.cell);
  const cells = FOUND / (arrive * perCell), cover = cells / cellCountForCover(1, radiusM, laws.cell);
  // source: a star held at one level loses in each round what a growing one loses while it grows by e
  if (c.home) return c.t0 + cover / heldCover(c, laws) * c.days / 365.25;
  if (cover >= 0.97 * c.K) return undefined;
  return c.t0 + Math.max(0, grown(c.first, c.K, c.r, Math.max(cover, c.first)));
}

export function outbreak(stars: readonly RuleStar[], origin: RuleStar, beginsYear: number, outbreakLine: number, laws: Laws = OWNERS): Outbreak {
  const sorted = [...stars].sort((left, right) => left.id - right.id);
  const courses = new Map<number, Course>();
  const distancePc = (left: RuleStar, right: RuleStar): number =>
    sqrtExact((left.x - right.x) ** 2 + (left.y - right.y) ** 2 + (left.z - right.z) ** 2);
  const candidates = sorted.filter(star => distancePc(star, origin) <= LAW.far && chooseQuarry(star, laws) >= 0);
  const heldAtHome = laws.holdsAtHome && candidates.includes(origin) && huntersArise(origin, chooseQuarry(origin, laws), laws);
  const light = (star: RuleStar, target: RuleStar): number => target.L / Math.max(distancePc(star, target), 1e-6) ** 2;
  const skies = new Map<number, number>();
  const skyOf = (star: RuleStar): number => {
    const had = skies.get(star.id) ?? sorted.reduce((sum, other) => other === star ? sum : sum + light(star, other), 0);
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
      if (dist > reachPc(sourceStar, laws) || unitDraw(outbreakLine, bestId, targetId, 22) > 0.5) continue;
      const arrivalYear = Math.max(targetCourse.t0, bestTime) + exponentialWait(500 * (dist / 3) ** 2, outbreakLine, bestId, targetId, 23) + yearsUnderWay(dist, laws);
      const previous = visits.get(targetId);
      if (previous === undefined || arrivalYear < previous) visits.set(targetId, arrivalYear);
    }
  }
}

export const seenAt = (observerYear: number, distancePc: number): number =>
  observerYear - distancePc * PHYSICS.parsecM / (PHYSICS.speedOfLightMps * PHYSICS.julianYearS);
