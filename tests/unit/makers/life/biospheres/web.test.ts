import { describe, expect, it } from 'vitest';
import { direction } from '../../../../../src/core/math/geometry/cube';
import { filmMoment, steps, YEAR_S } from '../../../../../src/universe/time/clock';
import { isTall, PATCH_M, worldLife, type Dir3, type WorldLife } from '../../../../../src/makers/life/biospheres';
import { lightUnder, UPPER_M } from '../../../../../src/makers/life/biospheres/habitat/conditions';
import { openWaters } from '../../../../../src/makers/land/waters/face';
import { watersWorldOf } from '../../../../../src/kinds/land/planet/living/sea/waters-of';
import { buildBarrierGraph } from '../../../../../src/makers/life/biospheres/habitat/barriers';
import type { EraList } from '../../../../../src/makers/life/biospheres/era-list';
import { branchGrown } from '../../../../../src/makers/life/biospheres/grown';
import { alike, livesIn, MEDIA, shares, skillOf, usedMedia, type MediaUse } from '../../../../../src/makers/life/biospheres/habitat/media';
import { evaluateNeeds } from '../../../../../src/makers/life/biospheres/habitat/niche';
import type { SpeciesRecord } from '../../../../../src/makers/life/biospheres/record';
import { oxygenAtAge } from '../../../../../src/makers/life/biospheres/habitat/world';
import { swingsOf } from '../../../../../src/makers/life/biospheres/habitat/swings';
import { solvePlaceWeb, type PlaceWeb } from '../../../../../src/makers/life/biospheres/web';
import { broadGroundM } from '../../../../../src/kinds/land/planet/living/ground/broad';
import { globe } from '../../../../../src/makers/land/planet-sites/living/globe';
import { lifeOnGlobe, lifeWorldOf } from '../../../../../src/kinds/land/planet/living/life-of-body';
import { WORLDS } from '../../../../../src/makers/land/planet-sites/living/record';
import { standsInCell } from '../../../../../src/engine/simulate/life';
import { UniverseChanges } from '../../../../../src/names/change/updates';
import { changesFace } from '../../../../../src/names/change/face';
import { addressKey, type ChangeAddress } from '../../../../../src/names/change/address';
import { lifeAtAddress } from '../../../../../src/session/life-web/at';
import lifePlug from '../../../../../src/session/life-web/plug';
import { facesFor } from '../../../../../src/session/plug/faces';
import { savingFor } from '../../../../../src/session/saving/registry';
import type { Plug, Visit } from '../../../../../src/session/plug/contract';
import { NONE } from '../../../../../src/universe/common';
import { failed, succeeded } from '../../../../../src/core/result';
import { EXTINCTION, lifeEdits } from '../../../../../src/session/life-web/edits';
import { coastPlace, doorOf, EARTH, value } from './kit';

const R = 6.371e6, planet = WORLDS.wet, map = globe(planet, R), spots = Array.from({ length: 30 }, (_, i) => direction(i % 6, 0.9 * Math.sin(i * 2.4), 0.9 * Math.cos(i * 1.7)));
const wetWorld = lifeOnGlobe(planet, map, { ...lifeWorldOf(planet, R, 'wet', 0), ageGyr: 4.5, earthLike: true });
const webs = spots.map(dir => value(wetWorld.webAt(dir, 0n)));
const unit = (x: number, y: number, z: number): Dir3 => { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; };
const angle = (a: Dir3, b: Dir3) => Math.acos(Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])));
const ids = (web: PlaceWeb) => web.species.map(s => s.record.id).sort();

const HILL = unit(1, 0, 0.09);
const islands = (dir: Dir3) => {
  const a = angle(dir, [1, 0, 0]), b = angle(dir, [-1, 0, 0]);
  return a < 0.28 ? 60 + 180 * Math.cos(a / 0.28 * Math.PI / 2) + 620 * Math.exp(-((angle(dir, HILL) / 0.06) ** 2)) : b < 0.28 ? 60 + 180 * Math.cos(b / 0.28 * Math.PI / 2) : -1800;
};
const THIRD = unit(1, -0.8, -0.8);
const twoIslands = () => worldLife(EARTH, doorOf(EARTH, islands, dir => islands(dir) < 0 ? {} : { aspectSun: 0.7 * Math.tanh(30 * (HILL[2] - dir[2])), windMS: 6 }));

