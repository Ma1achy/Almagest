import { describe, expect, it } from 'vitest';
import { censusOfWeb } from '../../../../../src/engine/simulate/life/census/census';
import { airOf, aloftCensus } from '../../../../../src/engine/simulate/life/census/aloft';
import { rockCensus } from '../../../../../src/engine/simulate/life/census/rock';
import { apportion, baseLevel, childrenOf, placer, type Grounds } from '../../../../../src/engine/simulate/life/census/placer';
import { crowdsOf, insideCell, leafLevel, onesOf, type CrowdedCell } from '../../../../../src/engine/simulate/life/census/ones';
import { seasonOf } from '../../../../../src/engine/simulate/life/census/season';
import { worldLife } from '../../../../../src/makers/life/biospheres';
import type { PlaceConditions } from '../../../../../src/makers/life/biospheres';
import type { SphereCell } from '../../../../../src/makers/life/biospheres/fields';
import { seasonAt } from '../../../../../src/makers/life/biospheres/habitat/world';
import { WORLDS } from '../../../../../src/makers/land/planet-sites/living/record';
import { succeeded } from '../../../../../src/core/result';
import { steps, type Moment } from '../../../../../src/universe/time/clock';
import { doorOf, EARTH, value } from '../../../makers/life/biospheres/kit';

const R = EARTH.radiusM, DAY = 86400;
const at = (seconds: number): Moment => steps(seconds);

const CLIMATES: Readonly<Record<string, Partial<PlaceConditions>>> = {
  polar: { meanWarmthC: -22, coldestMonthC: -38, warmestMonthC: -2, rainMmYr: 150, wetness: 0.3, soilShare: 0.1 },
  tundra: { meanWarmthC: -6, coldestMonthC: -24, warmestMonthC: 8, rainMmYr: 250, wetness: 0.7, soilShare: 0.35 },
  boreal: { meanWarmthC: 2, rainMmYr: 600, wetness: 0.72, soilShare: 0.6 },
  temperate: { meanWarmthC: 10, rainMmYr: 1100, wetness: 0.66 },
  chalk: { meanWarmthC: 11, rainMmYr: 700, wetness: 0.36, soilShare: 0.4, windMS: 9, slope: 0.3 },
  steppe: { meanWarmthC: 9, rainMmYr: 320, wetness: 0.24, soilShare: 0.6 },
  desert: { meanWarmthC: 24, rainMmYr: 60, wetness: 0.08, soilShare: 0.15, lightShare: 1.1 },
  savanna: { meanWarmthC: 24, rainMmYr: 850, wetness: 0.45 },
  rainforest: { meanWarmthC: 26, rainMmYr: 2800, wetness: 0.85 },
  marsh: { meanWarmthC: 14, rainMmYr: 1500, wetness: 0.97, slope: 0.005 },
};
const NAMES = Object.keys(CLIMATES);

function climateOf(name: string): Partial<PlaceConditions> {
  const over = CLIMATES[name]!, mean = over.meanWarmthC!;
  return { coldestMonthC: mean - 7, warmestMonthC: mean + 7, ...over };
}

function grounds(name: string, date: Moment, seed = 1000 + NAMES.indexOf(name)): Grounds {
  const world = { ...EARTH, worldSeed: seed }, life = worldLife(world, doorOf(world, () => 500, () => climateOf(name)));
  const { yearPhase } = seasonAt(date, world.yearS);
  return { seed, radiusM: R, census: dir => { const web = life.webAt([dir[0], dir[1], dir[2]], date); return web.ok ? succeeded(censusOfWeb(web.value, yearPhase)) : succeeded({ entries: [], why: web.error.kind }); } };
}

const BASE = baseLevel(R);
const cellAt = (level: number): SphereCell => { const s = 2 ** (level - BASE); return { face: 0, level, i: Math.floor(1200.5 * s), j: Math.floor(900.5 * s) }; };
const HOME = cellAt(BASE), PARENT = { face: 0, level: BASE - 1, i: HOME.i >> 1, j: HOME.j >> 1 };
const totals = (cells: readonly CrowdedCell[]) => {
  const out: Record<string, number> = {};
  for (const c of cells) for (const { entry, living } of c.forms) out[entry.form.id] = (out[entry.form.id] ?? 0) + living;
  return out;
};
const groupsAt = (name: string) => new Set(value(grounds(name, 0n).census([1, 0, 0], 0n)).entries.map(e => e.form.group));
const YEAR = DAY * 365.25;

