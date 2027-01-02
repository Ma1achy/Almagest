import { expect, test } from 'vitest';
import type { VolumeShaderPart } from '../../../../../src/engine/render/picture/contract';
import { partsHeld, partsKey } from '../../../../../src/engine/render/picture/shader-code';

const part = (id: string, hookId: number): VolumeShaderPart => ({ id, space: 'body', hookId, modules: [], spanFn: '', goFn: '', beginFn: '', readingFn: '' });
const air = part('air', 2), sea = part('sea', 3);

test('A picture without air is not rebuilt for it', () => {
  expect(partsHeld([air, sea], [{ hookId: 1 }], '')).toEqual([]);
});

test('A part joins with its first volume and stays once built', () => {
  const near = partsHeld([air, sea], [{ hookId: 1 }, { hookId: 2 }], '');
  expect(near).toEqual([air]);
  expect(partsHeld([air, sea], [{ hookId: 1 }], partsKey(near))).toEqual([air]);
  expect(partsHeld([sea], [], partsKey(near))).toEqual([]);
});