describe('the web of a place', () => {
  it('keeps carbon, nitrogen and phosphorus: what plants take in comes back or is laid down', () => {
    let life = 0;
    for (const { matter } of webs) for (const e of ['C', 'N', 'P'] as const) {
      const out = matter.given[e] + matter.buried[e] + matter.left[e];
      if (matter.fixed[e] > 0) life++;
      expect(Math.abs(out - matter.fixed[e])).toBeLessThanOrEqual(1e-6 * matter.fixed[e] + 1e-12);
    }
    expect(life).toBeGreaterThan(60);
  });

  it('spends less at every step up, on what the plants made', () => {
    for (const { energyWm2: e, meals, species } of webs) {
      expect(e.eater + e.hunter + e.decomposer).toBeLessThanOrEqual(e.producer * (1 + 1e-6));
      if (e.eater > 0) expect(e.hunter).toBeLessThan(e.eater);
      for (const s of species) {
        const bitten = meals.filter(m => m.foodId === s.record.id).reduce((a, m) => a + m.gCM2Yr, 0);
        expect(bitten).toBeLessThanOrEqual(s.growsGM2Yr * (1 + 1e-9));
        if (s.record.role === 'eater' || s.record.role === 'hunter') expect(s.growsGM2Yr).toBeLessThanOrEqual(0.25 * s.eatsGM2Yr);
      }
    }
    expect(webs.some(w => w.energyWm2.hunter > 0 && w.place.dry)).toBe(true);
    expect(webs.some(w => w.energyWm2.hunter > 0 && w.place.wet && !w.place.dry)).toBe(true);
  });

  it('has no kind where it cannot live, and none that lives on nothing', () => {
    for (const web of webs) for (const s of web.species) {
      const under = s.record.role === 'producer' && s.record.body.heightM.value < 3 || s.record.role === 'decomposer' ? web.cover.understoryLight : undefined;
      expect(evaluateNeeds(s.record, web.place, under).outside).toEqual([]);
      if (s.record.role === 'eater' || s.record.role === 'hunter') expect(s.eatsGM2Yr).toBeGreaterThan(0);
    }
    const dead = worldLife(EARTH, doorOf(EARTH, () => 500, () => ({ meanWarmthC: -65, coldestMonthC: -80, warmestMonthC: -50, rainMmYr: 0 })));
    expect(value(dead.webAt([1, 0, 0], 0n)).species.filter(s => s.record.origin === 'earth')).toEqual([]);
  });

  it('feeds hunters by size and pace, never by a list: many foods, larger hunters on larger prey', () => {
    const kg = (web: PlaceWeb, id: string) => web.species.find(s => s.record.id === id)!.record.body.massKg.value;
    const hunts = webs.flatMap(web => web.meals.filter(m => web.species.find(s => s.record.id === m.eaterId)!.record.role === 'hunter' && web.species.find(s => s.record.id === m.foodId)!.record.role === 'eater').map(m => ({ hunter: kg(web, m.eaterId), prey: kg(web, m.foodId), share: m.shareOfDiet })));
    const meanPrey = (least: number, most: number) => { const l = hunts.filter(h => h.hunter >= least && h.hunter < most); return l.reduce((a, h) => a + h.share * Math.log10(h.prey), 0) / l.reduce((a, h) => a + h.share, 0); };
    expect(hunts.length).toBeGreaterThan(40);
    expect(meanPrey(10, 1e5)).toBeGreaterThan(meanPrey(0, 1) + 0.5);
    const foods = webs.flatMap(web => web.species.filter(s => s.record.role === 'hunter').map(s => web.meals.filter(m => m.eaterId === s.record.id).length));
    expect(Math.max(...foods)).toBeGreaterThan(2);
  });
});

