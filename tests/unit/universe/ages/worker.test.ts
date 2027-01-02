import { afterEach, expect, it, vi } from 'vitest';
import * as structure from '../../../../src/makers/cosmos/galaxy/subsystems/galaxy-field';
import * as procedural from '../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import * as population from '../../../../src/makers/cosmos/galaxy/subsystems/stars/starfield/tree/census';
import { starAtAddress, starHere } from '../../../../src/search/distance/addressed';
import * as catalogue from '../../../../src/universe/catalogue';
import { catalogueAges } from '../../../../src/session/ages/catalogue';
import { NONE } from '../../../../src/universe/common';
import { valueOf } from '../../names/value';

const universe = { seed: 11, how: NONE };
const asked = { address: '10/263/248/270/0>0/0/0/0/24222', moment: 0n };

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('sends concurrent stellar dates through one worker without generating the galaxy on the page', async () => {
  const build = vi.spyOn(procedural, 'makeGalaxyPopulation');
  const sent: { id: number; address: string }[] = [];
  const workers: Hand[] = [];
  class Hand {
    onmessage!: (event: { data: unknown }) => void;
    constructor() { workers.push(this); }
    postMessage(data: typeof sent[number]) { sent.push(structuredClone(data)); }
  }
  vi.stubGlobal('Worker', Hand);
  const ages = catalogueAges(universe);
  const reads = [asked, { ...asked, address: asked.address.slice(0, -1) + '3' }].map(query => ages.of(query));
  // source: session/ages/catalogue.ts, the code that asks the worker is loaded with the first star it does not know
  await vi.waitFor(() => expect(sent).toHaveLength(2), 20_000);
  expect(build).not.toHaveBeenCalled();
  expect(workers).toHaveLength(1);
  expect(sent).toHaveLength(2);
  for (const { id, address } of [...sent].reverse()) {
    const answer = { ok: false, error: { kind: 'nothing-there', address, what: 'star' } };
    workers[0]!.onmessage({ data: { id, answer } });
  }
  expect(await Promise.all(reads)).toEqual(sent.map(({ address }) => ({ ok: false, error: { kind: 'nothing-there', address, what: 'star' } })));
});

it('looks up the bright rank without counting the galaxy or opening other cells', async () => {
  const count = vi.spyOn(population, 'census');
  const build = vi.spyOn(procedural, 'makeGalaxyPopulation');
  const opened = vi.spyOn(catalogue, 'openCatalogue');
  const ages = catalogueAges(universe);
  const first = valueOf(await ages.of(asked));
  expect(first.catalogue?.address).toBe(asked.address);
  for (const moment of [1n, 2n, 3n, 4n, 5n]) expect(valueOf(await ages.of({ ...asked, moment })).catalogue).toEqual(first.catalogue);
  expect(count).not.toHaveBeenCalled();
  expect(build.mock.calls.length).toBeLessThanOrEqual(1);
  expect(opened.mock.calls.length).toBeLessThanOrEqual(1);
});

it('finds a star of a cell of its own at three clock ticks without a census, on one build of its galaxy', async () => {
  const { findPlace } = await import('../../../../src/app/measure/routes/places.dev');
  const { placeKey } = await import('../../../../src/universe/address/place-key');
  const { keyOf } = await import('../../../../src/universe/catalogue');
  const { seed, where } = valueOf(findPlace('planet'));
  const address = placeKey({ galaxy: keyOf(where.galaxy), star: where.star!.in });
  const ages = catalogueAges({ seed, how: NONE });
  const count = vi.spyOn(population, 'census');
  const build = vi.spyOn(procedural, 'makeGalaxyPopulation');
  const context = vi.spyOn(structure, 'buildGalaxyStructureContext');
  for (const moment of [0n, 1n, 2n]) {
    expect(valueOf(await ages.of({ address, moment })).catalogue?.address).toBe(address);
    expect(valueOf(starHere({ seed, how: NONE, address, moment })).star.in).toEqual(where.star!.in);
  }
  expect(count).not.toHaveBeenCalled();
  expect(build).not.toHaveBeenCalled();
  expect(context).toHaveBeenCalledTimes(1);
  for (const moment of [0n, 1n, 2n]) {
    expect(valueOf(starAtAddress({ seed, how: NONE, address, moment })).star.in).toEqual(where.star!.in);
  }
  expect(build).toHaveBeenCalledTimes(1);
});

it('reports unavailable workers on a page without doing the work on its thread', async () => {
  const build = vi.spyOn(procedural, 'makeGalaxyPopulation');
  vi.stubGlobal('document', {});
  vi.stubGlobal('Worker', undefined);
  expect(await catalogueAges({ ...universe, seed: universe.seed + 1 }).of(asked)).toMatchObject({
    ok: false, error: { kind: 'not-loaded', face: 'ages', why: expect.stringContaining('star worker') },
  });
  expect(build.mock.calls.length).toBe(0);
});

it('refuses an incomplete star address without drawing a galaxy', () => {
  const build = vi.spyOn(procedural, 'makeGalaxyPopulation');
  const address = '10/263/248/270/0';
  expect(starAtAddress({ ...universe, address, moment: 0n })).toEqual({
    ok: false, error: { kind: 'nothing-there', address, what: 'star' },
  });
  expect(build).not.toHaveBeenCalled();
});
