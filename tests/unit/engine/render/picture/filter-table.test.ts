import { expect, it } from 'vitest';
import { EYE_BANDS, EYE_WAVELENGTHS_UM } from '../../../../../src/core/physics/light/filters/cones';
import { filterWindows } from '../../../../../src/core/physics/light/filters/windows';
import { makeDefaultObs } from '../../../../../src/engine/render/camera/defaults';
import { BAND_LUT_HEADER_VEC4S, BAND_LUT_N_DUST, BAND_LUT_N_STAR } from '../../../../../src/makers/cosmos/galaxy/spectrum/band-table';
import { bandTable } from '../../../../../src/engine/render/picture/band-table';

// source: the table made for the cones of the eye from their own curves on the same wavelengths
it('gives a galaxy through any filters the light that it has through the same curves as named bands', () => {
  const plain = { ...makeDefaultObs(), look: undefined, showAtRest: undefined, presentMode: 2 as const, filmDevice: undefined, bandPalette: undefined, halphaNarrowbandWeight: 0, redshiftZ: 0 };
  const named = bandTable({ ...plain, surveyPreset: 'custom_bands', bandIds: [...EYE_BANDS] }), through = bandTable({ ...plain, surveyPreset: 'custom_lambda', bandWavelengthsUm: [...EYE_WAVELENGTHS_UM], filters: EYE_BANDS.map(id => ({ id: 'filter ' + id, windows: filterWindows(id) })) });
  const worst = (from: number, count: number) => { const part = (lut: Float32Array) => lut.subarray(4 * from, 4 * (from + count)), right = part(named.lut), most = Math.max(...right); return Math.max(...[...part(through.lut)].map((x, i) => right[i]! > 1e-3 * most ? Math.abs(x / right[i]! - 1) : 0)); };
  const stars = worst(BAND_LUT_HEADER_VEC4S, BAND_LUT_N_STAR), gas = worst(BAND_LUT_HEADER_VEC4S + BAND_LUT_N_STAR, BAND_LUT_N_STAR), dust = worst(BAND_LUT_HEADER_VEC4S + 2 * BAND_LUT_N_STAR, 2 * BAND_LUT_N_DUST);
  console.log('worst of stars, gas, dust', stars, gas, dust);
  expect(stars).toBeLessThan(.02);
  expect(dust).toBeLessThan(.05);
  // source: filters/windows.ts, thirteen bright lines have the curve's own value and the faint ones that of their window
  expect(gas).toBeLessThan(.06);
});
