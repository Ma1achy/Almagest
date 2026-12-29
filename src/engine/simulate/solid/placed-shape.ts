import { add, dot, scale } from '../../../core/math/vec';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import type { Bodies, Put, SolidItemAt } from '../../run/things/solid';

const UNIT = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0] as const;

const stretch = ([x, y, z]: [Vec3, Vec3, Vec3]): number => {
  const xy = Math.abs(dot(x, y)), xz = Math.abs(dot(x, z)), yz = Math.abs(dot(y, z));
  return Math.sqrt(Math.max(dot(x, x) + xy + xz, dot(y, y) + xy + yz, dot(z, z) + xz + yz));
};

const reaches = new WeakMap<Bodies, Map<number, number>>();
function reachOf(mesh: Bodies, part: number): number {
  let known = reaches.get(mesh);
  if (!known) reaches.set(mesh, known = new Map());
  const found = known.get(part);
  if (found !== undefined) return found;
  const { p, f, parts, cones } = mesh;
  let radiusM = 0;
  for (let i = parts![part]!, end = parts![part + 1]!; i < end; i++) {
    const n = 3 * f[i]!;
    radiusM = Math.max(radiusM, Math.hypot(p[n]!, p[n + 1]!, p[n + 2]!));
  }
  if (cones) for (let n = 0; n < cones.length; n += 8) radiusM = Math.max(radiusM,
    Math.hypot(cones[n]!, cones[n + 1]!, cones[n + 2]!) + cones[n + 6]!,
    Math.hypot(cones[n + 3]!, cones[n + 4]!, cones[n + 5]!) + cones[n + 7]!);
  known.set(part, radiusM);
  return radiusM;
}

export function* placedShapes({ what, stuff, atM, basis, size, pieces }: SolidItemAt, bodies: Bodies): Iterable<Put> {
  for (const { name, part, rows: from = UNIT } of pieces) {
    const on = (i: number): Vec3 => scale(add(add(scale(basis[0], from[i]!), basis[1], from[4 + i]!), basis[2], from[8 + i]!), size);
    const rows: [Vec3, Vec3, Vec3] = [on(0), on(1), on(2)], r = reachOf(bodies, part) * stretch(rows);
    if (r > 0) yield { name, what, stuff, at: add(atM, on(3)), rows, r, bodies, part };
  }
}
