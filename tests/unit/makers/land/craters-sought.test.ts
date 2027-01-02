import { expect, test } from 'vitest';
import { len, scale } from '../../../../src/core/math/vec';
import type { Vector3 } from '../../../../src/core/physics/light/sunlight';
import { exposure, gather, REACH, type Crater, type CraterLaw } from '../../../../src/makers/land/terrain/craters-law';

// a lumpy body of 23 km, of the slopes that small bodies have
const R = 23e3, law: CraterLaw = { g: .0148, mars: false, wear: .6, dmin: 0 };
const PLACES: Vector3[] = [[.2, .5, .84], [-.9, .1, .42], [.01, -.02, -1]].map(d => scale(d as Vector3, 1 / len(d as Vector3)));

test.each([4, 64])('seeks the craters of one place on a small body among few others, at sizes from %i m', leastM => {
  let asked = 0;
  const far = (d: Vector3) => { asked++; return R * (1 + .18 * Math.sin(3 * d[0] + 1) * Math.cos(2 * d[1]) + .07 * Math.sin(5 * d[2])); };
  for (const way of PLACES) {
    const c = scale(way, far(way)), found: Crater[] = [], wider: Crater[] = [];
    asked = 0;
    gather(c, 1, R, exposure(4), law, 901, leastM, found, REACH, far);
    const once = asked;
    gather(c, 20 * leastM, R, exposure(4), law, 901, leastM, wider, REACH, far);
    const key = ({ id, c: at, R: radiusM }: Crater) => [id, ...at, radiusM].join(' ');
    // what a wide search finds within reach of the place is all that the narrow one finds
    const near = wider.filter(({ c: at, within }) => len([at[0] - c[0], at[1] - c[1], at[2] - c[2]]) <= 1 + within!);
    expect(found.map(key).sort()).toEqual(near.map(key).sort());
    // the body is asked for its height some 8,000 times; a search of every cell around the place asked 23,000 to 47,000 times
    expect(once).toBeLessThan(12_000);
  }
});
