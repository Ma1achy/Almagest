import { afterEach, expect, it, vi } from 'vitest';
import galaxy from '../../../../../../../src/makers/cosmos/galaxy/laws/plug';
import stars from '../../../../../../../src/makers/cosmos/galaxy/subsystems/stars/plug';
import { FarStars } from '../../../../../../../src/search/distance/far';
import { facesFor } from '../../../../../../../src/session/plug/faces';
import { placeKey } from '../../../../../../../src/universe/address/place-key';
import { openCatalogue, keyOf } from '../../../../../../../src/universe/catalogue';
import { HOME } from '../../../../../../../src/universe/address/home';
import { USUAL_UNIVERSE } from '../../../../../../../src/core/random/universe';
import { NONE } from '../../../../../../../src/universe/common';
import type { Address } from '../../../../../../../src/universe/interface';
import { SINGLE_STAR_LEVEL } from '../../../../../../../src/session/galaxy/star';
import { binaryLevel, companionRank, vtCellIndex, vtCellSize, VT_LEVEL_MAX } from '../../../../../../../src/universe/web/lattice';
import { valueOf } from '../../../../../names/value';

afterEach(() => { vi.unstubAllGlobals(); });

const seed = 11, moment = 0n;
const home: Address = { level: 10, cell: [263, 248, 270], path: [0] };
const far = new FarStars(openCatalogue({ seed }), seed);

it('reads the visited bright star through the tree', async () => {
  const place = [0, 0, 0, 0, 24222] as const;
  const address = placeKey({ galaxy: keyOf(home), star: place });
  const field = far.field(home)!;
  expect(field.bright).toBe(field.stellarDraw().bright);
  const found = field.star(place)!;
  const take = facesFor([galaxy, stars], { seed, how: NONE })(stars);
  const face = valueOf(await take('star-tree'));
  const tree = valueOf(await face.of({ address, moment }));
  const star = valueOf(tree.branches!.star(address));
  expect(star).toMatchObject({ address, place, lightLsunR: found.light, ageGyr: found.age });
  expect(tree.near(star.atPc, 0, 1)).toEqual([star]);
  let layer = tree.branches!.cells;
  while (layer.length) {
    const owners = layer.filter(node => node.cell.every((n, i) => n === Math.floor(star.atPc[i]! / node.edgePc)));
    expect(owners).toHaveLength(1);
    const node = owners[0]!;
    const children = node.children();
    const parts = children.length ? children : node.stars();
    expect(parts.reduce((n, child) => n + ('count' in child ? child.count : 1), 0)).toBe(node.count);
    for (const key of ['massSun', 'lightLsunR'] as const) {
      expect(parts.reduce((n, child) => n + child[key], 0) / node[key]).toBeCloseTo(1, 10);
    }
    if (!children.length) expect(node.stars()).toContainEqual(star);
    layer = children;
  }
  const ask = { address, seed, moment, how: NONE };
  expect(await stars.verbs[0]!.answer({ ...ask, take, args: ['why', address], flags: {} })).toEqual({ ok: true, value: star });
  expect(await stars.doctor(ask, take)).toMatchObject({ state: 'healthy' });
  const fieldCard = (await stars.fields.open())[0]!;
  const light = valueOf(await fieldCard.from!(ask, take));
  expect(light()).toBe(star.lightLsunR);
  const { agreement } = await import('../../../../../../../src/makers/cosmos/galaxy/subsystems/stars/starfield/tree/agreement');
  const recounted = { ...star, place: [0, 0, 0, 0, place[4] + 1] as const };
  for (const rows of [[recounted], [star, star], [{ ...star, massSun: star.massSun + 1 }]]) {
    expect(agreement({ ...tree, near: () => rows }, address)).toMatchObject({
      ok: false, error: { kind: 'outside-law', says: expect.stringContaining('Read the same catalogue rank') },
    });
  }
});

it('returns the same nearest worker ring on repeated frames', () => {
  const field = far.field(home)!;
  const ring = () => field.ring([.5, 0, 0], 0);
  const first = ring();
  expect(first.length).toBeGreaterThan(0);
  expect(field.block(6, 20, 0, 0)).toBe(field.block(6, 20, 0, 0));
  for (const star of first) expect(field.star(star.in)).toEqual(star);
  const times = Array.from({ length: 21 }, () => {
    const start = performance.now();
    const rows = ring();
    const ms = performance.now() - start;
    expect(rows).toEqual(first);
    return ms;
  });
  console.log('Worker ring', first.length, 'stars, median ms', times.sort((a, b) => a - b)[10]);
});

