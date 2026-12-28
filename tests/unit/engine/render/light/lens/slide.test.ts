import { expect, it } from 'vitest';
import { compute } from '../../shaders/compute';
import project from '../../../../../../src/engine/render/light/lens/view/project.wgsl?raw';
import { slideAt, slideOf, SLIDE_STEPS } from '../../../../../../src/engine/render/light/lens/view/slide';
import { compileBandLut, resolveBandWavelengthsUm } from '../../../../../../src/makers/cosmos/galaxy/spectrum/spectra';
import { BAND_LUT_HEADER_VEC4S, BAND_LUT_N_AGE } from '../../../../../../src/makers/cosmos/galaxy/spectrum/band-table';
import { makeDefaultObs } from '../../../../../../src/engine/render/camera/defaults';
import sed from '../../../../../../src/generated/default_sed_v2.json';

const obs = { ...makeDefaultObs(), presentMode: 2 as const, surveyPreset: 'custom_lambda' as const, bandWavelengthsUm: [.65, .55, .45] as [number, number, number] }, s = slideOf(obs), { lut } = compileBandLut(obs);
const star = (age: number) => [0, 1, 2].map(c => lut[4 * (BAND_LUT_HEADER_VEC4S + 3 * BAND_LUT_N_AGE + age) + c]!);
const shift = compute(`
  @group(0) @binding(2) var<storage, read> bent_slide: array<vec4f>;
  ${project.slice(project.indexOf('fn slid('), project.indexOf('\n}', project.indexOf('fn slid(')) + 2)}`, `
  let light = slid(vec3f(given[0], given[1], given[2]), given[3]);
  result[0] = light.x;
  result[1] = light.y;
  result[2] = light.z;`, 3);
const shifted = (light: number[], g: number) => shift(Float32Array.from([...light, g]), 1, s.rows);

it('changes nothing for light that is not shifted', () => { expect(slideAt((SLIDE_STEPS - 1) / 2)).toBe(1); for (const age of [2, 10, 20]) shifted(star(age), 1).forEach((v, c) => expect(v / star(age)[c]!).toBeCloseTo(1, 5)); });
it('gives stars of any age their own spectrum at the shifted wavelength', () => {
  const um = sed.scrubber.wavelength_um, at = (age: number, l: number) => { const f = sed.scrubber.star_cont[3]![age]!; let a = 0, w = 0; um.forEach((x, i) => { const q = Math.exp(-.5 * ((x - l) / Math.max(.14 * l, .008)) ** 2) / x; a += q * f[i]!; w += q; }); return a / w; };
  const seen = resolveBandWavelengthsUm(obs); let worst = 0;
  for (const age of [4, 12, 18, 21]) for (const g of [.5, .7, 1.4, 2]) shifted(star(age), g).forEach((v, c) => { worst = Math.max(worst, Math.abs(Math.log(v / star(age)[c]! / (at(age, seen[c]! * g) / at(age, seen[c]!))))); });
  expect(worst).toBeLessThan(.2);
});

it('reads the colour count and shift range of the supplied table', () => {
  const rows = Float32Array.of(0, 1, 2, 1,
    0, 0, 0, 0, 0, 0, 0, 0,
    0, 0, 0, 0, Math.log(2), Math.log(3), Math.log(4), 0);
  const light = shift(Float32Array.of(3, 1, 1, 2), 1, rows);
  [6, 3, 4].forEach((v, i) => expect(light[i]).toBeCloseTo(v, 6));
});
