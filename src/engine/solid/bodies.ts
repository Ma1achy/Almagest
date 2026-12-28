import type { Stuff } from '../../core/matter/types';
import type { Made } from '../../makers/records/things';
import type { Quat } from '../../core/matter/types';
import { turnBy } from '../../core/camera/stand';
import type { Turn, Vector3 } from './vec';

export type Rows = readonly number[];
export interface Faces { p: Float32Array; f: Uint32Array; parts?: Uint32Array; cones?: Float32Array }
export interface Bodies extends Faces { box: Float64Array; begin: Uint32Array; first: Uint32Array; list: Uint32Array }

export interface Solid<R = object, P = object> {
  estimateMs: number;
  keep?: string;
  of?(r: R): object | null;
  faces(q: object): Faces;
  stuff?(r: R): Stuff;
  at?(p: P, r: R): { rows: Rows; part?: number } | null }

export function facesOf({ words, index }: Made, stride: number, head = 0, solid?: (corner: number) => boolean): Faces {
  const v = new Float32Array(words.buffer, words.byteOffset, words.length), n = Math.floor((words.length - head) / stride), p = new Float32Array(3 * n);
  for (let i = 0; i < n; i++) for (let c = 0; c < 3; c++) p[3 * i + c] = v[head + stride * i + c]!;
  if (!solid) return { p, f: index };
  const f: number[] = []; for (let t = 0; t < index.length; t += 3) if (solid(index[t]!)) f.push(index[t]!, index[t + 1]!, index[t + 2]!);
  return { p, f: Uint32Array.from(f) };
}

export function turnedRows(q: Quat, size: number, at: readonly number[], mirrored = false): Rows {
  const x = turnBy(q, [size, 0, 0]), y = turnBy(q, [0, mirrored ? -size : size, 0]), z = turnBy(q, [0, 0, size]);
  return [0, 1, 2].flatMap(i => [x[i]!, y[i]!, z[i]!, at[i]!]);
}

const MOST = 96, IN = 6;
export function sorted(q: Faces): Bodies {
  const parts = q.parts ?? Uint32Array.of(0, q.f.length),
    n = parts.length - 1,
    box = new Float64Array(7 * n),
    begin = new Uint32Array(n + 1),
    firsts: Uint32Array[] = [],
    lists: Uint32Array[] = [];
  let had = 0, listed = 0;
  for (let part = 0; part < n; part++) {
    const a = parts[part]!, b = parts[part + 1]!, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
    for (let i = a; i < b; i++) for (let c = 0; c < 3; c++) { const x = q.p[3 * q.f[i]! + c]!; if (x < lo[c]!) lo[c] = x; if (x > hi[c]!) hi[c] = x; }
    if (b === a) lo.fill(0), hi.fill(0);
    const span = Math.max(hi[0]! - lo[0]!, hi[1]! - lo[1]!, hi[2]! - lo[2]!, 1e-6),
      side = span / Math.min(MOST, Math.max(1, Math.ceil(Math.sqrt((b - a) / 3 / IN)))),
      many = [0, 1, 2].map(c => Math.floor((hi[c]! - lo[c]!) / side) + 1);
    box.set([...lo, side, ...many], 7 * part);
    const cells = many[0]! * many[1]! * many[2]!, first = new Uint32Array(cells + 1);
    const each = (to: (cell: number, i: number) => void) => {
      for (let i = a; i < b; i += 3) {
        const r = [0, 1, 2].map(c => {
          const x = q.p[3 * q.f[i]! + c]!, y = q.p[3 * q.f[i + 1]! + c]!, z = q.p[3 * q.f[i + 2]! + c]!;
          return [Math.floor((Math.min(x, y, z) - lo[c]!) / side), Math.min(many[c]! - 1, Math.floor((Math.max(x, y, z) - lo[c]!) / side))];
        });
        for (let z = r[2]![0]!; z <= r[2]![1]!; z++) for (let y = r[1]![0]!; y <= r[1]![1]!; y++) for (let x = r[0]![0]!; x <= r[0]![1]!; x++) to((z * many[1]! + y) * many[0]! + x, i);
      }
    };
    each(c => { first[c + 1]!++; }); for (let c = 0; c < cells; c++) first[c + 1]! += first[c]!;
    const list = new Uint32Array(first[cells]!), at = first.slice(); each((c, i) => { list[at[c]!++] = i; });
    for (let c = 0; c <= cells; c++) first[c]! += listed;
    firsts.push(first); lists.push(list); begin[part] = had; had += cells + 1; listed += list.length;
  }
  begin[n] = had;
  const all = (l: Uint32Array[], size: number) => { const o = new Uint32Array(size); let k = 0; for (const x of l) { o.set(x, k); k += x.length; } return o; };
  return { ...q, parts, box, begin, first: all(firsts, had), list: all(lists, listed) };
}

