import { faceOf } from '../../../../../../../src/core/math/geometry/cube';
import type { Vec3 } from '../../../../../../../src/core/physics/frames/coordinates';
import type { GroundView } from '../../../../../../../src/kinds/land/planet/land/ground/ask';
import type { Drawn } from './under';

export function tops(drawn: Map<string, Drawn>, { eye, axes: [right, down, back], focalPx, widthPx, heightPx }: GroundView, radiusM: number) {
  const out: number[] = [], from = eye.map(x => x * 1000);
  for (let y = 0; y < 63; y++) for (let x = 0; x < 100; x++) {
    const px = ((x + .5) / 100 - .5) * widthPx, py = ((y + .5) / 63 - .5) * heightPx;
    const way = [0, 1, 2].map(i => right[i]! * px + down[i]! * py - back[i]! * focalPx), l = Math.hypot(...way), u = way.map(v => v / l);
    const b = u.reduce((s, v, i) => s + v * from[i]!, 0), d = b * b - from.reduce((s, v) => s + v * v, 0) + radiusM ** 2;
    if (d < 0 || -b - Math.sqrt(d) < 0) { out.push(-1); continue; }
    const f = faceOf(from.map((e, i) => e + u[i]! * (-b - Math.sqrt(d))) as Vec3);
    let level = -1;
    for (let k = 0; k < 20; k++) if (drawn.has([f.face, k, Math.floor((f.u + 1) / 2 * 2 ** k), Math.floor((f.v + 1) / 2 * 2 ** k)].join('/'))) level = k;
    out.push(level);
  }
  return out;
}