describe('land and water', () => {
  const place = coastPlace(), sea = (d: Dir3) => d[1] > 0 ? 20 : -60, barriers = buildBarrierGraph(sea, R), land = barriers.landRegions[0]!, ocean = barriers.seaRegions[0]!;
  const grown = (key: string, seed: number, role: SpeciesRecord['role'], media: MediaUse, sizeClass: number): SpeciesRecord =>
    branchGrown(EARTH, seed, { id: key, name: key, cladeId: 'c', parentId: 'p', role, media, origin: 'ordinary', minEra: 'forest', divergedGyr: 3, regionHome: media.feeds.water > 0.95 ? ocean.id : land.id, home: media.feeds.water > 0.95 ? place.wet! : place.dry!, warmerC: 0, sizeClass });
  const LAND = alike({ land: 1 }), WATER = alike({ water: 1 }), rest = { rests: shares({ land: 1 }), breeds: shares({ land: 1 }), young: shares({ land: 1 }) };
  const base = [grown('grass', 1, 'producer', LAND, 0.1), grown('weed', 2, 'producer', WATER, 0.1), grown('hopper', 3, 'eater', LAND, 0.02), grown('small fish', 4, 'eater', WATER, 0.05), grown('rot', 5, 'decomposer', LAND, 0.3), grown('mud', 6, 'decomposer', WATER, 0.3)];
  const solve = (kinds: readonly SpeciesRecord[], without?: ReadonlySet<string>) => {
    const list: EraList = { ageGyr: 4.5, stage: 'complex', stageWhy: '', timeline: { genesisGyr: 0, reefGyr: 1, forestGyr: 2, complexGyr: 3 }, earthSimilarity: 1, clades: [], listed: kinds, find: id => kinds.find(k => k.id === id), ofRegion: r => kinds.filter(k => (k.media.feeds.water > 0.95) === r.isSea).map(species => ({ species, reachScore: 1, reason: '' })) };
    return solvePlaceWeb({ world: EARTH, list, barriers, place, without });
  };
  const mixtures: Record<string, MediaUse> = {
    'land alone': LAND, 'water alone': WATER, 'air, resting on land': { feeds: shares({ air: 1 }), ...rest }, 'land and water': { feeds: shares({ land: 0.4, water: 0.6 }), ...rest },
    'land and air': { feeds: shares({ land: 0.5, air: 0.5 }), ...rest }, 'water and air': { feeds: shares({ water: 0.7, air: 0.3 }), rests: shares({ water: 1 }), breeds: shares({ water: 1 }), young: shares({ water: 1 }) }, 'all three': { feeds: shares({ land: 0.34, water: 0.33, air: 0.33 }), ...rest },
  };
  const followed = Object.entries(mixtures).map(([key, media], i) => ({ key, media, record: grown(key, 100 + i, 'hunter', media, 0.4), web: solve([...base, grown(key, 100 + i, 'hunter', media, 0.4)]) }));

  it('bear creatures of one medium, of two and of all three, each with limbs for its own, each worse than a specialist', () => {
    for (const { key, media, record, web } of followed) {
      expect(web.species.some(s => s.record.id === key), key).toBe(true);
      expect(record.parts.filter(p => p.kind === 'locomotion').length, key).toBe(usedMedia(media).length);
      expect(skillOf(media) === 1, key).toBe(usedMedia(media).length === 1);
      for (const m of MEDIA) if (livesIn(media, m) > 0 && usedMedia(media).length > 1) expect(record.parts.find(p => p.kind === 'locomotion' && p.quantities.share!.value === livesIn(media, m))).toBeDefined();
    }
  });

  it('are eaten from by those that feed there and by no other', () => {
    const eats = (key: string) => followed.find(f => f.key === key)!.web.meals.filter(m => m.eaterId === key).map(m => m.foodId).sort();
    expect(eats('land alone')).toEqual(['hopper']);
    expect(eats('water alone')).toEqual(['small fish']);
    for (const key of ['land and water', 'all three', 'air, resting on land', 'land and air']) expect(eats(key), key).toContain('hopper');
    for (const key of ['land and water', 'all three', 'water and air']) expect(eats(key), key).toContain('small fish');
    expect(eats('land and air')).toContain('small fish');
    const pond = grown('newt', 50, 'hunter', mixtures['land and water']!, 0.3), newt = { ...pond, needs: { ...pond.needs, saltPpt: { min: 0, optLo: 0, optHi: 3, max: 8, unit: 'g/kg' } } };
    expect(solve([...base, newt]).meals.filter(m => m.eaterId === 'newt').map(m => m.foodId)).toEqual(['hopper']);
  });

  it('give to one another: who eats in the sea and rests on land feeds the soil', () => {
    const carried = (key: string) => followed.find(f => f.key === key)!.web.matter;
    expect(carried('land and water').carriedToLand.N).toBeGreaterThan(0);
    expect(carried('land alone').carriedToLand.N).toBe(0);
    expect(carried('water alone').carriedToLand.N).toBe(0);
    for (const { key, web: { matter: m } } of followed) for (const e of ['C', 'N', 'P'] as const) expect(Math.abs(m.given[e] + m.buried[e] + m.left[e] - m.fixed[e]) / m.fixed[e], key).toBeLessThan(1e-6);
  });

  it('feel the loss of a kind where they hang on it, and nowhere else', () => {
    const all = [...base, grown('wolf', 21, 'hunter', LAND, 0.35), grown('pike', 22, 'hunter', WATER, 0.5)], before = solve(all), after = solve(all, new Set(['wolf']));
    const of = (web: PlaceWeb, id: string) => web.species.find(s => s.record.id === id);
    expect(of(after, 'wolf')).toBeUndefined();
    expect(of(after, 'hopper')!.eatenGM2Yr).toBeLessThan(of(before, 'hopper')!.eatenGM2Yr);
    for (const id of ['weed', 'small fish', 'pike', 'mud']) expect(of(after, id), id).toEqual(of(before, id));
    const bridged = [...all, grown('otter', 23, 'hunter', mixtures['land and water']!, 0.35)];
    expect(of(solve(bridged, new Set(['wolf'])), 'small fish')).not.toEqual(of(solve(bridged), 'small fish'));
  });
});

