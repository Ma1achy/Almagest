import { expect, it } from 'vitest';
import { dot, type Vector3 } from '../../../../../src/core/math/vec';
import { strongestNear } from '../../../../../src/engine/render/light/near-lamps';
import { LAMP_FACES, LAMP_FOCAL_PX, TEXELS, lampView, sunSquares } from '../../../../../src/engine/render/things/shade';
import faces from '../../../../../src/engine/render/things/shade/faces.wgsl?raw';
import { drawNative } from '../../../helpers/native';

const eyeM: Vector3 = [3, -2, 5], lamp = { fromEyeM: [10, 4, -7] as Vector3, wideM: 2, light: 1 }, squares = sunSquares(eyeM, [0, 0, 1]);
const points: Vector3[] = [[30, 4, 5], [-28, 9, -3], [2, 40, 11], [-7, -33, 20], [8, -6, 51], [-12, 13, -60]];

it('sees each side of a lamp as the crowd is sorted for it: the same place, the same way to it', () => {
  const found = drawNative(`${faces}
@group(0) @binding(0) var<storage, read> points: array<vec4f>;
@group(0) @binding(1) var<storage, read_write> found: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = points[id.x].xyz;
  let face = lampFace(p);
  found[2u * id.x] = lampClip(p, face, 2.0);
  found[2u * id.x + 1u] = vec4f(f32(face));
}`, [Float32Array.from(points.flatMap(p => [...p, 0])), new Float32Array(8 * points.length)], [points.length, 1]);
  points.forEach((p, i) => {
    const [x, y, z, w, face] = found.slice(8 * i, 8 * i + 5) as unknown as number[], view = lampView(squares, lamp, face!, 1, 0, 1);
    const from = [0, 1, 2].map(k => p[k]! + eyeM[k]! + lamp.fromEyeM[k]! - view[k]! - view[4 + k]!) as Vector3, row = (at: number) => [...view.slice(at, at + 3)] as Vector3;
    expect(face).toBe(i);
    expect(w).toBeCloseTo(-dot(from, row(16)), 4);
    expect(x! / w!).toBeCloseTo(dot(from, row(8)) / w! * LAMP_FOCAL_PX * 2 / TEXELS, 4);
    expect(y! / w!).toBeCloseTo(-dot(from, row(12)) / w! * LAMP_FOCAL_PX * 2 / TEXELS, 4);
    expect(z! / w!).toBeGreaterThan(0);
    expect(Math.abs(x! / w!)).toBeLessThanOrEqual(1);
    expect(Math.abs(y! / w!)).toBeLessThanOrEqual(1);
  });
  expect(points).toHaveLength(LAMP_FACES);
});

it('lets the lamp that is brightest at the eye throw the shades, and no sun', () => {
  const lampAt = (x: number, flux: number) => ({ disc: { id: 'near ' + x, positionM: [x, 0, 1e6] as Vector3, radiusM: 1 }, fluxNmgy: [flux, flux, flux] as Vector3, air: new Float32Array(0) });
  const day = { radiusM: 1e6, scaleM: 1, angles: 0, occluders: [], centreM: [0, 0, -1e6] as Vector3, lamps: [lampAt(0, 1e9), lampAt(10, 1), lampAt(100, 2)] };
  expect(strongestNear(day, [0, 0, 0])).toBeUndefined();
  expect(strongestNear({ ...day, near: 2 }, [0, 0, 0])).toMatchObject({ light: 1, fromEyeM: [10, 0, 0], wideM: 1 });
  expect(strongestNear({ ...day, near: 2 }, [90, 0, 0])).toMatchObject({ light: 2, fromEyeM: [10, 0, 0] });
});