describe('one census over ten climates', () => {
  it('gives different lives by need, with a reason for each', () => {
    const lists = NAMES.map(name => value(grounds(name, at(YEAR / 2)).census([1, 0, 0], 0n)).entries);
    for (const entries of lists) for (const e of entries) {
      expect(e.why.length).toBeGreaterThan(0);
      expect(e.perM2).toBeGreaterThan(0);
    }
    expect(new Set(lists.map(l => l.map(e => e.form.id).join())).size).toBe(NAMES.length);
    expect(groupsAt('rainforest').has('tree')).toBe(true);
    expect(groupsAt('temperate').has('herb')).toBe(true);
    expect(groupsAt('temperate').has('fruit-body') || groupsAt('boreal').has('fruit-body')).toBe(true);
    expect(groupsAt('tundra').has('lichen')).toBe(true);
    expect(groupsAt('polar').has('fruit-body')).toBe(false);
    for (const name of NAMES) {
      const ids = value(grounds(name, 0n).census([1, 0, 0], 0n)).entries.map(e => e.form.name);
      expect(ids.filter((x, i) => ids.indexOf(x) !== i)).toEqual([]);
      expect(ids.filter(x => x === 'dusk-fern' || x === 'gale-mat' || x === 'float-bladder')).toEqual([]);
    }
    expect(groupsAt('desert').has('reef')).toBe(false);
  });

  it('counts the same at three levels, for each climate', () => {
    for (const name of NAMES) {
      const world = grounds(name, 0n), place = placer(world);
      const coarse = value(crowdsOf(world, place, PARENT, 0n));
      const middle = childrenOf(PARENT).map(c => value(crowdsOf(world, place, c, 0n)));
      const fine = childrenOf(PARENT).flatMap(childrenOf).map(c => value(crowdsOf(world, place, c, 0n)));
      expect(totals(middle)).toEqual(totals([coarse]));
      expect(totals(fine)).toEqual(totals([coarse]));
    }
  });

  it('answers the same in any order of asking', () => {
    const asked = [PARENT, cellAt(BASE + 3), HOME, cellAt(BASE + 6), cellAt(BASE + 1)];
    const answers = (order: readonly SphereCell[]) => {
      const world = grounds('temperate', 0n), place = placer(world);
      return new Map(order.map(c => [c, JSON.stringify(value(crowdsOf(world, place, c, 0n)).forms.map(f => [f.entry.form.id, f.living]))]));
    };
    const forth = answers(asked), back = answers([...asked].reverse());
    for (const c of asked) expect(back.get(c)).toBe(forth.get(c));
  });

  it('lists single ones that are as many as were counted and lie where they are asked for', () => {
    const world = grounds('temperate', 0n), place = placer(world), coarse = value(crowdsOf(world, place, HOME, 0n));
    const tree = coarse.forms.find(f => f.entry.form.group === 'tree')!;
    const level = leafLevel(R, tree.entry.form, BASE), s = 2 ** (level - BASE), cell = { face: 0, level, i: HOME.i * s, j: HOME.j * s };
    const counted = value(crowdsOf(world, place, cell, 0n)).forms.find(f => f.entry.form.id === tree.entry.form.id)?.living ?? 0;
    const ones = value(onesOf(world, place, cell, 0n, 0, 1e7)).ones.filter(o => o.formId === tree.entry.form.id);
    expect(ones.length).toBe(counted);
    for (const one of ones) expect(insideCell(cell, one.dir)).toBe(true);
    const finer = childrenOf(cell).map(c => value(onesOf(world, place, c, 0n, 0, 1e7)).ones.filter(o => o.formId === tree.entry.form.id).length);
    expect(finer.reduce((a, b) => a + b, 0)).toBe(counted);
  });

  it('takes away by date what a person took, and grows it again later', () => {
    const world = grounds('temperate', 0n), place = placer(world);
    const level = BASE + 6, cell = cellAt(level);
    const before = value(onesOf(world, place, cell, 0n, 3, 1e6)).ones, one = before.find(o => o.ageYr > 1)!;
    const taken = [{ id: one.id, since: 0n }];
    const after = value(onesOf(world, place, cell, 0n, 3, 1e6, taken)).ones.find(o => o.id === one.id)!;
    expect(after.taken).toBe(true);
    const later = value(onesOf(world, place, cell, at(2000 * YEAR), 3, 1e6, taken)).ones.find(o => o.id === one.id)!;
    expect(later.taken).toBe(false);
    const n = (t: typeof taken) => value(crowdsOf(world, place, cell, 0n, t)).forms.find(f => f.entry.form.id === one.formId)?.living ?? 0;
    expect(n(taken)).toBe(n([]) - 1);
  });

  it('turns a year of leaves at one place, and ages what stands over three days', () => {
    const face = { monthlyWarmthC: Array.from({ length: 12 }, (_, m) => 10 - 12 * Math.cos(2 * Math.PI * m / 12)), monthlyRainMm: Array.from({ length: 12 }, () => 80) };
    const [winter, spring, summer, autumn] = [0, 0.3, 0.55, 0.8].map(p => seasonOf('deciduous', face, p));
    expect(winter!.leaf).toBeLessThan(0.1);
    expect(spring!.leaf).toBeGreaterThan(winter!.leaf);
    expect(summer!.leaf).toBeGreaterThan(0.9);
    expect(autumn!.turned).toBeGreaterThan(0.3);
    expect(summer!.turned).toBeLessThan(0.05);
    const herbs = [0.05, 0.3, 0.55, 0.8].map(p => value(grounds('temperate', at(p * YEAR)).census([1, 0, 0], 0n)).entries.map(e => e.leaf.leaf + e.leaf.turned + e.leaf.growth).reduce((a, b) => a + b, 0));
    expect(new Set(herbs.map(x => x.toFixed(3))).size).toBeGreaterThan(2);
    const world = grounds('boreal', 0n), place = placer(world), cell = cellAt(BASE + 8);
    const ages = [0, 1, 2].map(d => value(onesOf(world, place, cell, at(d * DAY), 0, 1e5)).ones[0]!);
    expect(ages[1]!.id).toBe(ages[0]!.id);
    expect(ages[1]!.ageYr).not.toBe(ages[0]!.ageYr);
  });

  it('splits whole numbers without losing one', () => {
    expect(apportion(10, [1, 1, 1, 0]).reduce((a, b) => a + b, 0)).toBe(10);
    expect(apportion(7, [0, 0, 0, 0]).reduce((a, b) => a + b, 0)).toBe(7);
  });
});