export function crossed(b: Bodies, part: number, o: Vector3, d: Vector3): number {
  const at = 7 * part, side = b.box[at + 3]!, begin = b.begin[part]!, many = [b.box[at + 4]!, b.box[at + 5]!, b.box[at + 6]!];
  if (b.parts![part + 1]! === b.parts![part]!) return 0;
  let t0 = 0, t1 = Infinity;
  for (let c = 0; c < 3; c++) {
    const lo = b.box[at + c]! - 1e-6, hi = b.box[at + c]! + side * many[c]! + 1e-6;
    if (Math.abs(d[c]!) < 1e-12) { if (o[c]! < lo || o[c]! > hi) return 0; continue; }
    const x = (lo - o[c]!) / d[c]!, y = (hi - o[c]!) / d[c]!;
    t0 = Math.max(t0, Math.min(x, y));
    t1 = Math.min(t1, Math.max(x, y));
  }
  if (t0 > t1) return 0;
  const cell = [0, 1, 2].map(c => Math.min(many[c]! - 1, Math.max(0, Math.floor((o[c]! + d[c]! * t0 - b.box[at + c]!) / side)))),
    next = cell.map((i, c) => d[c]! > 0 ? (b.box[at + c]! + (i + 1) * side - o[c]!) / d[c]! : d[c]! < 0 ? (b.box[at + c]! + i * side - o[c]!) / d[c]! : Infinity),
    step = d.map(x => side / Math.abs(x));
  let n = 0; seen.clear();
  for (;;) {
    const c = begin + (cell[2]! * many[1]! + cell[1]!) * many[0]! + cell[0]!;
    for (let e = b.first[c]!; e < b.first[c + 1]!; e++) { const t = b.list[e]!; if (seen.has(t)) continue; seen.add(t); if (through(b, t, o, d)) n++; }
    const k = next[0]! <= next[1]! && next[0]! <= next[2]! ? 0 : next[1]! <= next[2]! ? 1 : 2; if (!(next[k]! <= t1)) return n;
    cell[k]! += d[k]! > 0 ? 1 : -1; if (cell[k]! < 0 || cell[k]! >= many[k]!) return n; next[k]! += step[k]!;
  }
}
/** Whether the half line meets a triangle (after Moeller and Trumbore 1997, our own code). An edge belongs to one side of it only. */
function through({ p, f }: Bodies, t: number, o: Vector3, d: Vector3): boolean {
  const [a, b, c] = [f[t]! * 3, f[t + 1]! * 3, f[t + 2]! * 3],
    ux = p[b]! - p[a]!,
    uy = p[b + 1]! - p[a + 1]!,
    uz = p[b + 2]! - p[a + 2]!,
    vx = p[c]! - p[a]!,
    vy = p[c + 1]! - p[a + 1]!,
    vz = p[c + 2]! - p[a + 2]!;
  const nx = d[1] * vz - d[2] * vy, ny = d[2] * vx - d[0] * vz, nz = d[0] * vy - d[1] * vx, D = ux * nx + uy * ny + uz * nz; if (Math.abs(D) < 1e-14) return false;
  const x = o[0] - p[a]!, y = o[1] - p[a + 1]!, z = o[2] - p[a + 2]!, u = (x * nx + y * ny + z * nz) / D; if (u < 0 || u >= 1) return false;
  const qx = y * uz - z * uy, qy = z * ux - x * uz, qz = x * uy - y * ux, v = (d[0] * qx + d[1] * qy + d[2] * qz) / D;
  return v >= 0 && u + v < 1 && (vx * qx + vy * qy + vz * qz) / D > 0;
}

const seen = new Set<number>();
export function backOf([x, y, z]: Turn): { q: [Vector3, Vector3, Vector3]; D: number } {
  const yz: Vector3 = [y[1] * z[2] - y[2] * z[1], y[2] * z[0] - y[0] * z[2], y[0] * z[1] - y[1] * z[0]],
    zx: Vector3 = [z[1] * x[2] - z[2] * x[1], z[2] * x[0] - z[0] * x[2], z[0] * x[1] - z[1] * x[0]],
    xy: Vector3 = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
  return { q: [yz, zx, xy], D: x[0] * yz[0] + x[1] * yz[1] + x[2] * yz[2] };
}
export function boxed(b: Bodies, part: number, rows: Turn, p: Vector3, reach: number, each: (f: Uint32Array, o: number) => void): void {
  if (b.parts![part + 1]! === b.parts![part]!) return;
  const { q, D } = backOf(rows);
  if (!D) return;
  const o = 7 * part, side = b.box[o + 3]!, from: number[] = [], to: number[] = [];
  for (let c = 0; c < 3; c++) {
    const w = q[c]!, at = (w[0] * p[0] + w[1] * p[1] + w[2] * p[2]) / D, r = reach * Math.sqrt(w[0] * w[0] + w[1] * w[1] + w[2] * w[2]) / Math.abs(D), many = b.box[o + 4 + c]!;
    from[c] = Math.max(0, Math.floor((at - r - b.box[o + c]!) / side)); to[c] = Math.min(many - 1, Math.floor((at + r - b.box[o + c]!) / side));
    if (from[c]! > to[c]!) return;
  }
  const w = b.box[o + 4]!, h = b.box[o + 5]!, begin = b.begin[part]!, one = from[0] === to[0] && from[1] === to[1] && from[2] === to[2];
  seen.clear();
  for (let k = from[2]!; k <= to[2]!; k++) for (let j = from[1]!; j <= to[1]!; j++) for (let i = from[0]!; i <= to[0]!; i++) {
    const c = begin + (k * h + j) * w + i;
    for (let e = b.first[c]!; e < b.first[c + 1]!; e++) { const t = b.list[e]!; if (!one) { if (seen.has(t)) continue; seen.add(t); } each(b.f, t); }
  }
}