describe('the life of a world', () => {
  it('differs on two islands, and is shared by two sides of a hill, each side in its own way', () => {
    const life = twoIslands(), at = (dir: Dir3) => value(life.webAt(dir, 0n)), a = at([1, 0, 0]), b = at([-1, 0, 0]), south = at(unit(1, 0, 0.05)), north = at(unit(1, 0, 0.13));
    const shared = (x: PlaceWeb, y: PlaceWeb) => { const l = new Set(ids(y)), both = ids(x).filter(id => l.has(id)).length; return both / (ids(x).length + ids(y).length - both); };
    expect(a.region!.address).not.toBe(b.region!.address);
    expect(south.region!.address).toBe(north.region!.address);
    expect(shared(a, b)).toBeLessThan(0.7);
    expect(shared(south, north)).toBeGreaterThan(0.9);
    const id = ids(south).find(x => ids(north).includes(x))!, of = (w: PlaceWeb) => w.species.find(s => s.record.id === id)!.variant;
    expect(of(north).pigmentShift).toBeGreaterThan(of(south).pigmentShift);
  });

  it('hangs on the address of a branch: land raised in one sea changes nobody elsewhere', () => {
    const before = twoIslands(), third = (d: Dir3) => angle(d, THIRD) < 0.15 ? 90 : islands(d), after = worldLife(EARTH, doorOf(EARTH, third, dir => islands(dir) < 0 ? {} : { aspectSun: 0.7 * Math.tanh(30 * (HILL[2] - dir[2])), windMS: 6 }));
    const natives = (life: WorldLife, dir: Dir3) => life.regionLife(dir, 0n, false)!.kinds.filter(k => k.reason === 'Native to this region' && k.species.origin === 'ordinary').map(({ species: { regionHome: _, ...rest } }) => rest);
    expect(natives(before, [1, 0, 0]).length).toBeGreaterThan(8);
    expect(natives(after, [1, 0, 0])).toEqual(natives(before, [1, 0, 0]));
    expect(natives(after, [-1, 0, 0])).toEqual(natives(before, [-1, 0, 0]));
    expect(natives(after, THIRD).length).toBeGreaterThan(8);
  });

  it('is the same at a date however it is reached, in any order', () => {
    const t = filmMoment(0n, 300, 1 / 30), other = lifeOnGlobe(planet, map, wetWorld.world);
    expect(filmMoment(0n, 2400, 1 / 240)).toBe(t);
    const there = spots.slice(0, 6), forth = there.map(d => value(wetWorld.webAt(d, t))), back = [...there].reverse().map(d => value(other.webAt(d, t))).reverse();
    expect(back.map(w => w.species)).toEqual(forth.map(w => w.species));
    expect(other.webAt(there[0]!, -steps(YEAR_S) * 3_000_000_000n).ok).toBe(true);
    expect(value(other.webAt(there[0]!, t))).toEqual(forth[0]);
  });

  it('has its ages by date, and no answer before the world', () => {
    const back = (gyr: number) => -steps(YEAR_S) * BigInt(Math.round(gyr * 1e9)), stage = (gyr: number) => wetWorld.regionLife(spots[0]!, back(gyr))!.stage;
    expect(stage(4.4)).toBe('lifeless');
    expect(wetWorld.regionLife(spots[0]!, back(4.4))!.kinds).toEqual([]);
    expect(stage(3.2)).toBe('slime');
    expect(wetWorld.regionLife(spots[0]!, back(3.2))!.kinds.every(k => k.species.minEra === 'slime')).toBe(true);
    expect(wetWorld.webAt(spots[0]!, back(5))).toEqual({ ok: false, error: { kind: 'before-the-world', ageGyr: 0 } });
  });

  it('has the sea that the waters tell: their depth, salt and light', () => {
    const waters = openWaters(watersWorldOf({ planet, globe: map, radiusM: R })), told = value(waters);
    let seas = 0;
    for (const [i, dir] of spots.entries()) {
      const { wet, dry } = webs[i]!.place;
      if (!wet || dry) continue;
      const own = value(told.at({ dir: [...dir], footprintM: PATCH_M, subSurfaceDepthM: UPPER_M }, 0n));
      seas++;
      expect(Math.abs(wet.depthM - own.depthM)).toBeLessThan(0.02 * own.depthM + 5);
      expect(wet.saltPpt).toBeCloseTo(own.saltGKg, 0);
      expect(lightUnder(wet, UPPER_M) / wet.lightShare).toBeCloseTo(own.column.optics.surfaceShare, 0);
      expect(lightUnder(wet, 100)).toBeLessThan(0.1 * lightUnder(wet, UPPER_M));
    }
    expect(seas).toBeGreaterThan(10);
  });

  it('adds up: a cell holds what its four quarters hold', () => {
    const whole = value(wetWorld.sums({ face: 0, level: 2, i: 1, j: 1 }, 4, 0n)), parts = [[2, 2], [3, 2], [2, 3], [3, 3]].map(([i, j]) => value(wetWorld.sums({ face: 0, level: 3, i: i!, j: j! }, 4, 0n)));
    for (const of of [(s: typeof whole) => s.areaM2, (s: typeof whole) => s.animals, (s: typeof whole) => s.biomassKg, (s: typeof whole) => s.energyW.hunter]) expect(Math.abs(parts.reduce((a, p) => a + of(p), 0) / of(whole) - 1)).toBeLessThan(1e-12);
  });
});

