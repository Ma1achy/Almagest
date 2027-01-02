import { expect, it } from 'vitest';
import { materialFrame } from '../../../../../../src/kinds/land/planet/land/page/material';
import { LIGHT_PARTS, type LightPart } from '../../../../../../src/engine/render/matter/surface/light-parts';
import { groundSkyCode, surfaceHitCode } from '../../../../../../src/engine/render/matter/surface/shader';
import { groundReadingsCode } from '../../../../../../src/engine/render/views/ground/readings.gpu';
import { shadedByCode, shadeTold } from '../../../../../../src/engine/render/views/ground/shade-told';
import { able } from '../../../../helpers/native';
import { validateWgsl } from '../../../../helpers/native/validate';

const parts = Object.keys(LIGHT_PARTS) as LightPart[];
it.runIf(able)('writes shaders that a chip takes, for the readings and for each part of the light', () => {
  validateWgsl('ground-readings', groundReadingsCode);
  validateWgsl('ground-shaded-by', shadedByCode());
  for (const part of parts) for (const target of ['soil', 'triangles'] as const) validateWgsl('part-' + part.replace(' ', '-') + '-' + target, surfaceHitCode(materialFrame(), undefined, target, undefined, part));
});

it('parts the light by one number in the text that draws the whole', () => {
  const whole = surfaceHitCode(materialFrame(), undefined, 'soil');
  for (const part of ['sun', 'sky', 'ground'] as const) {
    const code = surfaceHitCode(materialFrame(), undefined, 'soil', undefined, part);
    expect(code).not.toBe(whole);
    expect(code.replace(`const LIGHT_PART = ${LIGHT_PARTS[part].code}u;`, 'const LIGHT_PART = 0u;')).toBe(whole);
  }
});

it('asks the shadow itself which page stopped the ray, and leaves a shadow that says so alone', () => {
  const told = shadeTold(groundSkyCode());
  expect(told.split('shadedBy = page;').length).toBe(3);
  expect(shadeTold(told)).toBe(told);
});
