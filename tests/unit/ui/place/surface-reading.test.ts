import { expect, it } from 'vitest';
import { materialOf, surfaceNormal } from '../../../../src/ui/place/surface-reading';

it('reads the normal of a surface and its largest substance', () => {
  expect(surfaceNormal(i=>[i%2,i>>1,-2],0,2)).toEqual([0,0,1]);
  expect(materialOf({water:0,of:[['dust',.1],['sandstone',.9]]})).toBe('sandstone');
  expect(materialOf({water:1})).toBe('water');
});
