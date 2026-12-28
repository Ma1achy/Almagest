import { describe, expect, it } from 'vitest';
import * as C from '../../../../../src/makers/life/star-life/constants';
import { deadlyHoleM, grainThatOpensM, lightYears, meanWayM, reachM } from '../../../../../src/makers/life/star-life/flight/dust';
import { CRUISE_PUSH_MPS2, legInSystem, rapidityOf, voyage } from '../../../../../src/makers/life/star-life/flight/index';
import { infection, SOL } from '../../../../../src/makers/life/star-life/spread/infection';
import { outbreak, reachPc } from '../../../../../src/makers/life/star-life/spread/outbreak';
import { BOOK, bookRate, bookStart, bookSurvival, chooseQuarry, course, grown, OWNERS, type Laws, type RuleStar } from '../../../../../src/makers/life/star-life/rules';
import { approvedArc, flownAlong, longerThanStraight, placeAt, straightFlightS } from '../../../../../src/makers/life/star-life/flight/flown';
import { strands } from '../../../../../src/makers/life/star-life/flight/arc';
import { KEPT_ARC_FIELD, type Vec3 } from '../../../../../src/makers/life/star-life/growth/surface-noise';

const A = C.ASTROPHAGE_CELL, SUN = C.SOLAR, LY = C.PHYSICS.lightYearM, PC = C.PHYSICS.parsecM / LY, GAS = 0.1;
const withCell = (change: Partial<C.CellKind>): C.CellKind => ({ ...A, ...change });
const cycleOf = (cell: C.CellKind) => OWNERS.round(SOL, SOL.worlds[1]!, 0.94, { ...OWNERS, cell });
const near = (x: number, wanted: number, share: number) => { expect(x / wanted).toBeGreaterThan(1 - share); expect(x / wanted).toBeLessThan(1 + share); };

describe('each number against a sum done another way (chain.py, by hand, or the paper)', () => {
  it.each([
    ['shell, ng', C.coatMassKg(A) * 1e12, 0.0628319], ['full cell, ng', C.cellMassKg(1, A) * 1e12, 16.7526], ['heat given off, W', C.shellHeatW(A), 3.32296e-7], ['years to feed', C.feedDays(SUN.luminosityW, SUN.radiusM) / 365.25, 4.80799],
    ['cruise, c', voyage(8 * LY).cruiseOverC, 0.624119], ['years for 8 light years', voyage(8 * LY).durationS / C.PHYSICS.julianYearS, 13.4838], ['grain for 100 nm, nm', grainThatOpensM(1e-7, rapidityOf(), 0) * 1e9, 9.38], ['reach by a hole of 200 nm, ly', lightYears(meanWayM(2e-7, GAS)) * Math.log(1e13), 26.48],
  ])('%s', (_, ours, other) => near(ours, other, 2e-3));
  it('the light push on an empty and a full shell is what the design says', () => { near(C.radiationPushMps2(SUN.luminosityW, SUN.radiusM, 0), 262, 0.01); near(C.radiationPushMps2(SUN.luminosityW, SUN.radiusM, 1), 1, 0.03); });
  it('8 light years near the Sun', () => near(lightYears(reachM(GAS)), 8, 0.002));
});

describe('a base number moved by a tenth moves what hangs on it, as its law says', () => {
  const more = withCell({ storeJ: 1.1 * A.storeJ }), wider = withCell({ radiusM: 1.1 * A.radiusM }), thicker = withCell({ coatThicknessM: 1.1 * A.coatThicknessM });
  it('the store', () => {
    near(C.feedDays(SUN.luminosityW, SUN.radiusM, 0, more) / C.feedDays(SUN.luminosityW, SUN.radiusM), 1.1, 1e-9);
    near(C.warmYears(more) / C.warmYears(A), 1.1, 1e-9);
    expect(cycleOf(more).rate / cycleOf(A).rate).toBeLessThan(0.925);
    expect(cycleOf(more).outJ / cycleOf(A).outJ).toBeCloseTo((C.cellMassKg(1, more)) / C.cellMassKg(1, A), 9);
    expect(rapidityOf(more)).toBeGreaterThan(rapidityOf(A));
    expect(reachM(GAS, more)).not.toBe(reachM(GAS));
  });
  it('the size', () => {
    near(C.coatMassKg(wider) / C.coatMassKg(A), 1.21, 1e-9);
    near(C.shellHeatW(wider) / C.shellHeatW(A), 1.21, 1e-9);
    near(C.feedDays(SUN.luminosityW, SUN.radiusM, 0, wider) / C.feedDays(SUN.luminosityW, SUN.radiusM), 1 / 1.21, 1e-9);
    near(C.cellCountForCover(0.1, SUN.radiusM, wider) / C.cellCountForCover(0.1, SUN.radiusM), 1 / 1.21, 1e-9);
    near(meanWayM(1e-7, GAS, wider) / meanWayM(1e-7, GAS), 1 / 1.21, 0.03);
    expect(cycleOf(wider).rate).toBeGreaterThan(1.15 * cycleOf(A).rate);
  });
  it('the shell', () => {
    near(deadlyHoleM(thicker) / deadlyHoleM(A), 1.1, 1e-9);
    expect(reachM(GAS, thicker) / reachM(GAS)).toBeGreaterThan(1.1 ** 1.5);
    expect(rapidityOf(thicker)).toBeLessThan(rapidityOf(A));
  });
  it('the gas between the stars', () => near(reachM(2 * GAS) / reachM(GAS), 0.5, 1e-9));
  it('the warmth: by its fourth power', () => near(C.shellHeatW(withCell({ shellTemperatureK: 1.1 * A.shellTemperatureK })) / C.shellHeatW(A), 1.1 ** 4, 1e-9));
});

