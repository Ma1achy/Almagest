import { expect, it } from 'vitest';
import { Passing } from '../../../../../../src/engine/run/level/passing';
import type { VolumeBoundRecord } from '../../../../../../src/engine/render/volume/march/layout';
import { skyTurns } from '../../../../../../src/kinds/land/weather/sky/turns';

const sky = (words: number) => ({ extras: [124, words, 64, 0, 0].map(length => new Float32Array(length)) }) as unknown as VolumeBoundRecord;
const frames = (turns: ReturnType<typeof skyTurns>, record: VolumeBoundRecord, passing: Passing, count: number) =>
  Array.from({ length: count }, () => turns.of('a', record, passing.frame(passing.nowS + 1 / 60), false));

it('lets one sky pass into the next in small steps, with both in the picture and one block of noise', () => {
  const turns = skyTurns(), passing = new Passing(1), sketch = sky(1000), first = sky(9000);
  expect(frames(turns, sketch, passing, 2).map(({ share }) => share)).toEqual([1, 1]);
  const passed = frames(turns, first, passing, 40), shares = passed.map(({ share }) => share);
  expect(shares[0]).toBe(0);
  for (let i = 1; i < shares.length; i++) expect(shares[i]! - shares[i - 1]!).toBeLessThan(1 / 20);
  expect(shares.at(-1)).toBe(1);
  const { volumes } = passed[0]!;
  expect(volumes.map(({ turn }) => turn)).toEqual(['comes', 'goes']);
  expect(volumes[0]!.extras![2]).toBe(volumes[1]!.extras![2]);
  expect(passed.every(one => one.volumes === volumes)).toBe(true);
});

it('ends one passing before it begins the next, and takes a large sky out once it has gone', () => {
  const turns = skyTurns(), passing = new Passing(1), [sketch, first, next] = [sky(1000), sky(2e6), sky(3e6)] as const;
  frames(turns, sketch, passing, 1);
  const half = frames(turns, first, passing, 5).at(-1)!, still = frames(turns, next, passing, 1)[0]!;
  expect(still.volumes).toBe(half.volumes);
  const all = frames(turns, next, passing, 80), kinds = all.map(({ volumes }) => volumes.map(({ extras }) => extras![1]!.length).join(' '));
  expect([...new Set(kinds)]).toEqual(['2000000 1000', '3000000 2000000', '3000000']);
});

it('puts a sky in the place of another at once where both have no room', () => {
  const turns = skyTurns(), passing = new Passing(1);
  frames(turns, sky(9e6), passing, 1);
  const { share, volumes } = frames(turns, sky(12e6), passing, 1)[0]!;
  expect(share).toBe(1);
  expect(volumes).toHaveLength(1);
});

it('counts resident page words before letting two skies share the largest picture buffer', () => {
  const turns = skyTurns(), passing = new Passing(1);
  const held = (id: number, mib: number) => ({ ...sky(0), resident: [{ id, firstWord: 0, words: mib << 18 }] });
  turns.of('a', held(1, 20), passing, true);
  const next = held(2, 110);
  expect(turns.of('a', next, passing, true).volumes).toEqual([next]);
});

it('lets go of a resident sketch after the turn and waits to start a third sky', () => {
  const turns = skyTurns(), passing = new Passing(1);
  const held = (id: number) => ({ ...sky(0), extras: [new Float32Array(124)], resident: [{ id, firstWord: 0, words: 1000 }] });
  const sketch = held(1), fine = held(2);
  frames(turns, sketch, passing, 1);
  expect(turns.waiting('a', fine)).toBe(true);
  frames(turns, fine, passing, 1);
  expect(turns.waiting('a', fine)).toBe(true);
  expect(turns.begin()).toHaveLength(2);
  frames(turns, fine, passing, 40);
  expect(turns.waiting('a', fine)).toBe(false);
  expect(turns.begin()).toEqual([fine]);
  expect(turns.begin()).toEqual([]);
});
