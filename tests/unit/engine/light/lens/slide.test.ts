/** Light slid by the engine's own band tables: nothing at g = 1, the galaxy's own spectra at others, one law on the page and on the chip. */
import { expect, it } from 'vitest';
import { slid, slideAt, slideOf, SLIDE_STEPS } from '../../../../../src/engine/light/lens/view/slide';
import { compileBandLut, resolveBandWavelengthsUm } from '../../../../../src/makers/galaxy/spectrum/spectra';
import { BAND_LUT_HEADER_VEC4S, BAND_LUT_N_AGE } from '../../../../../src/makers/galaxy/spectrum/band-table';
import { makeDefaultObs } from '../../../../../src/session/defaults';
import sed from '../../../../../src/generated/default_sed_v2.json';

const obs = { ...makeDefaultObs(), presentMode: 2 as const, surveyPreset: 'custom_lambda' as const, bandWavelengthsUm: [.65, .55, .45] as [number, number, number] }, s = slideOf(obs), { lut } = compileBandLut(obs);
const star = (age: number) => [0, 1, 2].map(c => lut[4 * (BAND_LUT_HEADER_VEC4S + 3 * BAND_LUT_N_AGE + age) + c]!);
it('changes nothing for light that is not shifted', () => { expect(slideAt((SLIDE_STEPS - 1) / 2)).toBe(1); for (const age of [2, 10, 20]) slid(s, star(age), 1).forEach((v, c) => expect(v / star(age)[c]!).toBeCloseTo(1, 5)); });
// Two mixes can have one colour, an old star and a young one behind dust: there the light is up to a fifth off.
it('gives stars of any age their own spectrum at the shifted wavelength', () => {
  // The spectra themselves, through the engine's own round filter (a seventh of the wavelength wide), moved to the wavelength that slides into the band.
  const um = sed.scrubber.wavelength_um, at = (age: number, l: number) => { const f = sed.scrubber.star_cont[3]![age]!; let a = 0, w = 0; um.forEach((x, i) => { const q = Math.exp(-.5 * ((x - l) / Math.max(.14 * l, .008)) ** 2) / x; a += q * f[i]!; w += q; }); return a / w; };
  const seen = resolveBandWavelengthsUm(obs); let worst = 0;
  for (const age of [4, 12, 18, 21]) for (const g of [.5, .7, 1.4, 2]) slid(s, star(age), g).forEach((v, c) => { worst = Math.max(worst, Math.abs(Math.log(v / star(age)[c]! / (at(age, seen[c]! * g) / at(age, seen[c]!))))); });
  expect(worst).toBeLessThan(.2);
});