it('reads packed stellar ages and composition with the galaxy half decoder', async () => {
  const { held } = await import('../../../../../../../src/session/galaxy/star');
  const { Word, STELLAR_POINT_FLOATS } = await import('../../../../../../../src/makers/cosmos/galaxy/types');
  const block = new Float32Array(STELLAR_POINT_FLOATS);
  const words = new Uint32Array(block.buffer);
  words[Word.spec01] = 0x7e004880;
  expect(held(block, words, 0)).toMatchObject({ age: 1, metals: NaN });
});

it('keeps the extra bright ranks of the highest draw tier at the same date in ages, the tree and search', async () => {
  const { elapsedGyr, momentFromDeltaGyr, nowIn } = await import('../../../../../../../src/universe/time/now');
  const { default: ages } = await import('../../../../../../../src/session/ages/plug');
  const { catalogueStar } = await import('../../../../../../../src/search/distance/reading');
  const { tierBudgets } = await import('../../../../../../../src/makers/cosmos/galaxy/subsystems/galaxy-field');
  const moment = momentFromDeltaGyr(.01);
  const where = keyOf(home);
  const place = [0, 0, 0, 0, tierBudgets('desktop_96k').baseResolvedStars] as const;
  const address = placeKey({ galaxy: where, star: place });
  const field = valueOf(new FarStars(openCatalogue({ seed }), seed, NONE, nowIn(NONE, moment), moment).open(home));
  const star = field.star(place);
  expect(star).toBeTruthy();
  const row = catalogueStar(where, field.unitPc, star!);
  const take = facesFor([galaxy, stars, ages], { seed, how: NONE });
  const face = valueOf(await take(stars)('star-tree'));
  const tree = valueOf(await face.of({ address, moment }));
  expect(valueOf(tree.branches!.star(address))).toEqual(row);
  const dated = valueOf(await valueOf(await take(ages)('ages')).of({ address, moment }));
  expect(dated.catalogue).toEqual(row);
  expect(dated.ageGyr).toBe(row.ageGyr);
  expect(dated.star?.ageGyr).toBe(row.ageGyr);
  expect(dated.system?.moment).toBe(moment);
  expect(elapsedGyr(moment - dated.born!)).toBeCloseTo(row.ageGyr, 10);
});

it('sums the actual camera block with companions and remnants, including the gaps in trial ranks', async () => {
  const { catalogueStar } = await import('../../../../../../../src/search/distance/reading');
  const address = keyOf(home), field = far.field(home)!;
  const take = facesFor([galaxy, stars], { seed, how: NONE })(stars);
  const tree = valueOf(await valueOf(await take('star-tree')).of({ address, moment }));
  const branches = tree.branches!;
  let dead = 0, companions = 0;
  for (let level = SINGLE_STAR_LEVEL; level <= VT_LEVEL_MAX; level++) {
    const block = valueOf(branches.block(level, 0, 0, 0));
    const rows = field.block(level, 0, 0, 0).map(star => catalogueStar(address, field.unitPc, star));
    const sum = { count: rows.length, massSun: rows.reduce((sum, row) => sum + row.massSun, 0),
      lightLsunR: rows.reduce((sum, row) => sum + row.lightLsunR, 0) };
    expect(block).toEqual({ ...sum, stars: rows });
    const args = ['block', address, String(level), '0', '0', '0'];
    expect(valueOf(await stars.verbs[0]!.answer({ args, flags: {}, address, seed, how: NONE, moment, take }))).toEqual(sum);
    for (const row of rows) {
      if (row.progenitorMassSun) dead++;
      else if (row.place[4] >= companionRank) companions++;
      expect(valueOf(branches.star(row.address))).toEqual(row);
    }
  }
  expect(dead).toBeGreaterThan(0);
  expect(companions).toBeGreaterThan(0);
  expect(branches.block(-1, 0, 0, 0)).toMatchObject({ ok: false, error: { kind: 'outside-law' } });
});

