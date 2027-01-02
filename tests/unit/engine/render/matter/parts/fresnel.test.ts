import { expect, it } from 'vitest';
import { absorbingShare } from '../../../../../../src/core/physics/light/front.twin';
import { mirrored } from '../../../../../../src/engine/render/matter/table';

it('uses the shared Fresnel law for absorbing materials', () => {
  expect(mirrored).toBe(absorbingShare);
});
