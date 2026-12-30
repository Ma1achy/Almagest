import type { Made } from '../../../../makers/shared/records/things';
import { facesOf } from '../../solid/geometry/bodies';
import { add, cross, len, sub, type Vector3 } from '../../solid/geometry/vec';
import { bounds, projection, type Surface } from '../measure';

// source: constrain the mean orthographic silhouette area along the area-weighted vertex normals.
export function conserveCover(near: Surface, mesh: Made, stride: number, cellM: number, side: number) {
  const other = facesOf(mesh, stride);
  const { centreM, widthM } = bounds([near]);
  const spanM = widthM + 2 * cellM;
  const area = (surface: Surface) => [0, 1, 2].reduce((total, axis) => {
    const view = projection(side, centreM, spanM, axis);
    view.draw(surface);
    return total + view.sum().area;
  }, 0);
  const { p, f } = other;
  const point = (i: number): Vector3 => [p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!];
  const normals = Array.from({ length: p.length / 3 }, (): Vector3 => [0, 0, 0]);
  for (let i = 0; i < f.length; i += 3) {
    const a = point(f[i]!), b = point(f[i + 1]!), c = point(f[i + 2]!);
    const normal = cross(sub(b, a), sub(c, a));
    for (let j = i; j < i + 3; j++) normals[f[j]!] = add(normals[f[j]!]!, normal);
  }
  const start = p.slice(), target = area(near);
  const offset = (distanceM: number) => {
    normals.forEach((n, i) => {
      const length = len(n);
      if (length) for (let j = 0; j < 3; j++) p[i * 3 + j] = start[i * 3 + j]! + n[j]! * distanceM / length;
    });
  };
  let error = Math.abs(area(other) - target), bestM = 0;
  for (let stepM = cellM; stepM >= spanM / side ** 2; stepM /= 2) {
    for (const distanceM of [bestM - stepM, bestM + stepM]) {
      if (Math.abs(distanceM) > cellM) continue;
      offset(distanceM);
      const difference = Math.abs(area(other) - target);
      if (difference < error) { error = difference; bestM = distanceM; }
    }
  }
  offset(bestM);
  const data = new Float32Array(mesh.words.buffer, mesh.words.byteOffset, mesh.words.length);
  for (let i = 0; i < normals.length; i++) data.set(p.subarray(3 * i, 3 * i + 3), stride * i);
  return other;
}
