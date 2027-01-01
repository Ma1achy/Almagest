import { describe, expect, it } from 'vitest';
import { birthSites, groupsPlaced, isAccepted, showcaseRegions } from '../../../../../src/makers/cosmos/galaxy/generator';
import { namedClouds } from '../../../../../src/makers/cosmos/galaxy/generator/gas/named-clouds';
import { ALL_SCENARIOS, findScenario } from '../../../../../src/makers/cosmos/galaxy/presets/index';
import { MILKY_WAY_SCENARIO_ID } from '../../../../../src/makers/cosmos/galaxy/catalogue/milky-way';
import { BASE_GALAXY_RECORDS, proceduralParamsFromRecord } from '../../../../../src/makers/cosmos/galaxy/laws/records';
import { PRESETS } from '../../../../../src/makers/cosmos/galaxy/presets/galaxies';
import { makeGalaxyPopulation } from '../../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import { stellarPattern } from '../../../../../src/makers/cosmos/galaxy/subsystems/stars/stellar-pattern';
import { youngFace } from '../../../../../src/makers/cosmos/galaxy/scene/regions/young-map';
import { mergerProgenitorParams } from '../../../../../src/makers/cosmos/galaxy/scene/galaxy-spec';

describe('the groups of young stars of an accepted galaxy', () => {
  it('stand at their places in an ordinary galaxy, and reach the picture there', () => {
    const { structureCtx: ctx } = makeGalaxyPopulation(findScenario('barred')!.params), rows = ctx.young!;
    expect(isAccepted(ctx.params)).toBe(true);
    const n = 1024, half = 8, cell = 2 * half / n, map = youngFace(rows, n, half, ctx.youngStand).light, pattern = stellarPattern(ctx, half);
    const at = (i: number, j: number) => map[2 * (j * n + i)]! + map[2 * (j * n + i) + 1]!;
    let best = 0;
    for (let i = 0; i < rows.length / 5; i++) { const s = (k: number) => rows[5 * k + 3]! / Math.max(rows[5 * k + 2]!, cell) ** 2; if (s(i) > s(best)) best = i; }
    const u = (rows[5 * best]! + half) / cell - .5, v = (rows[5 * best + 1]! + half) / cell - .5, near: [number, number][] = [];
    for (let j = Math.round(v) - 2; j <= Math.round(v) + 2; j++) for (let i = Math.round(u) - 2; i <= Math.round(u) + 2; i++) near.push([i, j]);
    const seen = near.map(([i, j]) => at(i, j));
    const top = near[seen.indexOf(Math.max(...seen))]!;
    expect(pattern[9]).toBeGreaterThanOrEqual(8);
    expect(rows.length / 5).toBeGreaterThan(1000);
    expect(Math.max(...seen)).toBeGreaterThan(0);
    expect(Math.hypot(top[0] - u, top[1] - v)).toBeLessThanOrEqual(1.5);
  });

  it('stand in dust without the 64 round clouds of those pictures', () => {
    const clouds = (starGroups?: 'placed' | 'pattern') => namedClouds(makeGalaxyPopulation({ ...findScenario('barred')!.params, starGroups }).structureCtx.gas!).length;
    expect(clouds()).toBe(0); expect(clouds('pattern')).toBeGreaterThan(50);
  });

  it('and its regions come from the maker of every other galaxy: more of them, each fainter', () => {
    const made = (regionMaker?: 'today' | 'showcase') => {
      const { hii } = makeGalaxyPopulation({ ...findScenario('barred')!.params, regionMaker }).structureCtx;
      return { n: hii!.clusters.length, each: hii!.usedQ / hii!.clusters.length };
    };
    const now = made(), before = made('showcase');
    expect(now.n).toBeGreaterThan(1.8 * before.n); expect(now.each).toBeLessThan(.7 * before.each);
    const home = findScenario('milky_way')!.params;
    expect([home, { ...home, starGroups: 'placed' as const }, { ...home, starGroups: 'placed' as const, regionMaker: 'today' as const }].map(showcaseRegions)).toEqual([true, true, false]);
  });

  it('are the accepted noise in a merger and in the Milky Way, unless it asks for them, and placed in every other galaxy', () => {
    const home = findScenario('milky_way')!.params;
    expect([groupsPlaced(home), showcaseRegions(home)]).toEqual([true, true]); expect(groupsPlaced({ ...home, starGroups: 'pattern' })).toBe(false);
    for (const s of ALL_SCENARIOS) expect(groupsPlaced(s.params), s.id).toBe(!s.params.mergerActive);
    const merging = ALL_SCENARIOS.find(s => s.params.mergerActive)!.params, one = { mass: 1, type: 'spiral' } as never;
    expect(groupsPlaced(mergerProgenitorParams(merging, 0, [one, one]))).toBe(false);
    expect(stellarPattern(undefined)[9]).toBe(0);
  });
});

it('lets young clusters be born where the gas lies in every galaxy but the accepted Milky Way', () => {
  expect(ALL_SCENARIOS.filter(({ params }) => birthSites(params) === 'ridge').map(({ id }) => id)).toEqual([MILKY_WAY_SCENARIO_ID]);
  const others = [...Object.values(PRESETS), ...BASE_GALAXY_RECORDS.map(proceduralParamsFromRecord)];
  expect(others.length).toBeGreaterThan(20);
  for (const params of others) expect(birthSites(params)).toBe('column');
});
