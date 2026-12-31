import { expect, it } from 'vitest';
import { MAX_LOD_LEVELS } from '../../../../src/engine/render/crowds/types';
import { madeThing } from '../../../../src/kinds/built/models/world';

it('has no more levels than the crowds can hold', () => {
  expect(madeThing.levels.length).toBeLessThanOrEqual(MAX_LOD_LEVELS);
});
