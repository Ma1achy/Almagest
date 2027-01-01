import { it, expect, describe } from 'vitest';
import { sampleCauses } from './causes';
import {
  deriveWorldPeople,
  ALL_PEOPLE_BASES,
  ARCHITECTURE_WAYS,
  validatePeopleRecord,
  selectArchitectureWay,
  momentAtElapsedYears,
  buildWorldCivilisation,
  buildTownByAddress,
  evaluateCivilisationAt,
  buildRegionGrid,
  planRegionSettlements,
  buildRegionRoutes,
} from '../../../../../src/makers/built/settlements';
import { blend } from '../../../../../src/makers/shared/records/design/blend';
import { designs } from '../../../../../src/makers/shared/records/design/designs';
import { vary } from '../../../../../src/makers/shared/records/design/vary';
import { draw as drawRecord } from '../../../../../src/makers/shared/records/draw';
import { LAND, ground } from './land';
import { filmMoment } from '../../../../../src/universe/time/clock';
import { succeeded, failed } from '../../../../../src/core/result';
import { wayFinderOn } from '../../../makers/built/settlements/settlement-ground';
import { WORLDS } from '../../../../../src/makers/land/planet-sites/living/record';
import { groundOfCell } from '../../../../../src/engine/run/fields/near';
import { surfaceOfWorld } from '../../../../../src/engine/render/settlements';

