import { expect, it } from 'vitest';
import march from '../../src/shaders/photometric/dust-volume-march.wgsl?raw';
import { VT_LIGHT_LEVEL } from '../../src/photometric/volume/host';

it('the light froxel walks no deeper than the light bricks', () => {
  expect(Number(march.match(/const DV_LIGHT_LEVEL: i32 = (\d+);/)![1])).toBe(VT_LIGHT_LEVEL);
});
