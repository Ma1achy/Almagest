import { expect, it } from 'vitest';
import { terraceHeightM } from '../../../../../../src/makers/built/towns/settlements/terrace';

it('raises the outer lip of each bed before it meets the next step', () => {
  expect(terraceHeightM(2.5, 1)).toBeCloseTo(2.5);
  expect(terraceHeightM(2.76, 1)).toBeCloseTo(2.72);
  expect(terraceHeightM(2.99, 1)).toBeCloseTo(3.5);
});