describe('through the years', () => {
  it('hunter and prey swing about one mean and never run away, the hunter behind its prey', () => {
    const dir = spots.find((_, i) => webs[i]!.place.dry && swingsOf(webs[i]!, wetWorld.world.worldSeed).length)!, web = value(wetWorld.webAt(dir, 0n)), swing = swingsOf(web, wetWorld.world.worldSeed)[0]!, n = 48;
    const at = (years: number) => { const l = value(wetWorld.numbersAt(dir, steps(years * YEAR_S))); return [swing.preyId, swing.hunterId].map(id => l.find(x => x.speciesId === id)!.byYears); };
    const turn = (start: number) => Array.from({ length: n }, (_, k) => at(start + k / n * swing.periodYr)), first = turn(0), late = turn(1e6);
    for (const round of [first, late]) for (const k of [0, 1]) {
      expect(Math.abs(round.reduce((a, x) => a + x[k]!, 0) / n - 1)).toBeLessThan(0.02);
      expect(Math.max(...round.map(x => x[k]!))).toBeLessThan(4);
      expect(Math.min(...round.map(x => x[k]!))).toBeGreaterThan(0.1);
    }
    const peak = (k: number) => first.reduce((best, x, i) => x[k]! > first[best]![k]! ? i : best, 0);
    expect((peak(1) - peak(0) + n) % n).toBe(n / 4);
  });

  it('lays down what is buried by date: nothing before life, peat younger than coal, less left of the old', () => {
    const wettest = spots.filter((_, i) => webs[i]!.matter.buried.C > 0), shore = value(wetWorld.fuelsAt(wettest[0]!, 0n)), long = -steps(YEAR_S) * 4_300_000_000n;
    expect(wettest.length).toBeGreaterThan(5);
    expect(shore.beds.length).toBeGreaterThan(5);
    expect(shore.beds.reduce((a, b) => a + b.kgCM2, 0)).toBeCloseTo(shore.buriedKgCM2, 9);
    expect(shore.beds[0]!.now).toMatch(/peat|mud/);
    expect(shore.beds.at(-1)!.now).toMatch(/coal|oil/);
    expect(value(wetWorld.fuelsAt(wettest[0]!, long)).buriedKgCM2).toBe(0);
    const rate = value(wetWorld.webAt(wettest[0]!, 0n)).matter.buried.C / 1000, young = shore.beds[0]!;
    expect(young.kgCM2 / (young.fromYr - young.toYr) / rate).toBeCloseTo(1, 3);
  });

  it('a loss at a date changes nothing before it, then more and more', () => {
    const at = spots.findIndex((_, i) => webs[i]!.species.some(s => s.record.role === 'hunter' && webs[i]!.meals.some(m => m.eaterId === s.record.id && m.shareOfFood > 0.02))), dir = spots[at]!, web = webs[at]!;
    const meal = [...web.meals].filter(m => web.species.find(s => s.record.id === m.eaterId)!.record.role === 'hunter').sort((a, b) => b.shareOfFood - a.shareOfFood)[0]!, since = steps(100 * YEAR_S);
    const changed = lifeOnGlobe(planet, map, { ...wetWorld.world, changes: [{ kind: 'extinct', speciesId: meal.eaterId, sinceMoment: since }] }), on = (life: WorldLife, years: number) => value(life.webAt(dir, steps(years * YEAR_S)));
    expect(on(changed, 99).species).toEqual(on(wetWorld, 99).species);
    const prey = (web: PlaceWeb) => web.species.find(s => s.record.id === meal.foodId)!.densityPerKm2, told = value(wetWorld.whatIfGone(dir, 0n, [meal.eaterId])), lag = told.find(d => d.speciesId === meal.foodId)!;
    expect(told[0]!.speciesId).toBe(meal.eaterId);
    const early = Math.abs(prey(on(changed, 100 + lag.afterYr / 10)) - lag.before), later = Math.abs(prey(on(changed, 100 + 20 * lag.afterYr)) - lag.before);
    expect(early).toBeGreaterThan(0);
    expect(later).toBeGreaterThan(3 * early);
    expect(prey(on(changed, 100 + 40 * lag.afterYr))).toBeCloseTo(lag.after, 3);
  });
});

