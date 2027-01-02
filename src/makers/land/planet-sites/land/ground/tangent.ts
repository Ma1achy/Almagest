import { direction, nodeAt } from '../../../../../core/math/geometry/cube';
import { add, clamp, dot, len, scale, sub, unit, type Vector3 } from '../../../../../core/math/vec';
import type { Sheet } from './relief';

export const reliefOf = (s: Pick<Sheet, 'h' | 'reliefM'>): Float64Array => s.reliefM ?? s.h;

export function steep(w: { radiusM: number }, face: number, level: number, s: Pick<Sheet, 'h' | 'reliefM' | 'nx' | 'x0' | 'y0'>, x: number, y: number): Vector3 {
  const at = (a: number, b: number) => direction(face, nodeAt(level, s.x0 + a), nodeAt(level, s.y0 + b));
  return tangent(s, at, w.radiusM, x, y);
}

export function tangent(s: Pick<Sheet, 'nx' | 'h' | 'reliefM'>, at: (x: number, y: number) => Vector3, radiusM: number, x: number, y: number): Vector3 {
  const point = (a: number, b: number) => scale(at(a, b), radiusM);
  // source: OURS, a slope is told against the level of the world's own figure
  const overM = reliefOf(s), height = (a: number, b: number) => overM[b * s.nx + a]!;
  const along = sub(point(x + 1, y), point(x - 1, y));
  const across = sub(point(x, y + 1), point(x, y - 1));
  // source: inverse of the Gram matrix of the two unit chords
  const a = len(along), b = len(across), c = dot(along, across) / (a * b);
  const u = (height(x + 1, y) - height(x - 1, y)) / a;
  const v = (height(x, y + 1) - height(x, y - 1)) / b;
  return add(scale(along, (u - c * v) / (a * (1 - c * c))), scale(across, (v - c * u) / (b * (1 - c * c))));
}

export function tangentAt(d: Vector3, radiusM: number, stepM: number, height: (direction: Vector3) => number): Vector3 {
  const step = stepM / radiusM, rise: Vector3 = [0, 0, 0];
  // source: centred Cartesian differences of the radial extension h(x / |x|), projected onto the surface tangent plane.
  for (const axis of [0, 1, 2] as const) {
    const ahead: Vector3 = [...d], behind: Vector3 = [...d];
    ahead[axis] += step;
    behind[axis] -= step;
    rise[axis] = (height(unit(ahead)) - height(unit(behind))) / (2 * stepM);
  }
  return sub(rise, scale(d, dot(rise, d)));
}

export function slopes(s: Sheet, face: number, level: number, radiusM: number, halo: () => Pick<Sheet, 'h' | 'nx'>) {
  const pad = s.nx < 3 || s.ny < 3 ? 1 : 0;
  const grid = pad ? { ...halo(), x0: s.x0 - pad, y0: s.y0 - pad } : s;
  const inside = (x: number, width: number) => pad ? x + pad : clamp(x, 1, width - 2);
  const size = { radiusM };
  return (x: number, y: number) => len(steep(size, face, level, grid, inside(x, s.nx), inside(y, s.ny)));
}
