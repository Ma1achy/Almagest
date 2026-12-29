import { describe, expect, it } from 'vitest';
import * as C from '../../src/makers/star-life/constants';
import { deadlyHoleM, grainThatOpensM, lightYears, meanWayM, reachM } from '../../src/makers/star-life/dust';
import { legInSystem, rapidityOf, turnHeightM, voyage } from '../../src/makers/star-life/flight';
import { chooseQuarry, course, grown, infection, outbreak, OWNERS, reachPc, SOL, type Laws, type RuleStar } from '../../src/makers/star-life/rules';
import type { V3 } from '../../src/makers/star-life/surface-noise';
import { placeOnWay, pushDirection, wayBack, wayOut, type WayAsk } from '../../src/makers/star-life/way';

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
  const leg = legInSystem({ fullness: 1, stretchesM: [1.08e11], starMassKg: SUN.massKg, starRadiusM: SUN.radiusM });
  it('what a leg spends is what is missing after it', () => { expect(leg.fullnessLeft).toBeCloseTo(1 - leg.spentJ / A.storeJ, 12); });
  it('no less than the momentum gained costs, m v c over the grip', () => { expect(leg.spentJ).toBeGreaterThan(0.95 * C.cellMassKg(1, A) * 2 * leg.peakSpeedMps * C.PHYSICS.speedOfLightMps / C.DRIVE_GRIP); });
  it('two go home on what one brought', () => { const r = cycleOf(A); expect(2 * r.fullBack + (r.outJ + 2 * r.backJ) / A.storeJ).toBeCloseTo(1, 9); });
  it('the light lost by the star is stored, given off as heat or spent on the way', () => { const c = course(SOL, 0, 77, -1, 0, 5, OWNERS)!, now = infection(SOL, c, 178, OWNERS); expect(now.arc.powerOut + now.arc.powerBack).toBeLessThan(0.1 * now.cover * SUN.luminosityW); });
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

describe('the way: led by light, along the field, by its own push', () => {
  const ask: WayAsk = { luminosityW: SUN.luminosityW, radiusM: SUN.radiusM, fieldG: 5, pole: [0, 0, 1], orbitM: 0.723 * C.PHYSICS.astronomicalUnitM, planetAngleRad: 0.4, yearS: 224.7 * 86400, side: 1 };
  const out = wayOut(ask), end = out.at(-1)!, back = wayBack(ask);
  it('straight up from the pole, then sharply across, and it meets the planet where that has gone', () => {
    const top = out.find(p => p.atM[2] >= turnHeightM(ask.luminosityW) * (1 - 1e-9))!;
    expect(Math.hypot(top.atM[0], top.atM[1])).toBeLessThan(1);
    const a = ask.planetAngleRad + 2 * Math.PI * end.timeS / ask.yearS;
    expect(Math.hypot(end.atM[0] - ask.orbitM * Math.cos(a), end.atM[1] - ask.orbitM * Math.sin(a), end.atM[2])).toBeLessThan(1e6);
    near(end.timeS / 86400, cycleOf(A).flight, 0.01);
  });
  it('home straight to the star', () => { for (const t of [0.2, 0.5, 0.9]) { const p = placeOnWay(back, t * back.at(-1)!.timeS); expect(p[2]).toBe(0); expect(Math.atan2(p[1], p[0])).toBeCloseTo(ask.planetAngleRad, 9); } });
  it('a star without an ordered field gives no line: they go straight from where they are', () => { expect(wayOut({ ...ask, fieldG: 0 }).every(p => Math.abs(p.atM[2]) < 1e6)).toBe(true); });
  it('hungry to the star, full away from it and then to carbon dioxide; no light, no way', () => {
    const starFlux: V3 = [0, 0, -5], carbonFlux: V3 = [3, 0, -1], high = 1.01 * turnHeightM(SUN.luminosityW), at = (fullness: number, heightM: number, light: V3 = starFlux) => pushDirection({ starFlux: light, carbonFlux, fullness, heightM }, SUN.luminosityW);
    expect(at(0.3, 0)).toEqual([0, 0, -1]);
    expect(at(1, 1e9)![2]).toBeCloseTo(1);
    expect(at(1, high)![0]).toBeGreaterThan(0.9);
    expect(at(0.3, 0, [0, 0, 0])).toBeUndefined();
  });
});

it('a star by its light, its size and a carbon world', () => { expect(chooseQuarry(SOL, OWNERS)).toBe(1); expect(reachPc(SOL) * PC).toBeCloseTo(8, 1); expect(grown(1e-19, 0.25, 0.24, 0.01)).toBeGreaterThan(150); });
