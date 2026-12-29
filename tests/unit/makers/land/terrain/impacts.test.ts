import { expect, it } from 'vitest';
import { basins, exposure, REACH } from '../../../../../src/makers/land/terrain/craters-law';
import { stampPatchCraters } from '../../../../../src/makers/land/terrain/craters-stamp';
import { WORLDS } from '../../../../../src/makers/land/surfaces/worlds';

it('stamps only impacts within reach and in the requested age interval', () => {
  const { R, age, craters } = WORLDS.mars;
  const impact = basins(R, exposure(age), craters!, 1)[4]!;
  const hits: number[] = [];
  const ground = { h: 0, n1: 0, fresh: 0, cover: [] };
  const at = (offset: number, from: number, to: number) => {
    const [x, y, z] = impact.c;
    stampPatchCraters([impact], [x + offset * impact.R, y, z], 1, ground, age,
      (_, d) => hits.push(d), from, to);
  };
  at(1, 0, impact.n1);
  at(1, impact.n1, Infinity);
  at(REACH + 1, 0, Infinity);
  expect(hits).toHaveLength(1);
  expect(hits[0]).toBeCloseTo(impact.R, 7);
});
