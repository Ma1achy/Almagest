import {
  ASTROPHAGE_CELL,
  FIRST_PASS_CELL,
  PHYSICS,
  SOLAR,
  cellCountForCover,
  cellMassKg,
  coatMassKg,
  crossingFlight,
  drivePowerW,
  feastRadiusM,
  feedDays,
  liftRatio,
  type CellKind,
} from './constants';
import { legInSystem } from './flight';
import { longerThanStraight, straightFlightS } from './flight/flown';
import { SOL, type RuleStar, type RuleWorld } from './system';
import { expExact, lnExact, unitDraw } from './random';

export type { RuleStar, RuleWorld } from './system';

export type Stage = 'none' | 'early' | 'bloom' | 'collapse';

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
  const feed = feedDays(star.L * SOLAR.luminosityW, star.Rs * SOLAR.radiusM, 0, cell);
  const days = 2 * flight + feed + LAW.divide + LAW.quarry;
  const joules = (full: number): number => drivePowerW(LAW.push, cellMassKg(full, cell)) * flight * PHYSICS.dayS;
  return {
    flight,
    flightBack: flight,
    feed,
    days,
    rate: paceOf(survivalShare, days),
    outJ: joules(0),
    backJ: joules(PORTED_BACK),
    fullOut: 0,
    fullBack: PORTED_BACK,
  };
}

// source: STAR-LIFE.md part 2 and "Born in Fire" 6.2: a cell feeds until it is full, divides, carries both cores to the carbon, and two go home on what is left
function ownRound(star: RuleStar, world: RuleWorld, survivalShare: number, { cell }: Laws): Round {
  const luminosityW = star.L * SOLAR.luminosityW;
  const orbitM = world.au * PHYSICS.astronomicalUnitM;
  const from = { starMassKg: star.M * SOLAR.massKg, starRadiusM: star.Rs * SOLAR.radiusM };
  const straightS = straightFlightS(orbitM);
  const longer = longerThanStraight();
  const out = legInSystem({ ...from, fullness: 1, durationS: longer.out * straightS }, cell);
  const back = legInSystem({ ...from, fullness: out.fullnessLeft / 2, durationS: longer.back * straightS }, cell);
  const feed = (1 - back.fullnessLeft) * feedDays(luminosityW, from.starRadiusM, 0, cell);
  const flight = out.durationS / PHYSICS.dayS;
  const flightBack = back.durationS / PHYSICS.dayS;
  const days = flight + flightBack + feed + LAW.divide + LAW.quarry;
  return {
    flight,
    flightBack,
    feed,
    days,
    rate: paceOf(survivalShare, days),
    outJ: out.spentJ,
    backJ: back.spentJ,
    fullOut: 1,
    fullBack: back.fullnessLeft,
  };
}

// source: cloud/star-life, old/rules.ts and old/cell.ts
export const PORTED: Laws = {
  cell: FIRST_PASS_CELL,
  live: [0.512, 0.545],
  dose: 0.06,
  held: [0.05, 0.10],
  holdsAtHome: false,
  leastLift: 0.45,
  mostLift: 2.2,
  round: portedRound,
};

// source: `dose`: design, "Born in Fire" 16.2: any nitrogen one can measure is deadly, and the 3.5 % of Venus kills; the value within that is free. `leastLift`: an empty shell that eats 2 F and is pushed by F hovers down to a lift of a half. `held` is free
export const OWNERS: Laws = {
  cell: ASTROPHAGE_CELL,
  get live() {
    const share = bookSurvival();
    return [share, share] as const;
  },
  dose: 1e-4,
  held: [0.0006, 0.0018],
  holdsAtHome: true,
  leastLift: 0.5,
  mostLift: Infinity,
  round: ownRound,
};

// source: cloud/star-life, old/rules.ts: how much of a star a mat covers before it crowds itself out
const CROWD = { least: 0.12, more: 0.30, power: 1.3 };
const USUAL_CROWD = CROWD.least + CROWD.more / (1 + CROWD.power);
// source: set so that the pace is the book's: the Sun 1 % dimmer after 9 years and 5 % after 20, as told by thescience360.com and projecthailmary.net, not read in the novel itself; of a star of the usual crowding
export const BOOK = { years: [9, 20], cover: [0.01, 0.05], crowd: USUAL_CROWD } as const;
export const bookRate = (): number => grown(BOOK.cover[0], BOOK.crowd, 1, BOOK.cover[1]) / (BOOK.years[1] - BOOK.years[0]);
export const bookStart = (): number => logisticCover(BOOK.cover[0], BOOK.crowd, bookRate(), -BOOK.years[0]);
let survival: number | undefined;
export const bookSurvival = (): number => survival ??= expExact(bookRate() * ownRound(SOL, SOL.worlds[1]!, 1, OWNERS).days / 365.25) / 2;

export function carbon(world: RuleWorld): number {
  if (world.carbonKg !== undefined) return world.carbonKg;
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

export const heldCover = (c: Course, laws: Laws): number => laws.held[0] + (laws.held[1] - laws.held[0]) * unitDraw(c.seed, 33);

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

export const seenAt = (observerYear: number, distancePc: number): number =>
  observerYear - distancePc * PHYSICS.parsecM / (PHYSICS.speedOfLightMps * PHYSICS.julianYearS);
