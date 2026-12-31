import { expect, it } from 'vitest';
import { HEAT_K, RELIEF_WORDS, coverOf, fieldsOf, heatCode, heatKelvin, heatOf, soilsPresent, HEAT_PRESENT } from '../../../../../src/engine/render/ground/relief';

it('keeps the heat of a melt to a tenth of its light, and leaves cold ground cold', () => {
  expect(heatCode(0)).toBe(0);
  expect(heatCode(HEAT_K[0])).toBe(0);
  // source: hc / k over 0.6 um, K
  const lightLog = (kelvin: number) => -23980 / kelvin;
  for (let kelvin = 700; kelvin <= 3200; kelvin += 7) {
    expect(Math.abs(lightLog(heatKelvin(heatCode(kelvin))) - lightLog(kelvin))).toBeLessThan(0.06);
  }
});

it('stores the heat apart from the soils and fields of a page', () => {
  const relief = new Float32Array(RELIEF_WORDS);
  expect(soilsPresent(relief)).toBe(0);
  heatOf(relief).fill(200);
  expect(coverOf(relief).every(word => word === 0)).toBe(true);
  expect(fieldsOf(relief).every(word => word === 0)).toBe(true);
  expect(relief[RELIEF_WORDS - 1]).toBe(0);
  expect(soilsPresent(relief)).toBe(HEAT_PRESENT);
});
