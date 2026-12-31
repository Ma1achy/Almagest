import { expect, it } from 'vitest';
import { PAINTED, lawCode, lawFor, lawText } from '../../../../../src/engine/render/ground/law';
import { shaderStats, surfaceHitCode } from '../../../../../src/engine/render/matter/surface/shader';
import { materialFrame } from '../../../../../src/kinds/land/planet/land/page/material';
import { validateWgsl } from '../../../helpers/native/validate';

const radiusM = 6371e3;
it('draws a painted place by its texels, in a program without the grain of any soil', () => {
  const law = lawFor({ id: 'star-dunes', radiusM, painted: true })!;
  expect(law.id).toBe(PAINTED);
  const code = surfaceHitCode(materialFrame(), undefined, 'soil', lawCode(lawText(law.id, () => {})!, law));
  validateWgsl('ground painted', code);
  expect(code).not.toContain('groundSkin(cover');
  const own = shaderStats(code), soils = shaderStats(surfaceHitCode(materialFrame(), 'grains', 'soil'));
  console.log(own.lines, 'lines beside', soils.lines, 'for soils');
  expect(own.lines).toBeLessThan(soils.lines / 2);
});

it('asks the own law of a place first, and none where neither is there', () => {
  expect(lawFor({ id: 'spring-pool', radiusM, painted: true })!.id).toBe('spring-pool');
  expect(lawFor({ id: 'nowhere', radiusM })).toBeUndefined();
});
