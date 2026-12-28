import { expect, it } from 'vitest';
import { HEADER_BYTES, headerTable, sharpReach } from '../../../../../../../src/universe/sky/index';

it('starts the catalogue immediately after the light header', () => {
  expect(headerTable()[15]).toBe(HEADER_BYTES / 16);
  expect(headerTable().byteLength).toBe(HEADER_BYTES);
});
it('bounds the sharp part of a galaxy: none where it is wide and smooth', () => {
  expect(sharpReach(1, 1, 1, false)).toBeGreaterThan(0); expect(sharpReach(100, 1, 1, false)).toBe(0); expect(sharpReach(20, 1, 1, true)).toBeGreaterThan(20);
});
