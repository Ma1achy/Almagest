import { expect, it } from 'vitest';
import { reconOptions } from '../../src/photometric/reconstruct/options';
import type { CameraState } from '../../src/core/camera';
import { cellMask, raysAtRest, raysInMotion, slideOf, UNIT_RAYS, unitRows } from '../../src/photometric/reconstruct/rays';

const bits = (m: number) => m.toString(2).replace(/0/g, '').length;
it('marches every texel of a cell once in a round of frames', () => {
  for (const one of [1, 2, 4, 8]) for (const from of [0, 3, 13]) {
    let all = 0, rays = 0;
    for (let n = from; n < from + one; n++) { all |= cellMask(one, n); rays += bits(cellMask(one, n)); }
    expect([one, all, rays]).toEqual([one, 255, 8]);
  }
});
it('marches every block at its share, and no more than the spare ones besides', () => {
  for (const [w, h] of [[1512, 945], [756, 473], [390, 844]] as const) for (const one of [4, 8]) {
    const share = unitRows(w, h, one, 1 / 16) * Math.ceil(w / 16) * UNIT_RAYS / (w * h);
    expect(share).toBeGreaterThanOrEqual(1 / one); expect(share).toBeLessThan(1 / one + 1 / 16 + .04);
  }
});
it('gives a view that stops more rays every other frame, up to all', () => {
  expect([0, 1, 2, 3, 4, 5, 6, 60].map(n => raysAtRest(8, n))).toEqual([8, 8, 4, 4, 2, 2, 1, 1]);
  expect(raysAtRest(1, 0)).toBe(1);
});
it('marches more of a picture that moves faster', () => {
  expect([0, .5, 1, 3].map(x => raysInMotion(8, x))).toEqual([8, 8, 4, 2]);
  expect([0, 1, 3].map(x => raysInMotion(4, x))).toEqual([4, 4, 2]);
  expect(raysInMotion(1, 9)).toBe(1);
  const eye = (yaw: number, x = 0) => ({ zoom: 1, paDeg: 0, inclDeg: 0, azDeg: 0, winding: 1, panGal: [0, 0, 0], mode: 'fly', flyPos: [x, 0, 0], flyQuat: [0, Math.sin(yaw / 2), 0, Math.cos(yaw / 2)], flyBankRad: 0, fovYDeg: 40, width: 1512, height: 945 }) as unknown as CameraState;
  const focal = 472.5 / Math.tan(20 * Math.PI / 180);
  expect(slideOf(eye(.1), eye(.11), .35)).toBeCloseTo(.01 * focal / 2, 2);
  expect(slideOf(eye(0), eye(0, .001), .35)).toBeCloseTo(.001 / .35 * focal / 2, 4);
  expect(slideOf(eye(.3), eye(.3), .35)).toBe(0);
});
it('takes only shares it knows', () => {
  expect(reconOptions('{"layers":true,"one":4}')).toMatchObject({ layers: true, one: 4 });
  expect(reconOptions('{"layers":true,"one":3}').one).toBe(1);
  expect(reconOptions('{"one":8,"spare":2}').one).toBe(1);
});
