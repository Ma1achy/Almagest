import { expect, it } from 'vitest';
import { rockMeshes } from '../../../../../../src/makers/life/alien/rock-world/triangles';

it('splits hot faces from solid rock and reuses corners only with matching material', () => {
  const data = new Uint32Array(13 * 5 + 1 + 12);
  const values = new Float32Array(data.buffer);
  for (let i = 0; i < 5; i++) {
    values[13 * i] = i;
    values[13 * i + 9] = 0.55;
    values[13 * i + 10] = i === 0 ? 1 : 3;
    values[13 * i + 12] = i === 4 ? 701 : 700;
  }
  values[13 * 3 + 8] = 0.25;
  const faces = 13 * 5 + 1;
  data[faces - 1] = 2;
  data.set([0, 1, 2, 2, 1, 0, 0, 1, 3, 0, 1, 4], faces);
  const [rock, melt] = rockMeshes(data, values, 0, faces, 4, 30);
  expect(rock!.m, 'Keep faces at the melting threshold solid and inspect all three channels').toEqual([13, 13, 16]);
  expect(rock!.f).toEqual([0, 1, 2, 2, 1, 0, 3, 4, 5]);
  expect(rock!.t[1]).toBe(0.5);
  expect(melt!.m).toEqual([30]);
  expect(melt!.c).toEqual(new Array(9).fill(1));
});
