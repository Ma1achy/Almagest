import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { resolveLightAddress } from '../../../../../src/makers/shared/light/resolve';

it('rejects a halo outside the catalogue cell range before lookup', () => {
  expect(resolveLightAddress('galaxy:8/4294967296/0/0/0', 0n)).toMatchObject({ ok: false, error: { kind: 'invalid-address' } });
});

it('uses the shared vector and complex Fresnel laws', () => {
  const duplicate = /function (?:subVec|dotVec)\(|\(nVal - 1\) \*\* 2/;
  expect(duplicate.test('function dotVec(')).toBe(true);
  for (const path of ['makers/shared/light/reading', 'makers/shared/light/sources/vector', 'engine/simulate/light/matter-spectrum']) {
    expect(readFileSync('src/' + path + '.ts', 'utf8'), 'Use core/math/vec and light/front.twin').not.toMatch(duplicate);
  }
});

it('shares band interpolation, shock emission, substance optics and giant cooling', () => {
  const source = (name: string) => readFileSync('src/' + name + '.ts', 'utf8');
  expect(source('engine/simulate/light/matter-spectrum'), 'Use emission/bands.interpolateAt').not.toContain('function interpLogTable');
  expect(source('engine/simulate/light/matter-spectrum'), 'Share substanceOpticsAtNu from adapters/emit/optics').toContain('substanceOpticsAtNu');
  expect(source('makers/shared/light/adapters/sky/shocks'), 'Use dynamics/remnant.shockHbeta').not.toContain('7.44e-6');
  expect(source('makers/shared/light/adapters/emit/world').match(/3\.35e17 \*/g), 'Use one giant cooling law').toHaveLength(1);
});

it('shares optical depth, flux, mass and Eddington conversion constants', () => {
  const paths = ['core/physics/light/emission/lines', 'makers/shared/light/adapters/feeds',
    'makers/shared/light/adapters/sky/dust', 'makers/shared/light/adapters/sky/web',
    'makers/shared/light/adapters/sky/holes-jets', 'makers/shared/light/samples/records'];
  const repeats = /4\.88e-22|3\.631e-32|1\.257e3[18]|1\.898e27|1\.054571817e-34/;
  expect('const flux = 3.631e-32;').toMatch(repeats);
  for (const path of paths) {
    const code = readFileSync('src/' + path + '.ts', 'utf8').replaceAll(/\/\/ source:.*$/gm, '');
    expect(code, 'Use the constants in planck, stellar, worlds and spectrum/domain for ' + path).not.toMatch(repeats);
  }
});
