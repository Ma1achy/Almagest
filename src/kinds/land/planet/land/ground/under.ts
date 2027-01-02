import type { PageName, PageTable } from '../page/table';
import { axisOf } from '../../../../../core/math/geometry/cube';
import type { Vec3 } from '../../../../../core/physics/frames/coordinates';
import type { FlatScene } from '../../../../../engine/render/debug-picture/scene';

import { GROUND_SIDE as SIDE } from '../../../../../engine/render/debug-picture/surface/sphere';
export { SIDE };
// source: a sixteenth of a texel keeps the two apart in the depth buffer where the ground is level and the patch so small that its chords do not hang under the finer ones
const APART = 1 / 16;
const MIN_KEEP = 1e-6;
const ALL = 15;

const radius = (p: Vec3) => Math.hypot(p[0], p[1], p[2]);

function projectedRadii(face: number, coarse: readonly Vec3[], fine: readonly Vec3[], q: number,
  each: (point: Vec3, ratio: number) => void): void {
  const axis = axisOf(face), row = SIDE + 1, one = (i: number) => 1 / Math.abs(coarse[i]![axis]!);
  for (let y = 0, n = 0; y <= SIDE; y++) for (let x = 0; x <= SIDE; x++, n++) {
    const u = SIDE / 2 * (q & 1) + x / 2, v = SIDE / 2 * (q >> 1) + y / 2;
    const i = Math.min(Math.floor(u), SIDE - 1), j = Math.min(Math.floor(v), SIDE - 1), a = j * row + i, fu = u - i, fv = v - j;
    const inverse = fu + fv <= 1
      ? (1 - fu - fv) * one(a) + fu * one(a + 1) + fv * one(a + row)
      : (fu + fv - 1) * one(a + row + 1) + (1 - fu) * one(a + row) + (1 - fv) * one(a + 1);
    const point = fine[n]!;
    each(point, Math.abs(point[axis]!) * inverse);
  }
}

function fitRatio(face: number, coarse: readonly Vec3[], fine: readonly Vec3[], q: number): number {
  let least = 1;
  projectedRadii(face, coarse, fine, q, (_, ratio) => {
    if (ratio < least) least = ratio;
  });
  return Math.max(MIN_KEEP, least);
}

export class Underlay {
  private readonly ratio: Float64Array;
  private readonly coarseMinR: Float64Array;
  private readonly coarseMaxR: Float64Array;
  private readonly keep: Float64Array;
  private readonly minR: Float64Array;
  private readonly maxR: Float64Array;
  private readonly sunkM: Float64Array;
  readonly lowerM: Float64Array;
  readonly covered: Uint8Array;
  private readonly lowered: ({ of: readonly Vec3[]; keep: number; points: Vec3[] } | undefined)[] = [];
  constructor(slots: number) {
    this.ratio = new Float64Array(slots).fill(1);
    this.coarseMinR = new Float64Array(slots).fill(Infinity);
    this.coarseMaxR = new Float64Array(slots);
    this.keep = new Float64Array(slots).fill(1);
    this.minR = new Float64Array(slots).fill(Infinity);
    this.maxR = new Float64Array(slots);
    this.sunkM = new Float64Array(slots);
    this.lowerM = new Float64Array(slots);
    this.covered = new Uint8Array(slots);
  }

  set(slot: number, face: number, i: number, j: number, points: readonly Vec3[], coarse?: readonly Vec3[], sunkM = 0) {
    if (!coarse) return;
    this.ratio[slot] = fitRatio(face, coarse, points, (i & 1) + 2 * (j & 1));
    let low = Infinity, high = 0;
    for (const p of coarse) {
      const r = radius(p);
      if (r < low) low = r;
      if (r > high) high = r;
    }
    this.sunkM[slot] = sunkM;
    this.coarseMinR[slot] = low;
    this.coarseMaxR[slot] = high;
  }

  begin(slots: Iterable<number>) {
    for (const slot of slots) {
      this.keep[slot] = 1;
      this.minR[slot] = Infinity;
      this.maxR[slot] = 0;
      this.lowerM[slot] = 0;
      this.covered[slot] = 0;
    }
  }

