import { expect, it } from 'vitest';
import { add, dot, scale, type Vector3 } from '../../../../../src/core/math/vec';
import { strongestNear } from '../../../../../src/engine/render/light/near-lamps';
import { HALF_M, LAMP_FACES, LAMP_FOCAL_PX, TEXELS, lampView, shadeWords, sunSquares } from '../../../../../src/engine/render/things/shade';

const eyeM: Vector3 = [3, -2, 5], lamp = { fromEyeM: [10, 4, -7] as Vector3, wideM: 2, light: 1 }, squares = sunSquares(eyeM, [0, 0, 1]);
const points: Vector3[] = [[30, 4, 5], [-28, 9, -3], [2, 40, 11], [-7, -33, 20], [8, -6, 51], [-12, 13, -60]];

it('sees each side of a lamp as the crowd is sorted for it: the same place, the same way to it', () => {
  const words = shadeWords(squares, 4, [1, 1, 1], lamp);
  points.forEach((p, face) => {
    const at = 20 + 28 * (HALF_M.length + face), fromEyeM = add(p, lamp.fromEyeM), view = lampView(squares, lamp, face, 1, 0, 1);
    const clip = [0, 1, 2, 3].map(row => words[at + row]! * fromEyeM[0]! + words[at + 4 + row]! * fromEyeM[1]! + words[at + 8 + row]! * fromEyeM[2]! + words[at + 12 + row]!) as [number, number, number, number], [x, y, near, far] = clip;
    const from = [0, 1, 2].map(k => p[k]! + eyeM[k]! + lamp.fromEyeM[k]! - view[k]! - view[4 + k]!) as Vector3, row = (start: number) => [...view.slice(start, start + 3)] as Vector3;
    expect(far).toBeCloseTo(-dot(from, row(16)), 4);
    expect(x / far).toBeCloseTo(dot(from, row(8)) / far * LAMP_FOCAL_PX * 2 / TEXELS, 4);
    expect(y / far).toBeCloseTo(-dot(from, row(12)) / far * LAMP_FOCAL_PX * 2 / TEXELS, 4);
    expect(near).toBe(lamp.wideM);
    expect(Math.max(Math.abs(x), Math.abs(y)) / far).toBeLessThanOrEqual(1);
  });
  expect(points).toHaveLength(LAMP_FACES);
});

it('sees a square of the sun from as far above as it is deep, its middle in the middle', () => {
  const words = shadeWords(squares, 4, [1, 1, 1]), clip = (i: number, fromEyeM: Vector3) => [0, 1, 2, 3].map(row => [...fromEyeM, 1].reduce((sum, v, column) => sum + v * words[20 + 28 * i + 4 * column + row]!, 0));
  HALF_M.forEach((halfM, i) => {
    const [x, y, depth, far] = clip(i, add(scale(squares.x, halfM / 2), squares.z, 100)) as [number, number, number, number];
    expect(x).toBeCloseTo(0.5, 2);
    expect(y).toBeCloseTo(0, 2);
    expect(depth).toBeCloseTo(0.5 + 50 / 2048, 5);
    expect(far).toBe(1);
  });
});

it('lets the lamp that is brightest at the eye throw the shades, and no sun', () => {
  const lampAt = (x: number, flux: number) => ({ disc: { id: 'near ' + x, positionM: [x, 0, 1e6] as Vector3, radiusM: 1 }, fluxNmgy: [flux, flux, flux] as Vector3, air: new Float32Array(0) });
  const day = { radiusM: 1e6, scaleM: 1, angles: 0, occluders: [], centreM: [0, 0, -1e6] as Vector3, lamps: [lampAt(0, 1e9), lampAt(10, 1), lampAt(100, 2)] };
  expect(strongestNear(day, [0, 0, 0])).toBeUndefined();
  expect(strongestNear({ ...day, near: 2 }, [0, 0, 0])).toMatchObject({ light: 1, fromEyeM: [10, 0, 0], wideM: 1 });
  expect(strongestNear({ ...day, near: 2 }, [90, 0, 0])).toMatchObject({ light: 2, fromEyeM: [10, 0, 0] });
});
