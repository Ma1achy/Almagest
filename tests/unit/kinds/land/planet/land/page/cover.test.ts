import { expect, it } from 'vitest';
import { CELLS, direction, nodeAt } from '../../../../../../../src/core/math/geometry/cube';
import type { PageMaker } from '../../../../../../../src/kinds/land/planet/land/page/maker';
import { samplePatch } from '../../../../../../../src/kinds/land/planet/land/ground/patch';
import { world } from '../../../../../../../src/makers/land/planet-sites/land/ground/relief';
import type { PageName } from '../../../../../../../src/kinds/land/planet/land/page/table';
import { FlatGround, SIDE, type Patch } from '../../../../../../../src/session/things/ground';
import { bounds, reach, rough, key, picture, parentOf, twiceAndNever, over, settled, some, breathe, whollyCovered, PLACES } from '../ground/under';

// source: the picture of ground/under.ts sets a page that finer ones stand on lower as a whole, so a corner is held to the line between the points that its law gives
const ownPoints = (R: number, { face, level, i, j }: PageName) => Array.from({ length: (SIDE + 1) ** 2 }, (_, n): [number, number, number] => {
  const u = nodeAt(level, (i + n % (SIDE + 1) / SIDE) * CELLS), v = nodeAt(level, (j + Math.floor(n / (SIDE + 1)) / SIDE) * CELLS), d = direction(face, u, v), far = R + rough(R)(face, level, u, v);
  return [d[0] * far, d[1] * far, d[2] * far];
});

it('draws every place once, by the finest patch that stands there, on rough land, all six faces, with patches missing', async () => {
  const R = 1e5;
  const faces = new Set<number>();
  let apart = 0, joints = 0, partly = 0;
  for (const [n, place] of PLACES.entries()) for (const share of [0, .15, .5]) {
    const { ground, drawn } = settled(rough(R), R, over(place, 300, R), some(share));
    const seen = twiceAndNever(drawn);
    expect([seen.twice, seen.never], `place ${n}, ${share} missing`).toEqual([[], []]);
    apart = Math.max(apart, seen.apart);
    for (const page of drawn.values()) {
      const { name } = page, { face, level, i, j } = name, [u, v] = bounds(name);
      if (whollyCovered(drawn, name) || ![0, 1, 2, 3].some(q => drawn.has(key({ ...name, level: level + 1, i: 2 * i + (q & 1), j: 2 * j + (q >> 1) })))) continue;
      partly++;
      // source: heights of agreed pages are kept in single precision, 0.06 mm apart at 1 km
      const half = 1 / 2 ** level;
      expect(reach(page, u + half, v + half) - R, 'the middle of a page that still shows stands on its own ground').toBeCloseTo(rough(R)(face, level, u + half, v + half), 3);
      const corner = Array.from({ length: level + 1 }, (_, l) => rough(R)(face, l, u, v)), at = reach(page, u, v) - R;
      const byLaw = at > Math.min(...corner) - 1e-3 && at < Math.max(...corner) + 1e-3;
      const onWider = [...drawn.values()].some(wide => {
        const [a, b] = bounds(wide.name), side = 2 / 2 ** wide.name.level;
        return wide.name.face === face && wide.name.level < level && !whollyCovered(drawn, wide.name)
          && u >= a && u <= a + side && v >= b && v <= b + side && Math.abs(reach({ ...wide, points: ownPoints(R, wide.name) }, u, v) - R - at) < 1e-2;
      });
      expect(byLaw || onWider, `the corner of ${key(name)}, ${at} m, stands on ground of its own or on that of a wider page that still shows there`).toBe(true);
    }
    for (const { name } of drawn.values()) {
      faces.add(name.face);
      if (name.level) expect(drawn.has(key(parentOf(name)))).toBe(true);
    }
    for (const { name } of drawn.values()) if (name.level > 2) {
      const beside = { ...name, i: name.i + 1 };
      if (beside.i < 2 ** name.level && !drawn.has(key(beside)) && !drawn.has(key(parentOf(beside))) && drawn.has(key(parentOf(parentOf(beside))))) joints++;
    }
    ground.close();
    await breathe();
  }
  expect(faces.size).toBe(6);
  expect(apart).toBeGreaterThan(4);
  expect(joints).toBeGreaterThan(0);
  expect(partly).toBeGreaterThan(20);
});

it('draws every place of a world once, by the finest patch there', async () => {
  const R = 1.7e6;
  for (const [seed, place] of [[3, PLACES[0]!], [11, PLACES[3]!]] as const) {
    const w = world({ seed, gravity: 1.6, oldestGyr: 4 }, R), made = new Map<string, Patch>();
    const ground = new FlatGround({ seed, gravity: 1.6, oldestGyr: 4 }, R, () => {}, { stop() {}, ask: (job, done) => {
      const patch = made.get(key(job as unknown as PageName)) ?? samplePatch(w, job, SIDE);
      made.set(key(job as unknown as PageName), patch); done(patch, 0);
    } } as PageMaker<Patch>);
    const view = over(place, 2000, R);
    let drawn = picture(ground, view);
    for (let i = 0, before = -1; i < 40 && drawn.size !== before; i++) { before = drawn.size; picture(ground, view); drawn = picture(ground, view); await breathe(); }
    const seen = twiceAndNever(drawn);
    expect(seen.apart).toBeGreaterThan(4);
    expect([seen.twice, seen.never]).toEqual([[], []]);
    ground.close();
  }
});
