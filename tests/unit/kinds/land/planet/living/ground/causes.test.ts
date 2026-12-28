import { expect, it } from 'vitest';
import { faceOf } from '../../../../../../../src/core/math/geometry/cube';
import { atOnce } from '../../../../../../../src/makers/cosmos/galaxy/slices';
import { Causes, type Steps } from '../../../../../../../src/makers/land/planet-sites/living/ground/causes';
import { globeOf } from '../../../../../../../src/makers/land/planet-sites/living/ground/relief';
import { WORLDS } from '../../../../../../../src/makers/land/planet-sites/living/record';
import { REACH } from '../../../../../../../src/makers/land/planet-sites/living/globe';

it('samples four corners for a scattered read and agrees with a prepared tile even beside rivers', () => {
  const planet = WORLDS.wet, radiusM = 6.2e6, globe = globeOf(planet, radiusM), living = { planet, radiusM, globe };
  let calls = 0;
  const steps: Steps = ({ T, wet, age }, d, x, y, out) => {
    calls++;
    [out[0], out[1], out[2], out[3], out[4], out[5]] = [T, wet, age, d[2], x, y];
  };
  const filled = new Causes(living, steps);
  const places = Array.from({ length: 6 }, (_, face) => ({ face, u: face % 2 ? -0.999999 : 0.999999, v: 0.000001 }));
  for (let i = 0; i < 8; i++) {
    const k = REACH * Math.floor(i * globe.rivers.length / REACH / 8);
    places.push(faceOf([globe.rivers[k]!, globe.rivers[k + 1]!, globe.rivers[k + 2]!]));
  }
  for (const { face, u, v } of places) {
    const [x, y] = filled.onFace(face, u, v), sparse = new Causes(living, steps);
    calls = 0;
    const here = sparse.at(face, x, y);
    expect(calls, 'Compute only the four corners needed for interpolation').toBe(4);
    expect(sparse.forWood(face, x, y, () => false)).toBeNull();
    expect(calls).toBe(4);
    atOnce(filled.ready(face, x, y, x, y));
    expect(here).toStrictEqual(filled.at(face, x, y));
    const fields = ['h', 'wet', 'bank', 'grass'] as const;
    expect(sparse.span(face, x, y, x, y, fields)).toStrictEqual(filled.span(face, x, y, x, y, fields));
    expect(sparse.at(face, x + 2, y)).toStrictEqual(filled.at(face, x + 2, y));
  }
});