it('finds a companion by position outside the cell that owns its birth address', async () => {
  const seed = USUAL_UNIVERSE, address = keyOf(HOME);
  const field = valueOf(new FarStars(openCatalogue({ seed }), seed).open(HOME));
  const take = facesFor([galaxy, stars], { seed, how: NONE })(stars);
  const tree = valueOf(await valueOf(await take('star-tree')).of({ address, moment }));
  const branches = tree.branches!;
  const level = binaryLevel, edgePc = vtCellSize(level) * field.unitPc;
  const x = vtCellIndex(.45, level), y = vtCellIndex(.12, level);
  const crossing = [];
  for (let i = x - 1; i <= x + 1; i++) for (let j = y - 1; j <= y + 1; j++) {
    const rows = valueOf(branches.block(level, i, j, 0)).stars;
    crossing.push(...rows.filter(row => row.atPc.some((pointPc, axis) => Math.floor(pointPc / edgePc) !== row.place[axis + 1])));
  }
  expect(crossing.length).toBeGreaterThan(0);
  for (const row of crossing) {
    expect(valueOf(branches.star(row.address))).toEqual(row);
    expect(tree.near(row.atPc, 0, Infinity)).toEqual([row]);
  }
});

it('resolves a seeded cluster and a bright star through the numbered worker and Find', async () => {
  const { numberOf } = await import('../../../../../../../src/names/number');
  const { Finder } = await import('../../../../../../../src/search/find/match');
  const { catalogueStar } = await import('../../../../../../../src/search/distance/reading');
  const field = valueOf(far.open(home));
  const branches = valueOf(field.branches());
  const group = branches.clusters[0]!;
  const cluster = valueOf(group.member(0));
  const bright = valueOf(field.read([0, 0, 0, 0, 24222]));
  const scope = { onmessage: undefined as ((event: { data: unknown }) => void) | undefined, postMessage: vi.fn() };
  vi.stubGlobal('self', scope);
  await import('../../../../../../../src/session/workers/star.worker');
  const finder = new Finder(openCatalogue({ seed }), seed, async (g, p) => far.star(g, p));
  for (const [id, row] of [cluster, bright].entries()) {
    scope.onmessage!({ data: { id, seed, how: NONE, moment, address: row.address } });
    const reply = structuredClone(scope.postMessage.mock.calls.at(-1)![0]);
    expect(reply).toMatchObject({ id, answer: { ok: true, value: { star: { massSun: row.massSun, in: row.place } } } });
    expect(catalogueStar(keyOf(home), reply.answer.value.unitPc, reply.answer.value.star)).toEqual(row);
    const number = numberOf({ galaxy: home, star: { in: row.place } })!;
    const hits = [];
    for await (const hit of finder.ask(number)) if ('where' in hit) hits.push(hit);
    expect(hits[0]?.number).toBe(number);
    expect(catalogueStar(keyOf(home), field.unitPc, hits[0]!.where.star!)).toEqual(row);
  }
});

it('uses the same point decoder for a held star and cluster spectra', async () => {
  const points = await import('../../../../../../../src/makers/cosmos/galaxy/subsystems/stars/starfield/points');
  const { held, lightOf } = await import('../../../../../../../src/session/galaxy/star');
  const half = await import('../../../../../../../src/makers/cosmos/galaxy/presets/procedural/half');
  const { withArchetype } = await import('../../../../../../../src/generated/abi.gen');
  const { clusterUnresolvedSources } = await import('../../../../../../../src/makers/cosmos/galaxy/subsystems/stars/cluster-king');
  const { Word, VolumeKind, STELLAR_POINT_FLOATS } = await import('../../../../../../../src/makers/cosmos/galaxy/types');
  const block = new Float32Array(STELLAR_POINT_FLOATS);
  const words = new Uint32Array(block.buffer);
  words[Word.spec01] = 0xb8004880;
  words[Word.spec23] = 0x3c000000;
  words[Word.meta] = withArchetype(0, VolumeKind.CLUSTER);
  expect(lightOf).toBe(points.lightOf);
  expect(lightOf(-22)).toBe(0);
  expect(lightOf(1000)).toBe(1000);
  const decode = vi.spyOn(half, 'f16BitsToF32');
  const source = clusterUnresolvedSources(block)[0]!;
  expect(decode).toHaveBeenCalledTimes(3);
  decode.mockRestore();
  const star = held(block, words, 0);
  expect(source.lum1e6LsunR * 1e6).toBe(star.light);
  expect(source.logZSolar).toBe(star.metals);
  expect(source.logAgeYr).toBe(9);
});