describe('energy is spent against thrust', () => {
  const leg = legInSystem({ fullness: 1, durationS: 2.3e5, starMassKg: SUN.massKg, starRadiusM: SUN.radiusM });
  it('what a leg spends is what is missing after it', () => { expect(leg.fullnessLeft).toBeCloseTo(1 - leg.spentJ / A.storeJ, 12); });
  it('no less than the momentum gained costs, m v c over the grip', () => { expect(leg.spentJ).toBeGreaterThan(0.95 * C.cellMassKg(1, A) * CRUISE_PUSH_MPS2 * leg.durationS * C.PHYSICS.speedOfLightMps / C.DRIVE_GRIP); });
  it('two go home on what one brought', () => { const r = cycleOf(A); expect(2 * r.fullBack + (r.outJ + 2 * r.backJ) / A.storeJ).toBeCloseTo(1, 9); });
  it('the light lost by the star is stored, given off as heat or spent on the way', () => { const c = course(SOL, 0, 77, -1, 0, 5, OWNERS)!, now = infection(SOL, c, 270, OWNERS); expect(now.arc.powerOut + now.arc.powerBack).toBeLessThan(0.1 * now.cover * SUN.luminosityW); });
});

const able = (id: number, ly: number, more: Partial<RuleStar> = {}): RuleStar => ({ ...SOL, id, x: ly / PC, y: 0, z: 0, ...more });
const clean = SOL.worlds.map(w => ({ ...w, n2: 0 }));
const settledBy = (stars: readonly RuleStar[], line = 3, laws: Laws = OWNERS) => outbreak(stars, stars[0]!, 0, line, laws).courses;
describe('from star to star', () => {
  it('in steps of at most 8 light years; a gap of 9 stops the front', () => {
    expect([...settledBy([0, 6, 12, 18].map((d, i) => able(i + 1, d))).keys()].sort()).toEqual([1, 2, 3, 4]);
    expect([...settledBy([0, 6, 15, 21].map((d, i) => able(i + 1, d))).keys()].sort()).toEqual([1, 2]);
    expect(settledBy([able(1, 0), able(2, 8.05)]).has(2)).toBe(false);
  });
  it('farther through thin gas, less far through thick', () => {
    expect(settledBy([able(1, 0, { gas: 0.05 }), able(2, 12)]).has(2)).toBe(true);
    expect(settledBy([able(1, 0, { gas: 1 }), able(2, 4)]).has(2)).toBe(false);
  });
  it('passes a star without a carbon world', () => { expect(settledBy([able(1, 0), able(2, 5, { worlds: [] }), able(3, 7)]).has(2)).toBe(false); });
  it('goes to the brighter of two at one distance first', () => { const c = settledBy([able(1, 0), able(2, 6, { L: 0.8 }), { ...able(3, 0, { L: 1.4 }), y: 6 / PC }]); expect(c.get(3)!.t0).toBeLessThan(c.get(2)!.t0); });
  it('the hunter comes later or never, and nitrogen as on Venus kills it', () => {
    const lines = Array.from({ length: 40 }, (_, line) => settledBy([0, 5, 10].map((d, i) => able(i + 1, d, { worlds: clean })), line + 1));
    for (const c of lines) for (const one of c.values()) expect(one.home || one.visit >= one.t0).toBe(true);
    expect(lines.some(c => [...c.values()].some(o => !o.home && o.hunter < Infinity))).toBe(true);
    for (const o of settledBy([able(1, 0), able(2, 5)]).values()) expect(o.hunter).toBe(Infinity);
  });
  it('is one story, whoever asks', () => { const stars = [0, 5, 9, 14].map((d, i) => able(i + 1, d)); expect(settledBy([stars[0]!, stars[3]!, stars[2]!, stars[1]!])).toEqual(settledBy(stars)); });
  it('is as slow as growing makes it, not as flying', () => {
    const chain = Array.from({ length: 18 }, (_, i) => able(i + 1, 6 * i)), c = settledBy(chain), last = c.get(18)!;
    expect(last.t0 / 17).toBeGreaterThan(5 * voyage(6 * LY).durationS / C.PHYSICS.julianYearS);
  });
});

