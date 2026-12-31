import { expect, it, vi } from 'vitest';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { groundDraws, programName } from '../../../../../src/engine/render/ground/draws';
import { groundRows } from '../../../../../src/engine/render/matter/surface/ground-rows';
import { FACETS, FACET_WORDS, HEADER, RELIEF_AT, SHELL_AT, TILE_AT } from '../../../../../src/engine/render/matter/surface/soil';
import { PAINTED, lawCode, lawFor, lawText } from '../../../../../src/engine/render/ground/law';
import { shaderStats, surfaceHitCode } from '../../../../../src/engine/render/matter/surface/shader';
import { materialFrame } from '../../../../../src/kinds/land/planet/land/page/material';
import { validateWgsl } from '../../../helpers/native/validate';

const radiusM = 6371e3;
// source: programs.ts, the peaks of the eye's cones
const EYE = { channels: [[[.567, 1]], [[.5415, 1]], [[.449, 1]]] as [number, number][][], z: 0 };
it('draws a painted place by its texels, in a program without the grain of any soil', () => {
  const law = lawFor({ id: 'toadstools', radiusM, painted: true })!;
  expect(law.id).toBe(PAINTED);
  const code = surfaceHitCode(materialFrame(), undefined, 'soil', lawCode(lawText(law.id, () => {})!, law, EYE));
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

it('finds the shape of a painted page from its heights alone, and leaves far ground until the page has them', () => {
  const { soil } = new FlatScene(), names = ['dust'];
  for (const relief of [1, 0]) {
    const start = soil.next();
    soil.floats[start + HEADER + FACETS * FACET_WORDS] = 1;
    soil.words[start + TILE_AT + 1] = 22;
    soil.floats[start + SHELL_AT + 3] = radiusM;
    soil.words[start + RELIEF_AT] = relief;
  }
  const law = { id: '', radiusM, painted: true as const };
  const batch = { firstPage: 0, pages: 2, vertices: 96, address: 'a', ranges: [], names, frame: 0, law };
  const groups = [{ batch, index: 0, age: 0, rows: groundRows(names, { seed: 1, ageGyr: 1, gravity: 9.81, rainMm: 0, air: true }), sky: { radiusM, scaleM: 0, angles: 0, lamps: [], occluders: [] } }];
  const plan = groundDraws(soil, groups, new Set(), programName, vi.fn());
  expect([...plan.geometry.keys()].sort()).toEqual(['Ground distant', 'Ground flat']);
  expect([...plan.shading.values()]).toEqual([[{ firstPage: 0, pages: 1, vertices: 96 }]]);
  expect(plan.far).toEqual([{ firstPage: 1, pages: 1, vertices: 96 }]);
});
