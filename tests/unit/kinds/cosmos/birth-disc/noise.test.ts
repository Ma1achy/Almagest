import { expect, it } from 'vitest';
import { translate } from '../../../../../tools/build/twin.mjs';
import { resolveWgslModule } from '../../../../../src/engine/render/gpu/wgsl-modules';
import gradient from '../../../../../src/core/random/gradient.wgsl?raw';
import disc from '../../../../../src/kinds/cosmos/birth-disc/noise.wgsl?raw';

// source: a27c3b26c planet-discs-2 volume.py shader at an angular seam.
it('wraps the lattice before hashing and keeps the octave sum', () => {
  const path = 'kinds/cosmos/birth-disc/noise.wgsl';
  const source = resolveWgslModule(path, { [path]: disc, 'core/random/gradient.wgsl': gradient });
  const code = translate(source, ['hsh', 'disc_sample', 'disc_layers']).replaceAll('export ', '').replaceAll(': number', '');
  const { hsh, discSample, discLayers } = new Function(code + '\nreturn { hsh, discSample, discLayers };')();
  expect(hsh(-13, -4, 12, 7)).toBe(3185924093);
  expect(discSample(.25, -3.75, 8.5, 0, 7)).toBe(-0.5331630706787109);
  for (const y of [-15.75, -3.75, 8.25]) expect(discSample(.25, y, 8.5, 12, 7)).toBe(-0.10179996490478516);
  expect(discLayers(.25, -3.75, 8.5, 0, 6, 7)).toBe(-0.4741438031196594);
});