describe('the way: the approved arc, flown', () => {
  const place = { field: KEPT_ARC_FIELD, radiusM: SUN.radiusM, seed: 5, strands: 12, planet: 0.4, au: 0.723, planetM: 6.052e6, yearDays: 224.7 }, ask = approvedArc(place, 1, 1, 1, 1);
  const drawn = [true, false].flatMap(out => strands(ask, out)), flown = drawn.map(s => flownAlong(s.W, SUN.radiusM)), STEP_S = 600;
  it('flies the very points that are drawn', () => {
    flown.forEach((f, k) => { f.atM.forEach((p, i) => { p.forEach((v, axis) => expect(v / SUN.radiusM).toBeCloseTo(drawn[k]!.W[i]![axis]!, 9)); }); });
    for (const f of flown) for (let i = 0; i < f.atM.length; i += 37) { const on = placeAt(f, f.timeS[i]!); expect(Math.hypot(...on.atM.map((v, a) => v - f.atM[i]![a]!))).toBeLessThan(1e-6 * f.lengthM); }
  });
  it('is drawn over the straight flight, as when it was approved', () => expect(ask.flight).toBeCloseTo(207999.28895657312, 6));
  it('never stands still under way and never leaps', () => {
    for (const f of flown) {
      for (let i = 1; i < f.speedMps.length - 1; i++) expect(f.speedMps[i]).toBeGreaterThan(0);
      for (let t = STEP_S; t < f.durationS - STEP_S; t += STEP_S) expect(Math.abs(placeAt(f, t).speedMps - placeAt(f, t - STEP_S).speedMps)).toBeLessThan(1.001 * CRUISE_PUSH_MPS2 * STEP_S);
    }
  });
  it('turns nowhere by more than its bound, and slows for its bends', () => {
    for (const { W } of drawn) for (let i = 2; i < W.length; i++) { const [a, b, c] = [W[i - 2]!, W[i - 1]!, W[i]!], p = b.map((v, k) => v - a[k]!), q = c.map((v, k) => v - b[k]!); expect(p.reduce((sum, v, k) => sum + v * q[k]!, 0) / Math.hypot(...p) / Math.hypot(...q)).toBeGreaterThan(Math.cos(65 * Math.PI / 180)); }
    const circle = flownAlong(Array.from({ length: 2000 }, (_, i): Vec3 => [100 * Math.cos(i / 1000), 100 * Math.sin(i / 1000), 0]), SUN.radiusM);
    near(Math.max(...circle.speedMps), Math.sqrt(CRUISE_PUSH_MPS2 * 100 * SUN.radiusM), 0.02);
  });
  it('slows ahead of a bend between two straight runs', () => {
    const QUARTER = Math.PI / 2, WIDE = 20, run = Array.from({ length: 400 }, (_, i) => i / 2);
    const bend = flownAlong([...run.map((x): Vec3 => [x - 200, 0, 0]), ...Array.from({ length: 64 }, (_, i): Vec3 => [WIDE * Math.sin(i / 64 * QUARTER), WIDE * (1 - Math.cos(i / 64 * QUARTER)), 0]), ...run.map((y): Vec3 => [WIDE, WIDE + y, 0])], SUN.radiusM);
    near(bend.speedMps[432]!, Math.sqrt(CRUISE_PUSH_MPS2 * WIDE * SUN.radiusM), 0.02);
    expect(Math.max(...bend.speedMps)).toBeGreaterThan(1.5 * bend.speedMps[432]!);
  });
  it('a straight line takes twice the root of way over push', () => { const line = flownAlong(Array.from({ length: 400 }, (_, i): Vec3 => [i, 0, 0]), SUN.radiusM); near(line.durationS, 2 * Math.sqrt(399 * SUN.radiusM / CRUISE_PUSH_MPS2), 0.002); });
  it('the round takes its days from those strands', () => { const r = cycleOf(A); expect([r.flight, r.flightBack]).toEqual([longerThanStraight().out, longerThanStraight().back].map(k => k * straightFlightS(0.723 * C.PHYSICS.astronomicalUnitM) / 86400)); expect(r.flight).toBeGreaterThan(r.flightBack); });
});

describe('the pace is the book\'s', () => {
  const sun = { ...course(SOL, 0, 77, -1, 0, 5, OWNERS)!, first: bookStart(), K: BOOK.crowd };
  it('1 % dimmer after 9 years and 5 % after 20', () => { expect(infection(SOL, sun, 9, OWNERS).cover).toBeCloseTo(0.01, 12); expect(infection(SOL, sun, 20, OWNERS).cover).toBeCloseTo(0.05, 12); });
  it('by what survives a round, which is a share', () => { const s = bookSurvival(); expect(s).toBeGreaterThan(0.5); expect(s).toBeLessThan(1); expect(OWNERS.live).toEqual([s, s]); });
  it('another star keeps the share, not the years', () => { const cool = OWNERS.round({ ...SOL, L: 0.5 }, SOL.worlds[1]!, bookSurvival(), OWNERS); expect(cool.rate).toBeLessThan(0.6 * bookRate()); });
});

it('a star by its light, its size and a carbon world', () => { expect(chooseQuarry(SOL, OWNERS)).toBe(1); expect(reachPc(SOL) * PC).toBeCloseTo(8, 1); expect(grown(1e-19, 0.25, 0.24, 0.01)).toBeGreaterThan(150); });