describe('life in air and in rock', () => {
  const giant = { ...WORLDS.giant, warmth: 170 };

  it('is off without imagined life', () => {
    expect(aloftCensus(airOf(giant, 'g'), false).entries).toEqual([]);
    expect(rockCensus({ surfaceK: 220, heatWm2: 0.05, radiusM: 3e6, icy: false }, false).entries).toEqual([]);
  });

  it('floats in a warm giant and counts the same at three levels', () => {
    const census = aloftCensus(airOf(giant, 'g'), true);
    expect(census.entries.length).toBeGreaterThan(0);
    const world: Grounds = { seed: 5, radiusM: 7e7, census: () => succeeded(census) }, place = placer(world), base = baseLevel(world.radiusM);
    const parent = { face: 2, level: base - 1, i: 100, j: 100 };
    const coarse = value(crowdsOf(world, place, parent, 0n)), middle = childrenOf(parent).map(c => value(crowdsOf(world, place, c, 0n)));
    const fine = childrenOf(parent).flatMap(childrenOf).map(c => value(crowdsOf(world, place, c, 0n)));
    expect(totals(middle)).toEqual(totals([coarse]));
    expect(totals(fine)).toEqual(totals([coarse]));
  });

  it('lives in rock only where water stays liquid', () => {
    expect(rockCensus({ surfaceK: 220, heatWm2: 0.05, radiusM: 3e6, icy: false }, true).entries.length).toBe(1);
    expect(rockCensus({ surfaceK: 700, heatWm2: 0.05, radiusM: 3e6, icy: false }, true).entries).toEqual([]);
  });
});
