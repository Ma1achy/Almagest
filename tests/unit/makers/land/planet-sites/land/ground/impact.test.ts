import { expect, it } from 'vitest';
import { CELLS, faceOf, texelM } from '../../../../../../../src/core/math/geometry/cube';
import { ageOf } from '../../../../../../../src/makers/land/terrain/craters-law';
import { sheet, world } from '../../../../../../../src/makers/land/planet-sites/land/ground/relief';
import { Traces } from '../../../../../../../src/makers/land/planet-sites/land/ground/traces';

it('reports the measured height contribution of impacts on a generated world', () => {
  const terrain = world({ seed: 72, inside: 72, gravity: 3.71, oldestGyr: 4.1 }, 3_389_500);
  const crater = [...terrain.basins].sort((a, b) => a.n1 - b.n1)[0]!;
  const { face, u, v } = faceOf(crater.c);
  const level = 3, half = CELLS * 2 ** (level - 1), x = (u + 1) * half, y = (v + 1) * half;
  const read = (ground: typeof terrain) => sheet(ground, face, level, x, y, 1, 1).h[0]!;
  const traces = new Traces(0);
  const traced = read({ ...terrain, traces });
  expect(traced).toBe(read(terrain));
  expect(texelM(terrain.radiusM, level)).toBeLessThan(crater.R / 2);
  const impacts = traces.forms.filter(form => form.id === 'impact crater');
  expect(impacts).toContainEqual(expect.objectContaining({
    id: 'impact crater', seed: crater.id,
    parts: [{ name: 'impact and wear', heightChangeM: expect.any(Number), widthM: 2 * crater.R,
      retainedShare: crater.left, ageGyr: ageOf(crater.n1) }],
  }));
  const without = read({ ...terrain, basins: [], law: { ...terrain.law, dmin: 2 * terrain.radiusM } });
  const observed = impacts.find(form => form.seed === crater.id)!;
  const changeM = observed.parts![0]!.heightChangeM!;
  expect(changeM).toBeLessThan(0);
  const impactM = impacts.reduce((sum, form) => sum + form.parts![0]!.heightChangeM!, 0);
  expect(traced - without).toBeCloseTo(impactM, 7);
  expect(traces.forms.reduce((sum, form) => sum + form.share, 0)).toBeCloseTo(1, 12);
});