describe('ordinary and imagined life', () => {
  it('shows nothing imagined unless it is asked for, and no parked birds or deer', () => {
    const all = (life: WorldLife) => spots.flatMap(d => [true, false].flatMap(sea => life.regionLife(d, 0n, sea)?.kinds ?? [])).map(k => k.species);
    expect(all(wetWorld).some(s => s.origin === 'imagined' || /\b(bird|deer)\b/i.test(s.name))).toBe(false);
    expect(all(wetWorld).some(s => s.name === 'oak')).toBe(true);
    expect(all(lifeOnGlobe(planet, map, { ...wetWorld.world, imagined: 1 })).some(s => s.origin === 'imagined')).toBe(true);
  });

  it('stands in cells of the ground, the same each time, on land or in water as its kind asks', () => {
    let stood = 0;
    for (const [i, dir] of spots.entries()) {
      if (webs[i]!.species.length < 4) continue;
      const level = 14, n = 2 ** level, f = i % 6, u = 0.9 * Math.sin(i * 2.4), v = 0.9 * Math.cos(i * 1.7), cell = { frame: 'wet', level, at: [f, Math.floor((u + 1) / 2 * n), Math.floor((v + 1) / 2 * n)] as const, layer: 2 };
      void dir;
      const ask = { cell, date: 0n, lapseKM: 0.0065 }, one = value(standsInCell(wetWorld, ask)), two = value(standsInCell(wetWorld, ask));
      expect(two.items).toEqual(one.items);
      for (const item of one.items) {
        const [x, y, z] = item.place.offset, r = Math.hypot(x, y, z), high = broadGroundM(planet, map, [x / r, y / r, z / r]);
        expect(item.data.species.media.feeds.water > 0.95).toBe(high < 0);
        stood++;
      }
    }
    expect(stood).toBeGreaterThan(20);
  });
});

