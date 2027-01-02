import { afterEach, expect, it, vi } from 'vitest';
import type { PointCache } from '../../../../src/search/distance/members';
import { addressOf } from '../../../../src/session/galaxy/address';
import { NONE } from '../../../../src/universe/common';
import { TODAY } from '../../../../src/universe/time/now';
import { valueOf } from '../../names/value';

afterEach(() => { vi.restoreAllMocks(); });

// source: ranks.test.ts names these faint leaves and this cell of bright stars
it.each([
  [1, '10/273/448/247/0', '14/-7/-21/-7', [16384, 16385, 16386]],
  [1, '10/35/-9/-16/0', '12/-4/-6/-1', [16384, 16391, 16398]],
  [11, '10/263/248/270/0', '13/-2/-7/-6', [16384, 16393, 16403]],
])('reads a faint star of seed %i, %s, from the kept root without making the galaxy, the same to the last bit', { timeout: 240000 }, async (seed, galaxy, cell, ranks) => {
  const places = [...ranks.map(rank => `${cell}/${rank}`), ...[2, 3, 5, 15].map(rank => '9/0/1/1/' + rank)];
  const open = async () => {
    vi.resetModules();
    const made = vi.spyOn(await import('../../../../src/makers/cosmos/galaxy/presets/procedural/index'), 'makeGalaxyPopulation');
    const { starAtAddress, skyAt } = await import('../../../../src/search/distance/addressed');
    const record = valueOf(skyAt(seed, NONE).recordNow(addressOf(galaxy), TODAY.eta));
    return { made, record, read: (cache: PointCache) => places.map(place => starAtAddress({ seed, how: NONE, address: galaxy + '>' + place, moment: 0n }, undefined, cache)) };
  };
  const whole = await open(), cache: PointCache = {}, long = whole.read(cache);
  expect(whole.made).toHaveBeenCalledOnce();
  expect(long.every(({ ok }) => ok)).toBe(true);
  const fromRoot = await open(), root = structuredClone(cache.root!);
  expect(root.anchors.length).toBeGreaterThan(0);
  expect(fromRoot.read({ root, record: fromRoot.record })).toStrictEqual(long);
  expect(fromRoot.made).not.toHaveBeenCalled();
  const { positions, anchors } = root;
  console.log('ok root on disk, kB', galaxy, (positions.atPc.byteLength + anchors.byteLength) / 1000);
});
