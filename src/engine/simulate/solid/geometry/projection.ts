import { add, clamp, dot, sub, type Vector3 } from './vec';

type Contact = (x: number, y: number, z: number, tx: number, ty: number, tz: number, inner: boolean) => void;

function projectOnCollapsedTriangle(point: Vector3, origin: Vector3, first: Vector3, second: Vector3, keep: Contact): void {
  const opposite = sub(second, first);
  const firstM2 = dot(first, first), secondM2 = dot(second, second), oppositeM2 = dot(opposite, opposite);
  let start = origin, edge = first, spanM2 = firstM2;
  if (secondM2 > spanM2) { edge = second; spanM2 = secondM2; }
  if (oppositeM2 > spanM2) {
    start = add(origin, first);
    edge = opposite;
    spanM2 = oppositeM2;
  }
  const part = spanM2 > 0 ? clamp(dot(sub(point, start), edge) / spanM2, 0, 1) : 0;
  keep(...point, ...add(start, edge, part), false);
}

// source: Ericson, Real-Time Collision Detection, 5.1.5
export function projectOnTriangleM2(t: ArrayLike<number>, o: number, x: number, y: number, z: number, keep: Contact): number | undefined {
  const ax = t[o]!, ay = t[o + 1]!, az = t[o + 2]!;
  const ux = t[o + 3]! - ax, uy = t[o + 4]! - ay, uz = t[o + 5]! - az;
  const vx = t[o + 6]! - ax, vy = t[o + 7]! - ay, vz = t[o + 8]! - az;
  const px = x - ax, py = y - ay, pz = z - az;
  const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const normalM4 = nx * nx + ny * ny + nz * nz;
  if (normalM4 === 0) {
    projectOnCollapsedTriangle([x, y, z], [ax, ay, az], [ux, uy, uz], [vx, vy, vz], keep);
    return undefined;
  }
  let s = 0, w = 0, inside = false;
  closest: {
    const d1 = ux * px + uy * py + uz * pz, d2 = vx * px + vy * py + vz * pz;
    if (d1 <= 0 && d2 <= 0) break closest;
    const uu = ux * ux + uy * uy + uz * uz, uv = ux * vx + uy * vy + uz * vz;
    const d3 = d1 - uu, d4 = d2 - uv;
    if (d3 >= 0 && d4 <= d3) { s = 1; break closest; }
    const c = d1 * d4 - d3 * d2;
    if (c <= 0 && d1 >= 0 && d3 <= 0) { s = d1 / (d1 - d3); break closest; }
    const vv = vx * vx + vy * vy + vz * vz;
    const d5 = d1 - uv, d6 = d2 - vv;
    if (d6 >= 0 && d5 <= d6) { w = 1; break closest; }
    const b = d5 * d2 - d1 * d6;
    if (b <= 0 && d2 >= 0 && d6 <= 0) { w = d2 / (d2 - d6); break closest; }
    const a = d3 * d6 - d5 * d4;
    if (a <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
      w = (d4 - d3) / (d4 - d3 + (d5 - d6));
      s = 1 - w;
      break closest;
    }
    const k = 1 / (a + b + c);
    s = b * k;
    w = c * k;
    inside = true;
  }
  keep(x, y, z, ax + ux * s + vx * w, ay + uy * s + vy * w, az + uz * s + vz * w, inside);
  if (!inside) return undefined;
  return (px * nx + py * ny + pz * nz) ** 2 / normalM4;
}
