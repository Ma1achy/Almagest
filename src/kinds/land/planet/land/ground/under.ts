import { axisOf } from '../../../../../core/math/geometry/cube';
import type { Vec3 } from '../../../../../core/physics/frames/coordinates';
import type { FlatScene } from '../../../../../engine/render/debug-picture/scene';

import { GROUND_SIDE as SIDE } from '../../../../../engine/render/debug-picture/sphere';
export { SIDE };
// source: a sixteenth of a texel keeps the two apart in the depth buffer where the ground is level and the patch so small that its chords do not hang under the finer ones
const APART = 1 / 16;

const radius = (p: Vec3) => Math.hypot(p[0], p[1], p[2]);

export function overM(face: number, coarse: readonly Vec3[], fine: readonly Vec3[], q: number): number {
  const axis = axisOf(face), row = SIDE + 1, one = (i: number) => 1 / Math.abs(coarse[i]![axis]!);
  let most = -Infinity;
  for (let y = 0, n = 0; y <= SIDE; y++) for (let x = 0; x <= SIDE; x++, n++) {
    const u = SIDE / 2 * (q & 1) + x / 2, v = SIDE / 2 * (q >> 1) + y / 2;
    const i = Math.min(Math.floor(u), SIDE - 1), j = Math.min(Math.floor(v), SIDE - 1), a = j * row + i, fu = u - i, fv = v - j;
    const inverse = fu + fv <= 1
      ? (1 - fu - fv) * one(a) + fu * one(a + 1) + fv * one(a + row)
      : (fu + fv - 1) * one(a + row + 1) + (1 - fu) * one(a + row) + (1 - fv) * one(a + 1);
    const p = fine[n]!;
    most = Math.max(most, radius(p) * (1 / (Math.abs(p[axis]!) * inverse) - 1));
  }
  return most;
}

export class Underlay {
  private readonly over: Float64Array; private readonly slant: Float64Array;
  private readonly needM: Float64Array; readonly lowerM: Float64Array;
  readonly covered: Uint8Array;
  private readonly lowered: ({ of: readonly Vec3[]; lowerM: number; points: Vec3[] } | undefined)[] = [];
  constructor(slots: number) {
    this.over = new Float64Array(slots); this.slant = new Float64Array(slots); this.needM = new Float64Array(slots); this.lowerM = new Float64Array(slots);
    this.covered = new Uint8Array(slots);
  }

  set(slot: number, face: number, i: number, j: number, points: readonly Vec3[], coarse?: readonly Vec3[]) {
    if (!coarse) return;
    this.over[slot] = overM(face, coarse, points, (i & 1) + 2 * (j & 1));
    let high = 0, low = Infinity;
    for (const p of coarse) high = Math.max(high, radius(p));
    for (const p of points) low = Math.min(low, radius(p));
    // source: lowering corners by L lowers a point of the triangle by at least L times its distance from the middle over the corners' farthest
    this.slant[slot] = 1.001 * high / low;
  }

  begin(slots: Iterable<number>) {
    for (const slot of slots) { this.needM[slot] = 0; this.covered[slot] = 0; }
  }

  draw(slot: number, up: number, i: number, j: number, texelM: number) {
    const lowerM = this.lowerM[slot] = this.covered[slot] ? this.needM[slot]! + APART * texelM : 0;
    if (up < 0) return;
    this.covered[up]! |= 1 << (i & 1) + 2 * (j & 1);
    this.needM[up] = Math.max(this.needM[up]!, this.slant[slot]! * (this.over[slot]! + lowerM));
  }

  mesh(slot: number, points: Vec3[]): Vec3[] {
    const lowerM = this.lowerM[slot]!;
    if (!lowerM) return points;
    const had = this.lowered[slot];
    if (had && had.of === points && had.lowerM === lowerM) return had.points;
    const out = points.map((p): Vec3 => {
      const k = 1 - lowerM / radius(p);
      return [p[0] * k, p[1] * k, p[2] * k];
    });
    this.lowered[slot] = { of: points, lowerM, points: out };
    return out;
  }
}

export function cubeEdges(level: number, i: number, j: number): number[][] {
  const last = 2 ** level - 1, row = (from: number, step: number) => Array.from({ length: SIDE + 1 }, (_, k) => from + k * step);
  return [...i === 0 ? [row(0, SIDE + 1)] : [], ...i === last ? [row(SIDE, SIDE + 1)] : [], ...j === 0 ? [row(0, 1)] : [], ...j === last ? [row(SIDE * (SIDE + 1), 1)] : []];
}

export function wall(out: FlatScene, frame: number, edge: readonly Vec3[], footM: number, colour: number) {
  const foot = edge.map((p): Vec3 => { const k = Math.min(1, footM / radius(p)); return [p[0] * k, p[1] * k, p[2] * k]; });
  for (let k = 1; k < edge.length; k++) {
    out.triangle(frame, edge[k - 1]!, edge[k]!, foot[k - 1]!, colour);
    out.triangle(frame, foot[k - 1]!, edge[k]!, foot[k]!, colour);
  }
}
