// Far galaxies as points (engine/points/galaxies.ts): the same light, from the same place, as rows of the sky.
import { expect, it } from 'vitest';
import { metaArchetype, metaProvenance } from '../../src/generated/abi';
import { RADIATIVE_SPLAT_3D_FLOATS as STRIDE, SplatArchetype, Word } from '../../src/makers/galaxy/types';
import type { Vec3 } from '../../src/universe/interface';
import { asPoint, FAMILY_GALAXY, OF_THE_SKY, pointRecords, shares, type PointFrame } from '../../src/engine/points/galaxies';
import { galaxyAt } from './universe-fixtures';

const WAVES = [.65, .55, .45];
const AXES: [Vec3, Vec3, Vec3] = [[0, 1, 0], [0, 0, 1], [1, 0, 0]], frame: PointFrame = { axes: AXES, middle: [3, -2, 5], unitMpc: .0047, reach2: 22000 ** 2 };
/** Ahead of that view, `mpc` away and a little aside. */
const ahead = (mpc: number, key = '9/0/0/0/0', z = 0) => galaxyAt([3 - mpc, -2 + .001 * mpc, 5], key, { z });

it('stands where the galaxy stands, to a thousandth of a pixel of a long lens', () => {
  const list = [ahead(300), ahead(9000, '9/1/0/0/0')], r = pointRecords(list, WAVES, frame), words = new Uint32Array(r.buffer);
  list.forEach((g, i) => {
    const o = i * STRIDE, p = [0, 1, 2].map(k => r[o + Word.pos + k]! + r[o + Word.quat + k]!), u = g.at.map((x, a) => x - frame.middle[a]!);
    const away = Math.hypot(...AXES.map((a, k) => a[0] * u[0]! + a[1] * u[1]! + a[2] * u[2]! - p[k]! * frame.unitMpc)) / Math.hypot(...u); expect(away * 5e7).toBeLessThan(1e-3);
    const m = words[o + Word.meta]!; expect(metaArchetype(m)).toBe(SplatArchetype.POINT_STAR); expect(metaProvenance(m)).toBe(OF_THE_SKY); expect(m >>> 23 & 7).toBe(FAMILY_GALAXY);
  });
});
it('gives neither point nor row to the galaxy the march draws, and rows to those past the room of the points', () => {
  const list = Array.from({ length: 6 }, (_, i) => ahead(2000 + i, `9/${i}/0/0/0`)), w = shares(list, [1, 1, .5, 1, 1, 1], new Set(['9/1/0/0/0']), [3, -2, 5], 1000, 4);
  expect([...w.points]).toEqual([1, 0, .5, 1]); expect([...w.rows]).toEqual([0, 0, 0, 0, 1, 1]);
  let before = 1; for (let f = 1; f < 1e6; f *= 1.02) { const s = asPoint(4, 100, f); expect(s).toBeLessThanOrEqual(before); expect(before - s).toBeLessThan(.06); before = s; } expect(before).toBe(0);
});
