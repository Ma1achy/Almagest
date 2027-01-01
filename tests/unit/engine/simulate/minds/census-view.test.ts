import { expect, it, vi } from 'vitest';
import { childFrame, PC_PER_KM, positionAt, universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { succeeded } from '../../../../../src/core/result';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import type { WorldAsk } from '../../../../../src/engine/render/level/open-world';
import type { Eye } from '../../../../../src/engine/render/level/world';
import { censusMark } from '../../../../../src/engine/simulate/minds/census-mark';
import { censusTileAt } from '../../../../../src/engine/simulate/minds/inventory';
import type { AnimalGroup, AnimalInventory } from '../../../../../src/makers/life/minds/inventory';
import { censusWorld, CENSUS_VIEW } from '../../../../../src/session/things/census-world';
import type { Take } from '../../../../../src/universe/address/faces';
import { placeKey, placeParts } from '../../../../../src/universe/address/place-key';

const bodyAddress = '10/252/234/254/0>14/0/0/0/16>B3';
const radiusM = 6_400_000;
const spot = { direction: [1, 0, 0] as [number, number, number], cellM: 40 };
const tile = censusTileAt(spot.direction, radiusM);
const body = placeParts(bodyAddress);
if (!body.ok) expect.fail('Expected the generated world address.');
const address = placeKey({ ...body.value, ground: tile });
const group = { count: 7 } as AnimalGroup;
const inventory: AnimalInventory = { address, tile, spot, count: 7, groups: [group], moment: 0n, areaM2: 1e6 };

it('draws one counted mark when multiple visible ground pages share its census tile, and updates after an edit', async () => {
  const frame = childFrame(universeFrame(), { id: 'ground', kind: 'body', unitPc: PC_PER_KM / 1000 });
  const eye = { at: positionAt(frame, [radiusM + 1000, 0, 0]), time: 0n } as Eye;
  const heightM = 12;
  let moved: ((places: readonly string[]) => void) | undefined;
  const open = vi.fn(async () => succeeded(inventory));
  const take = (async name => name === 'minds' ? succeeded({
    of: async () => succeeded({ inventory: open }),
    moved: (hear: typeof moved) => { moved = hear; return () => { moved = undefined; }; },
  }) : succeeded({ of: async () => succeeded({ at: () => succeeded({ reliefM: heightM, figureRiseM: 0 }) }) })) as Take;
  const wake = vi.fn(), world = censusWorld({ take, wake });
  const ask = { request: { time: 0n, debug: { system: CENSUS_VIEW } } } as WorldAsk;
  const pages = [0, 1].map(offset => ({
    address: String(offset), frame, ground: { radiusM },
    pictureKey: placeKey({ ...body.value, ground: { ...tile, level: tile.level + 1, i: 2 * tile.i + offset, j: 2 * tile.j } }),
  }));
  const cells = () => {
    world.begin?.(ask.request);
    const level = world.levels(ask)[CENSUS_VIEW]!;
    return { level, items: pages.flatMap(page => [...level.here(page, eye)]) };
  };
  const pending = cells();
  expect(pending.items).toHaveLength(1);
  expect(pending.level.flat(pending.items[0]!, eye, new FlatScene(), 10, 0)).toEqual([address]);
  await vi.waitFor(() => expect(wake).toHaveBeenCalledTimes(1));
  expect(open).toHaveBeenCalledTimes(1);
  const { level, items } = cells();
  expect(items).toHaveLength(1);
  const scene = new FlatScene({ '?': '#' });
  scene.owners = new Map();
  expect(level.flat(items[0]!, eye, scene, 10, 0)).toBeUndefined();
  expect(scene.marks.count).toBe(1);
  expect(scene.owners.get(scene.marks)).toEqual([address]);
  expect(scene.letters.count).toBe(1);
  expect(structuredClone(world.about?.(address))).toMatchObject({ address, count: 7, represented: 7 });
  expect(moved).toBeTypeOf('function');
  const change = placeKey({ ...body.value, ground: { ...tile, level: tile.level + 1 }, thing: 'tree-5' });
  moved?.([change]);
  const edited = cells();
  expect(edited.level.flat(edited.items[0]!, eye, new FlatScene({ '?': '#' }), 10, 0)).toBeUndefined();
  expect(world.late).toEqual([address]);
  await vi.waitFor(() => expect(open).toHaveBeenCalledTimes(2));
});

it('rejects a counted mark if a group went missing before drawing', () => {
  expect(censusMark({ ...inventory, groups: [] })).toMatchObject({ ok: false, error: {
    kind: 'outside-law', says: expect.stringContaining('the groups represent 0'),
  } });
});