it('reads saved removals in a generated wood and reef and follows the other species over years', async () => {
  const shore = Array.from({ length: 960 }, (_, index): Dir3 => {
    const longitude = 2 * Math.PI * index / 160, latitude = (Math.floor(index / 160) - 2.5) * Math.PI / 30;
    return [Math.cos(latitude) * Math.cos(longitude), Math.cos(latitude) * Math.sin(longitude), Math.sin(latitude)];
  }).filter(dir => {
    const highM = broadGroundM(planet, map, [...dir]);
    return highM < 0 && highM > -60;
  });
  const stamp = steps(100 * YEAR_S);
  const where: ChangeAddress = { galaxy: { level: 10, cell: [273, 448, 247], path: [0] }, star: { seed: 11, at: [0, 0, 0], age: 4.5, metals: 0, light: 1, in: [8, 12, 3, 0, 17] }, body: 'A1' };
  const address = addressKey(where);
  for (const [label, dirs, matches] of [
    ['wood', spots, (web: PlaceWeb) => web.species.some(species => isTall(species.record))],
    ['reef', shore, (web: PlaceWeb) => web.species.some(species => species.record.coat.tags.includes('reef-builder'))],
  ] as const) {
    const dir = dirs.find(direction => matches(value(wetWorld.webAt(direction, stamp))));
    expect(dir, label).toBeDefined();
    if (!dir) continue;
    const before = value(wetWorld.webAt(dir, stamp));
    const removed = before.species.find(species => label === 'wood' ? isTall(species.record) : species.record.coat.tags.includes('reef-builder'))!;
    const id = removed.record.id, store = new UniverseChanges({ seed: 11 });
    store.clock = () => stamp;
    const missing = () => failed({ kind: 'part-not-in-yet', what: 'sample' });
    const given: Plug = { ...lifePlug, gives: { life: { open: async () => ({
      of: async () => succeeded({ web: () => succeeded(before), numbers: missing, fuels: missing }),
    }) } } };
    const saving = savingFor(store, [given, { id: 'saving', name: 'Saving', ticket: 'saving' }]);
    const take = facesFor([given, saving.plug], { seed: 11, how: NONE })(given);
    const change: Visit['change'] = async (target, key, value) => {
      expect(target).toBe(address);
      expect(key).toBe(EXTINCTION);
      return saving.change(where, key, value);
    };
    const [x, y, z] = dir;
    const latitude = String(Math.asin(z) * 180 / Math.PI), longitude = String(Math.atan2(y, x) * 180 / Math.PI);
    const remove = await lifeAtAddress({
      args: ['remove', id, latitude, longitude], address, flags: {}, seed: 11, how: NONE, moment: stamp, take,
      visit: { change, camera: () => { throw Error('unused'); }, look: () => {}, setMoment: () => {}, go: async () => succeeded(undefined) },
    });
    expect(remove.ok).toBe(true);
    const edits = value(lifeEdits(value(await changesFace(store).of({ address, moment: stamp }))));
    expect(edits).toEqual([{ kind: 'extinct', speciesId: id, sinceMoment: stamp }]);
    const after = lifeOnGlobe(planet, map, { ...wetWorld.world, changes: edits });
    expect(value(after.webAt(dir, stamp - 1n))).toEqual(value(wetWorld.webAt(dir, stamp - 1n)));
    expect(value(after.webAt(dir, stamp)).species.some(species => species.record.id === id)).toBe(false);
    const later = stamp + steps(50 * YEAR_S);
    const early = value(after.webAt(dir, stamp)), late = value(after.webAt(dir, later));
    expect(late.species.some(species => {
      const start = early.species.find(one => one.record.id === species.record.id);
      return !!start && Math.abs(start.densityPerKm2 - species.densityPerKm2) > 1e-6;
    }), label).toBe(true);
    expect(store.undo()).toBe(true);
    expect(value(lifeEdits(value(await changesFace(store).of({ address, moment: later }))))).toEqual([]);
  }
});

