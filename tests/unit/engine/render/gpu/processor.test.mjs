import { expect, it } from 'vitest';
import { drawsByProcessor, drawsNothing, makesOnChip } from '../../../../../src/engine/render/gpu/processor';
import { keepingDevice } from '../../../../../tools/cli/twin/device.mjs';

it('asks a chip for numbers, and neither a processor that draws nor the twin that draws nothing', () => {
  const twin = keepingDevice().device.adapterInfo;
  const told = [undefined, { vendor: 'apple', architecture: 'metal-3' }, { vendor: 'mesa', architecture: 'llvmpipe' }, twin].map(info => [drawsByProcessor(info), drawsNothing(info), makesOnChip(info)]);
  expect(told).toEqual([[false, false, false], [false, false, true], [true, false, false], [false, true, false]]);
});
