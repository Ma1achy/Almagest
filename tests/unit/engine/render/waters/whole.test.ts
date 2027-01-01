import { expect, it } from 'vitest';
import { CELLS, direction, nodeAt } from '../../../../../src/core/math/geometry/cube';
import { cross, dot, len, scale, sub, unit, type Vector3 } from '../../../../../src/core/math/vec';
import { choose, type Heights } from '../../../../../src/kinds/land/planet/land/ground/choose';
import { PageTable } from '../../../../../src/kinds/land/planet/land/page/table';
import { gridFaces, GROUND_SIDE } from '../../../../../src/engine/render/debug-picture/surface/sphere';

const RADIUS_M = 6.371e6, WIDTH = 960, HEIGHT = 600, FOCAL_PX = 900, RAYS = 500;

// source: Möller and Trumbore 1997
function meets(ray: Vector3, [a, b, c]: readonly [Vector3, Vector3, Vector3]): number {
  const e1 = sub(b, a), e2 = sub(c, a), p = cross(ray, e2), size = dot(e1, p);
  const u = -dot(a, p) / size, q = cross(scale(a, -1), e1), v = dot(ray, q) / size, away = dot(e2, q) / size;
  return u >= 0 && v >= 0 && u + v <= 1 && away > 0 ? away : Infinity;
}

it.each([3, 60, 2000])('leaves no hole along the borders of the pieces of a sea seen from %i m', highM => {
  const up = unit([0.61, 0.32, 0.41]), side = unit(cross([0, 0, 1], up)), ahead = cross(up, side), forward = unit(sub(ahead, scale(up, highM < 100 ? 0.08 : 0.5)));
  const eyeM = scale(up, RADIUS_M + highM), right = unit(cross(forward, up)), down = cross(forward, right);
  const view = { eye: scale(eyeM, 1e-3), axes: [right, down, scale(forward, -1)] as const, focalPx: FOCAL_PX, widthPx: WIDTH, heightPx: HEIGHT };
  const table = new PageTable(4096), deep = new Float32Array(4096).fill(-0.2);
  for (let face = 0; face < 6; face++) table.take({ ball: 0, face, level: 0, i: 0, j: 0 }, 0);
  const heights: Heights = { low: deep, high: deep, waterKm: 0, guessKm: () => -0.2 };
  const names = choose(table, heights, 0, RADIUS_M / 1000, [view], 1.2, Infinity, 25).map(({ name }) => name);
  const points = names.map(({ face, level, i, j }) => Array.from({ length: (GROUND_SIDE + 1) ** 2 }, (_, n) => {
    const at = (k: number, step: number) => nodeAt(level, (k + step / GROUND_SIDE) * CELLS);
    return sub(scale(direction(face, at(i, n % (GROUND_SIDE + 1)), at(j, Math.floor(n / (GROUND_SIDE + 1)))), RADIUS_M), eyeM);
  }));
  const pieces: [Vector3, Vector3, Vector3][] = [];
  for (const corners of points) gridFaces(GROUND_SIDE, (a, b, c) => pieces.push([corners[a]!, corners[b]!, corners[c]!]));
  const near = names.filter(({ level }) => level >= 6);
  let rays = 0;
  for (let n = 0; rays < RAYS && n < 40 * RAYS; n++) {
    const { face, level, i, j } = near[n * 7919 % near.length]!, along = n * 0.7548776 % 1, [x, y] = n % 2 ? [along, n >> 1 & 1] : [n >> 1 & 1, along];
    const way = direction(face, nodeAt(level, (i + x!) * CELLS), nodeAt(level, (j + y!) * CELLS)), to = sub(scale(way, RADIUS_M), eyeM), ray = unit(to), deepM = dot(ray, forward);
    const atPx = [FOCAL_PX * dot(ray, right) / deepM, FOCAL_PX * dot(ray, down) / deepM];
    // source: OURS, half a pixel at the horizon is left out, for there the edge of the ball itself is drawn by its corners
    if (deepM <= 0 || Math.abs(atPx[0]!) > WIDTH / 2 || Math.abs(atPx[1]!) > HEIGHT / 2 || -dot(ray, way) < Math.sqrt(2 * highM / RADIUS_M) / 20) continue;
    rays++;
    const metM = pieces.reduce((first, piece) => Math.min(first, meets(ray, piece)), Infinity);
    // source: OURS, a ray that passes over the edge of the drawn ball errs by what it lies under the horizon of the true one
    const underHorizon = Math.asin(-dot(ray, up)) - Math.acos(RADIUS_M / (RADIUS_M + highM));
    const wrongPx = FOCAL_PX * (metM < Infinity ? Math.abs(metM - len(to)) * -dot(ray, way) / len(to) : underHorizon);
    expect(wrongPx, `level ${level}, ${len(to).toFixed(0)} m away`).toBeLessThan(0.5);
  }
  expect(rays).toBeGreaterThan(RAYS / 2);
}, 120000);
