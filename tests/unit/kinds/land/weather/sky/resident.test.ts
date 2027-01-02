import { expect, it } from 'vitest';
import { FlatView } from '../../../../../../src/engine/render/debug-picture/view';
import { volumeTiles } from '../../../../../../src/engine/render/volume/march/tiles';
import { VolumeStore } from '../../../../../../src/engine/render/picture/volume-store';
import { cloudBlock } from '../../../../../../src/engine/render/volume/clouds/block';
import { finerPage, residentSky } from '../../../../../../src/engine/render/volume/clouds/resident';
import type { VolumeSpace } from '../../../../../../src/engine/render/volume/march/layout';
import { valueOf } from '../../../../names/value';
import { raw } from './raw';

it('replaces only the finer footprint and places the words of both skies at absolute offsets', () => {
  const coarse = residentSky(raw(64), 1), next = residentSky(raw(96), 2);
  expect(finerPage(next, coarse, 0)).toBeUndefined();
  expect(finerPage(coarse, residentSky(raw(96, 49), 2), 0)).toBeUndefined();
  const preview = finerPage(coarse, next, 0)!;
  expect(preview.resident!.map(range => range.id)).toEqual([2, 1, 1]);
  const space = { volumes: [preview, next] } as unknown as VolumeSpace;
  const { block } = valueOf(cloudBlock(space, 'sky', 1))!;
  const store = new VolumeStore();
  store.staged = true;
  store.place({ key: 'other skies', sky: true, revision: 1, data: new Float32Array(40) });
  store.place(block);
  const copies = [...store.sky.copies()];
  expect(copies).toHaveLength(5);
  const head = new Uint32Array(block.data.buffer);
  for (const [i, record] of space.volumes.entries()) {
    const at = head[i * 12 + 3]! * 4;
    expect(head[at + 6]).toBe(i);
    for (const { word, buffer, wordsPerUnit } of record.offsets!) {
      const range = record.resident![buffer]!;
      const { first } = copies.find(({ source }) => source.id === range.id && source.firstWord === range.firstWord)!;
      const offset = head[at + word]! * wordsPerUnit;
      expect(offset >= first * 4 && offset < first * 4 + range.words).toBe(true);
    }
  }
  store.sky.stage(Infinity);
  store.settle();
  store.place(block);
  expect([...store.sky.copies()]).toEqual([]);
});

it('reports that a processor-only volume view cannot read a resident page', () => {
  const space = { volumes: [residentSky(raw(64), 1)] } as unknown as VolumeSpace;
  const result = volumeTiles([space], new FlatView(), 32, 32, 1, 32, 32e6);
  expect(!result.ok && result.error.says.includes('on the chip')).toBe(true);
});