  cover(pages: readonly { slot: number }[], above: (slot: number) => number, quarterOf: (slot: number) => number) {
    this.begin(pages.map(({ slot }) => slot));
    for (const { slot } of pages) { const up = above(slot); if (up >= 0) this.covered[up]! |= 1 << quarterOf(slot); }
  }

  draw(slot: number, up: number, i: number, j: number, texelM: number) {
    let keep = 1;
    if (this.covered[slot]) {
      const minRadius = this.minR[slot]!;
      const sep = Number.isFinite(minRadius) && minRadius > 0 ? APART * texelM / minRadius : 0;
      keep = Math.max(MIN_KEEP, Math.min(1, this.keep[slot]! - sep));
    }
    this.keep[slot] = keep;
    this.lowerM[slot] = this.covered[slot] === ALL ? (1 - keep) * this.maxR[slot]! : 0;
    if (up < 0) return;
    this.covered[up]! |= 1 << (i & 1) + 2 * (j & 1);
    if (this.coarseMinR[slot]! < this.minR[up]!) this.minR[up] = this.coarseMinR[slot]!;
    if (this.coarseMaxR[slot]! > this.maxR[up]!) this.maxR[up] = this.coarseMaxR[slot]!;
    const bound = (1 - 1e-9) * keep * this.ratio[slot]! - this.sunkM[slot]! / this.coarseMinR[slot]!;
    if (bound < this.keep[up]!) this.keep[up] = Math.max(MIN_KEEP, bound);
  }

  mesh(slot: number, points: Vec3[]): Vec3[] {
    const keep = this.covered[slot] === ALL ? this.keep[slot]! : 1;
    if (keep >= 1) return points;
    const had = this.lowered[slot];
    if (had && had.of === points && had.keep === keep) return had.points;
    const out = points.map((p): Vec3 => [p[0] * keep, p[1] * keep, p[2] * keep]);
    this.lowered[slot] = { of: points, keep, points: out };
    return out;
  }
}

const row = (from: number, step: number) => Array.from({ length: SIDE + 1 }, (_, k) => from + k * step);
const borders = [row(0, SIDE + 1), row(SIDE, SIDE + 1), row(0, 1), row(SIDE * (SIDE + 1), 1)];

export function openEdges(table: PageTable, shown: (slot: number) => boolean, name: PageName, points: Vec3[], mesh: (slot: number) => Vec3[]) {
  let mask = 0;
  const last = 2 ** name.level - 1;
  for (let side = 0; side < borders.length; side++) {
    const axis = side < 2 ? 'i' : 'j';
    const index = name[axis] + (side % 2 ? 1 : -1);
    const other = index < 0 || index > last ? -1 : table.find({ ...name, [axis]: index });
    if (other >= 0 && shown(other)) {
      const next = mesh(other), opposite = borders[side ^ 1]!;
      if (borders[side]!.every((at, k) => {
        const a = points[at]!, b = next[opposite[k]!]!;
        return a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
      })) continue;
    }
    mask |= 1 << side;
  }
  return mask;
}

export function walls(out: FlatScene, frame: number, { face, i, j }: PageName, mask: number,
  points: Vec3[], parent: Vec3[] | undefined, footM: number, colour: number) {
  const foot: Vec3[] = [];
  const lower = (p: Vec3, ratio: number) => foot.push([p[0] / ratio, p[1] / ratio, p[2] / ratio]);
  if (!mask) foot.push(...points);
  else if (parent) projectedRadii(face, parent, points, (i & 1) + 2 * (j & 1), (p, ratio) => lower(p, Math.max(1, ratio)));
  else for (const p of points) lower(p, Math.max(1, radius(p) / footM));
  for (let side = 0; side < borders.length; side++) {
    const edge = borders[side]!, open = mask & 1 << side;
    // source: OURS, a side that is shut has its corners all the same, in one point, so that every page is as long as every other
    if (!open) { for (let k = 2; k < 2 * edge.length; k++) out.triangle(frame, points[0]!, points[0]!, points[0]!, colour); continue; }
    for (let k = 1; k < edge.length; k++) {
      const a = edge[k - 1]!, b = edge[k]!;
      out.triangle(frame, points[a]!, points[b]!, foot[a]!, colour);
      out.triangle(frame, foot[a]!, points[b]!, foot[b]!, colour);
    }
  }
}