describe('settlements bones', () => {
  it('stays off at rarity 0 and monotonically adds worlds when rarity rises', () => {
    const offHits: number[] = [];
    const lowHits: number[] = [];
    const highHits: number[] = [];
    for (let seed = 1; seed <= 80; seed++) {
      const c = sampleCauses(seed * 97);
      if (deriveWorldPeople(c, { peoplesRarity: 0 })) offHits.push(seed);
      if (deriveWorldPeople(c, { peoplesRarity: 0.25 })) lowHits.push(seed);
      if (deriveWorldPeople(c, { peoplesRarity: 1.0 })) highHits.push(seed);
    }
    expect(offHits).toEqual([]);
    expect(highHits.length).toBeGreaterThan(lowHits.length);
    for (const seed of lowHits) expect(highHits).toContain(seed);
  });

  it('validates all human and other-society bases and blends without mutating originals', () => {
    expect(ALL_PEOPLE_BASES.length).toBeGreaterThanOrEqual(11);
    expect(ARCHITECTURE_WAYS.length).toBeGreaterThanOrEqual(50);
    for (const base of ALL_PEOPLE_BASES) {
      expect(validatePeopleRecord(base)).toEqual([]);
    }
    const first = ALL_PEOPLE_BASES[0]!;
    const second = ALL_PEOPLE_BASES[ALL_PEOPLE_BASES.length - 1]!;
    const snapFirst = JSON.stringify(first);
    const snapSecond = JSON.stringify(second);
    const blended = blend(`people:${first.id}`, `people:${second.id}`, 0.4, 9999, designs());
    if (!blended.ok) throw new Error(blended.error.kind);
    expect(validatePeopleRecord(blended.value.body as typeof first)).toEqual([]);
    expect(JSON.stringify(first)).toBe(snapFirst);
    expect(JSON.stringify(second)).toBe(snapSecond);
    const way = selectArchitectureWay(0.6, 286, 1.0, true, 555);
    expect(way.id.length).toBeGreaterThan(0);
  });

  it('any two bases mix, and any may vary: lawful each time, and nobody where peoples are off', () => {
    const bases = designs(), all = bases.ofKind('people');
    expect(all.map(d => d.id)).toEqual(ALL_PEOPLE_BASES.map(p => `people:${p.id}`));
    for (const a of all) for (const b of all) {
      const mixed = blend(a.id, b.id, 0.35, 5, bases);
      expect(mixed.ok ? validatePeopleRecord(mixed.value.body as (typeof ALL_PEOPLE_BASES)[number]) : mixed.error, `${a.id} ${b.id}`).toEqual([]);
    }
    for (const a of all) { const varied = vary(a, 3, 0.4, bases);
    expect(varied.ok ? validatePeopleRecord(varied.value.body as (typeof ALL_PEOPLE_BASES)[number]) : varied.error, a.id).toEqual([]); }
    expect(drawRecord('people', { causes: { warmth: 285 }, imagined: [] }, 1, bases)).toMatchObject({ ok: false, error: { kind: 'nothing-fits' } });
  });

  it('is closed-form across jump vs stepped, query order, and 30 vs 240 fps', () => {
    const causes = sampleCauses(777);
    const origin = 0n;
    const config = { peoplesRarity: 1, referenceOriginMoment: origin };
    const overrides = { forcePresent: true, originMoment: origin };
    const targetMoment = momentAtElapsedYears(origin, 1100);

    const jumped = buildWorldCivilisation(causes, config, targetMoment, overrides, { ...LAND, regionCount: 2, gridSize: 48 });
    expect(jumped).not.toBeNull();

    for (const yr of [0, 200, 600, 900, 1100]) {
      buildWorldCivilisation(causes, config, momentAtElapsedYears(origin, yr), overrides, { ...LAND, regionCount: 2, gridSize: 48 });
    }
    const stepped = buildWorldCivilisation(causes, config, targetMoment, overrides, { ...LAND, regionCount: 2, gridSize: 48 });
    const reverse = buildWorldCivilisation(causes, config, targetMoment, overrides, { ...LAND, regionCount: 2, gridSize: 48 });
    expect(stepped!.totalWorldPopulationCount).toBe(jumped!.totalWorldPopulationCount);
    expect(reverse!.totalWorldPopulationCount).toBe(jumped!.totalWorldPopulationCount);

    const addr = jumped!.regions[0]!.settlements.sites[0]!.address;
    const townA = buildTownByAddress(jumped!, addr)!;
    const townB = buildTownByAddress(stepped!, addr)!;
    const townReverse = buildTownByAddress(reverse!, addr)!;
    expect(townA).toEqual(townB);
    expect(townA).toEqual(townReverse);

    expect(jumped!.regions[0]!.routes.routes.length).toBeGreaterThan(0);
    const t30 = filmMoment(targetMoment, 30, 1 / 30, 1);
    const t240 = filmMoment(targetMoment, 240, 1 / 240, 1);
    expect(t30).toBe(t240);
    const snap30 = evaluateCivilisationAt(jumped!.record, t30);
    const snap240 = evaluateCivilisationAt(jumped!.record, t240);
    expect(snap30).toEqual(snap240);
  });

  it('without fields only the sea feeds them, and few', () => {
    const headsWith = (arableShare: number) => evaluateCivilisationAt(
      deriveWorldPeople(sampleCauses(12, { arableShare }), { peoplesRarity: 1 }, { forcePresent: true, originMoment: 0n })!,
      momentAtElapsedYears(0n, 60000)
    ).populationCount;
    expect(headsWith(0)).toBeGreaterThan(0);
    expect(headsWith(0)).toBeLessThan(0.1 * headsWith(0.32));
  });

  it('however many are wanted, no more settle than the fields of the region feed', () => {
    const record = deriveWorldPeople(sampleCauses(31), { peoplesRarity: 1 }, { forcePresent: true, originMoment: 0n })!, grid = buildRegionGrid(ground, 31, { size: 64 });
    for (const yr of [200, 1000, 2400]) {
      const reg = planRegionSettlements(grid, record, evaluateCivilisationAt(record, momentAtElapsedYears(0n, yr)), 'r', 31, { targetRegionPopulation: 1e12 });
      expect(reg.totalPopulationCount).toBeGreaterThan(0);
      expect(reg.totalPopulationCount).toBeLessThanOrEqual(reg.sites.reduce((sum, s) => sum + s.foodCapacityHeads, 0) + reg.sites.length);
    }
  });

  it('streams run where the world has fresh water, and nowhere else', () => {
    const grid = buildRegionGrid(ground, 5, { size: 64 });
    expect(grid.streams.length).toBeGreaterThan(0);
    for (const stream of grid.streams) for (const [e, n] of stream.points.slice(0, -1)) expect(ground.hasFreshWater(e, n)).toBe(true);
    expect(buildRegionGrid({ ...ground, hasFreshWater: () => false }, 5, { size: 64 }).streams).toEqual([]);
  });

  describe('ways are asked for, never made here', () => {
    const record = deriveWorldPeople(sampleCauses(2026), { peoplesRarity: 1 }, { forcePresent: true, originMoment: 0n })!;
    const snapshot = evaluateCivilisationAt(record, momentAtElapsedYears(0n, 2300)), grid = buildRegionGrid(ground, 2026, { size: 64 });
    const settlements = planRegionSettlements(grid, record, snapshot, 'r', 2026, { maxSites: 8 });
    it('without a finder there are no roads, and it says so', () => {
      const net = buildRegionRoutes(grid, settlements, snapshot);
      expect(net.routes).toEqual([]);
      expect(net.missing.length).toBeGreaterThanOrEqual(settlements.sites.length - 1);
      expect(new Set(net.missing.map(m => m.why))).toEqual(new Set(['finding ways is not in yet']));
    });
    it('a way through the sea is refused', () => {
      const net = buildRegionRoutes(grid, settlements, snapshot, { find: ({ from, to }) => succeeded([from, [-9500, 0], to]) });
      expect(net.routes.filter(r => r.kind !== 'ship-lane')).toEqual([]);
      expect(net.missing[0]!.why).toMatch(/leaves its ground/);
    });
    it('what the finder says is passed on, and each worn way is told to the next', () => {
      const worn: number[] = [], finder = wayFinderOn(ground);
      buildRegionRoutes(grid, settlements, snapshot, { find: ask => { if (ask.by === 'cart') worn.push(ask.worn.length); return finder.find(ask); } });
      expect(worn.slice(0, 3)).toEqual([0, 1, 2]);
      expect(buildRegionRoutes(grid, settlements, snapshot, { find: () => failed({ kind: 'no-way', why: 'a gorge' }) }).missing[0]!.why).toBe('a gorge');
    });
  });

  it('stands on the heights, water, warmth and rain of the world itself', () => {
    const planet = Object.values(WORLDS).find(w => w.water > 0.4 && w.water < 0.9)!, radiusM = 6.371e6, centre = [0, 0.6, 0.8] as const;
    const world = groundOfCell({ planet, seed: planet.seed, gravity: planet.gravity, oldestGyr: planet.age } as Parameters<typeof groundOfCell>[0], radiusM, { frame: 'x', at: [2, 0, 0], level: 0 });
    if (!world.climate || !world.water) throw new Error('this world has no water');
    const surface = surfaceOfWorld({ ...world, climate: world.climate, water: world.water }, centre, radiusM);
    expect(surface.elevationM(0, 0)).toBe(world.relief([0, 0.6, 0.8]));
    expect(surface.temperatureK(0, 0)).toBe(world.climate([0, 0.6, 0.8]).kelvin);
    expect(surface.rainMYr(0, 0)).toBeCloseTo(world.climate([0, 0.6, 0.8]).rainMm * 0.365, 9);
    expect(buildRegionGrid(surface, 1, { size: 16 }).unknown).toEqual(['ore', 'wood']);
  });
});
