import { expect, it } from 'vitest';
import type { Vec3 } from '../../../../../../../src/core/physics/frames/coordinates';
import { SIDE, Underlay } from '../../../../../../../src/kinds/land/planet/land/ground/under';
import { patchMesh } from '../../../../../../../src/session/things/ground';
import type { Patch } from '../../../../../../../src/kinds/land/planet/land/ground/patch';

const R = 1e6, flat = (heightM: number) => ({ heightM: new Float64Array((SIDE + 1) ** 2).fill(heightM) }) as Patch;
const name = (level: number, i: number, j: number) => ({ ball: 0, face: 0, level, i, j });

it.each([[3, 0], [4, 1]])('sinks a page under finer ground only when nothing of it shows: %i quarters covered', (quarters, sinks) => {
  const under = new Underlay(6), parent = patchMesh(R, name(4, 8, 8), flat(0));
  const children = [0, 1, 2, 3].slice(0, quarters).map(q => patchMesh(R, name(5, 16 + (q & 1), 16 + (q >> 1)), flat(-300)));
  under.begin([0, 1, 2, 3, 4]);
  children.forEach((points, q) => { under.set(q + 1, 0, 16 + (q & 1), 16 + (q >> 1), points, parent); });
  children.forEach((_, q) => { under.draw(q + 1, 0, 16 + (q & 1), 16 + (q >> 1), 1); });
  under.draw(0, -1, 8, 8, 2);
  const lowestM = (points: Vec3[]) => Math.min(...points.map(p => Math.hypot(...p))) - R;
  expect(lowestM(under.mesh(0, parent)) < -299).toBe(!!sinks);
  if (!sinks) expect(under.mesh(0, parent)).toBe(parent);
});
