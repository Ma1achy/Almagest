import { expect, it } from 'vitest';
import { cosmologyPlaces } from './cosmology.mjs';

const faults = (file, source) => cosmologyPlaces(new Map([[file, source]]));
for (const [file, root] of [
  ['src/universe/clock.ts', 'Math.sqrt(om * a3 + or * a3 * a + ol)'],
  ['src/kinds/web/draw.wgsl', 'sqrt(omega_m * pow(zp1, 3.0) + omega_l)'],
  ['src/kinds/web/rust/src/lib.rs', '(om * (1.0 + z).powi(3) + ol).sqrt()'],
  ['tools/studies/check.py', 'quad(lambda a: (matter / a**3 + vacuum)**(-.5), 0, 1)'],
]) {
  it('rejects a second expansion or fit in ' + file, () => {
    for (const law of [root, 'sqrt(0.3 * a * a * a + 0.7)', '0.3 / 0.7', 'const OM = .3, OL = .7', 'sqrt(0.7 + 0.3 * (1+z)**3)',
      '(c[1]/a + c[2]/(a*a) + c[3]*a*a).sqrt()', 'pow(om, 4.0 / 7.0) - ol + (1 + om / 2) * (1 + ol / 70)',
      'growth = pow(omegaM, .55)', 'pow(om, .55)', 'const om: f32 = 0.3f', 'const ol = .7', '0.3111', '67.4', '67.66', '2997.92458', '9.77792', '2.775e11', '277.5', '2.775_366_27e11_f64']) {
      expect(faults(file, 'let value =\n' + law + ';'), law).toEqual([expect.objectContaining({ rule: 'cosmology', line: 2 })]);
    }
  });
}
it('leaves the home, comments, unrelated numbers and use of a handed-over value alone', () => {
  expect(faults('src/water.ts', 'Math.pow(input.matter.chlorophyll, 0.55)')).toEqual([]);
  expect(faults('src/core/physics/cosmology/expansion.ts', 'Math.sqrt(om * a3 + ol)')).toEqual([]);
  expect(faults('src/things.ts', '// 67.66\nconst c = mix(0.3, 0.7, t); const a = 167.4; const h = cosmos.expansion(z);')).toEqual([]);
});

it('sees both halves of split expansion and growth expressions', () => {
  for (const [file, source] of [
    ['src/time.ts', 'const e2 = omegaM * u ** 3\n  + omegaL;\nreturn Math.sqrt(e2);'],
    ['src/web.wgsl', 'let e = sqrt(\n  om * pow(u, 3.0) +\n  ol);'],
    ['src/web.rs', 'let f = om.powf(\n  4.0 / 7.0) - ol;'],
  ]) expect(faults(file, source)).toHaveLength(1);
});
