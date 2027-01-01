import { afterEach, expect, it, vi } from 'vitest';
import galaxy from '../../../../../../../src/makers/cosmos/galaxy/laws/plug';
import * as procedural from '../../../../../../../src/makers/cosmos/galaxy/presets/procedural/index';
import stars from '../../../../../../../src/makers/cosmos/galaxy/subsystems/stars/plug';
import { FarStars } from '../../../../../../../src/search/distance/far';
import { facesFor } from '../../../../../../../src/session/plug/faces';
import { openCatalogue } from '../../../../../../../src/universe/catalogue';
import { searchCatalogueHere } from '../../../../../../../src/universe/catalogue/here';
import { supplyCatalogue } from '../../../../../../../src/universe/catalogue/read';
import { NONE } from '../../../../../../../src/universe/common';
import { valueOf } from '../../../../../names/value';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  supplyCatalogue(undefined);
});

it('prepares the tree off the page and reads the bright row and a refined cell from the worker reply', async () => {
  const seed = 11, how = NONE, moment = 0n;
  const address = '10/263/248/270/0>0/0/0/0/24222';
  const scope = { onmessage: undefined as ((event: { data: unknown }) => void) | undefined,
    postMessage(data: unknown) { replies.push(structuredClone(data)); } };
  const replies: unknown[] = [];
  vi.stubGlobal('self', scope);
  await import('../../../../../../../src/session/workers/star.worker');
  vi.resetModules();
  const page = await import('../../../../../../../src/makers/cosmos/galaxy/presets/procedural/index');
  const pageBuild = vi.spyOn(page, 'makeGalaxyPopulation');
  const sent: unknown[] = [];
  const before: number[] = [];
  class Hand {
    onmessage!: (event: { data: unknown }) => void;
    postMessage(data: unknown) {
      before.push(build.mock.calls.length);
      sent.push(structuredClone(data));
      scope.onmessage!({ data: sent.at(-1) });
      this.onmessage({ data: replies.at(-1) });
    }
  }
  vi.stubGlobal('Worker', Hand);
  const build = vi.spyOn(procedural, 'makeGalaxyPopulation');
  searchCatalogueHere();
  // source: star-tree's plug opens its face by a late import, which after resetModules brings a catalogue of its own
  (await import('../../../../../../../src/universe/catalogue/here')).searchCatalogueHere();
  const face = valueOf(await facesFor([galaxy, stars], { seed, how })(stars)('star-tree'));
  const tree = valueOf(await face.of({ address, moment })).branches!;
  expect(before).toEqual([0]);
  expect(replies).toHaveLength(1);
  const row = valueOf(tree.star(address));
  const block = valueOf(tree.block(10, 0, 0, 0));
  expect(block.count).toBeGreaterThan(0);
  const field = valueOf(new FarStars(openCatalogue({ seed }), seed).open({ level: 10, cell: [263, 248, 270], path: [0] }));
  expect(valueOf(field.read(row.place))).toEqual(row);
  for (const member of block.stars) expect(valueOf(field.read(member.place))).toEqual(member);
  expect(build.mock.calls.length).toBe(1);
  expect(valueOf(await face.of({ address, moment })).branches).toBe(tree);
  expect(sent).toHaveLength(1);
  expect(pageBuild.mock.calls.length).toBe(0);
});
