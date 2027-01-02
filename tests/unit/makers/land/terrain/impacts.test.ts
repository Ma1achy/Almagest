import { expect, it } from 'vitest';
import { basins, exposure, REACH } from '../../../../../src/makers/land/terrain/craters-law';
import { len, type Vector3 } from '../../../../../src/core/math/vec';
import { craterAngle, impactReachM, spotReach, stampPatchCraters } from '../../../../../src/makers/land/terrain/craters-stamp';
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

it('uses one local frame for successive directions around an impact and keeps the soft spot beyond its rim', () => {
  const { R, age, craters } = WORLDS.moon;
  const impact = basins(R, exposure(age), craters!, 1)[0]!;
  let calls = 0;
  const radiusOf = (v: Readonly<Vector3>) => { calls++; return len(v); };
  for (const direction of [[1, 0, 0], [0, 1, 0], [0, 0, 1]] as Vector3[]) {
    expect(Number.isFinite(craterAngle(impact, direction, radiusOf))).toBe(true);
  }
  expect(calls).toBe(1);
  for (const texelM of [1, impact.R, 4 * impact.R]) {
    expect(impactReachM(impact.R, texelM)).toBe(Math.max(REACH * impact.R, spotReach(impact.R, texelM)));
  }
});