it('lists a lineage only once it has diverged, regardless of which date was asked first', () => {
  const dates = Array.from({ length: 24 }, (_, index) => -steps(YEAR_S) * BigInt(index * 150_000_000));
  const when = (dir: Dir3, date: bigint, sea: boolean) => wetWorld.regionLife(dir, date, sea);
  const describe = (date: bigint) => spots.slice(0, 8).flatMap(dir => [false, true].flatMap(sea => {
    const region = when(dir, date, sea);
    return region ? region.kinds.map(({ species }) => ({ id: species.id, bornGyr: species.divergedGyr, ageGyr: region.ageGyr })) : [];
  }));
  const before = dates.map(describe);
  expect(before.flat().length).toBeGreaterThan(30);
  expect(before.flat().find(read => read.bornGyr > read.ageGyr)).toBeUndefined();
  expect([...dates].reverse().map(describe).reverse()).toEqual(before);
});

it('admits only the imagined designs selected for a suitable planetary habitat', () => {
  const methaneWorld = {
    ...planet, warmth: 90, pressure: 150000, gravity: 1.35, gases: { ch4: 0.05 },
    past: { world: 12, star: 5772, light: 0.01 }, imagined: 7,
  };
  const over = (p: typeof methaneWorld, imagined: number) => {
    const world = lifeWorldOf(p, R, 'methane globe', imagined);
    const life = worldLife(world, doorOf(world, () => 80));
    return life.regionLife([1, 0, 0], 0n)!.kinds.filter(({ species }) => species.baseDesign.source === 'alien-wild')
      .map(({ species }) => species.baseDesign.originalName);
  };
  expect(over(methaneWorld, 1)).toEqual(['mere']);
  expect(over(methaneWorld, 0)).toEqual([]);
  expect(over({ ...methaneWorld, gases: { ch4: 0 } }, 1)).toEqual([]);
});

it('keeps dated atmospheric measurements at the ages they describe', () => {
  const measured = { ...EARTH, oxygenShare: 0.013, oxygenAgeGyr: 2.4 };
  expect(oxygenAtAge(measured, 2.4)).toBe(0.013);
  expect(oxygenAtAge(measured, 4.5)).not.toBe(0.013);
});

it('keeps a low basin on a dry world in the land regions', () => {
  const world = { ...EARTH, liquidSea: false };
  const life = worldLife(world, doorOf(world, () => -500), 4);
  expect(life.barriers.seaRegions).toHaveLength(0);
  expect(life.barriers.regionAt([1, 0, 0], false)?.meanElevationM).toBe(-500);
});
