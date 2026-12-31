import { expect, it } from 'vitest';
import text from '../../../../../src/kinds/life/fern/draw.wgsl?raw';
import { FERNS, forms } from '../../../../../src/kinds/life/fern/frond';
import { coverOf } from '../../../../../src/makers/life/flora/growth/cover';

const area = (fine: 0 | 1 | 2) => forms(fine).reduce((sum, mesh) => sum + coverOf(mesh, 0).areaM2 + coverOf(mesh, 1).areaM2, 0) / FERNS;
it('a fern covers as much at every level', () => {
  const full = area(0), far = Number(/const FERN_FAR = ([\d.]+);/.exec(text)![1]);
  // source: the eight triangles of fern_pose, at a size of one
  const u = [0.32, 0.15, 0.34] as const, v = [0.56, -0.03, 0.22] as const, blade = Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2;
  console.log(JSON.stringify({ full, blades: area(1) / full, broad: area(2) / full, far: 8 * blade * far ** 2 / full, wantFar: Math.sqrt(full / 8 / blade) }));
  for (const fine of [1, 2] as const) expect(area(fine) / full).toBeCloseTo(1, 1.7);
  expect(8 * blade * far ** 2 / full).toBeCloseTo(1, 1.3);
}, 60_000);
