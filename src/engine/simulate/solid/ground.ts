import type { Metres } from '../../../core/units';
import { CELLS, direction, faceOf, onFace, texelM } from '../../../core/math/cube';
import { cross, dot, flat, len, mul, sub, unit, type Vector3 } from './geometry/vec';

export interface Matter {
  what: string;
  hold: number; slide: number;
  pace?: number;
}
export const ROCK: Matter = { what: 'rock', hold: 0.9, slide: 0.6 };

export interface Relief {
  radiusM: number;
  most: Metres; least: Metres;
  heights(face: number, level: number, x0: number, y0: number, n: number): Float64Array;
  top(d: Vector3, reach: number): number;
  matter?(d: Vector3, height: number): Matter;
  water?(d: Vector3): number | undefined;
  uncertainM?(d: Vector3): number | typeof NOT_MADE;
  cellM?: number; block?: 1 | 2 | 4 | 8;
}

export const NOT_MADE = null;
const KEEP = 8192;

export class Ground {
  readonly level: number; readonly cellM: number; readonly n: number;
  readonly side: number;
  private blocks = new Map<number, Float64Array>();
  made = 0;
  constructor(readonly relief: Relief) {
    let level = 0; const want = (relief.cellM ?? 1) * 1.4142135623730951;
    while (texelM(relief.radiusM, level) > want) level++;
    let n = CELLS / 2; for (let k = 0; k < level; k++) n *= 2;
    this.level = level; this.cellM = texelM(relief.radiusM, level); this.n = 2 * n; this.side = relief.block ?? 8;
  }
  private key(face: number, a: number, b: number) { const m = this.n / this.side + 1; return (face * m + b) * m + a; }
  private block(face: number, a: number, b: number): Float64Array {
    const key = this.key(face, a, b), old = this.blocks.get(key);
    if (old) return old;
    return this.accept(face, a, b, this.relief.heights(face, this.level, a * this.side, b * this.side, this.side === 1 ? 0 : this.side));
  }
  accept(face: number, a: number, b: number, h: Float64Array): Float64Array {
    if (this.blocks.size >= KEEP) this.blocks.delete(this.blocks.keys().next().value!);
    this.blocks.set(this.key(face, a, b), h); this.made++;
    return h;
  }
  wanted(d: Vector3, reach: number): { face: number; a: number; b: number }[] {
    const seen = new Set<number>(), list: { face: number; a: number; b: number }[] = [];
    this.cells(d, reach, (face, i, j) => {
      const a = Math.floor(i / this.side), b = Math.floor(j / this.side), key = this.key(face, a, b);
      if (seen.has(key)) return; seen.add(key);
      if (!this.blocks.has(key)) list.push({ face, a, b });
    }, Math.max(this.side / 2, 1));
    return list;
  }
  node(face: number, i: number, j: number): number {
    if (this.side === 1) return this.block(face, i, j)[0]!;
    const a = Math.min(Math.floor(i / this.side), this.n / this.side - 1), b = Math.min(Math.floor(j / this.side), this.n / this.side - 1);
    return this.block(face, a, b)[(j - b * this.side) * (this.side + 1) + i - a * this.side]!;
  }
  private corner(face: number, i: number, j: number): Vector3 {
    const d = direction(face, 2 * i / this.n - 1, 2 * j / this.n - 1), r = this.relief.radiusM + this.node(face, i, j);
    return [d[0] * r, d[1] * r, d[2] * r];
  }
  private pairs = new Map<number, Float64Array>();
  forget(): void { this.blocks.clear(); this.pairs.clear(); }
  // source: cut from (1, 0) to (0, 1), as the drawn ground is (engine/render/debug-picture/sphere.ts `grid`, kinds/land/planet/land/ground/under.ts `overM`)
  private pair(face: number, i: number, j: number): Float64Array {
    const key = (face * this.n + j) * this.n + i, old = this.pairs.get(key);
    if (old) return old;
    const a = this.corner(face, i, j),
      b = this.corner(face, i + 1, j),
      c = this.corner(face, i + 1, j + 1),
      e = this.corner(face, i, j + 1),
      t = new Float64Array(20),
      sag = this.cellM * this.cellM / this.relief.radiusM;
    t.set(a, 0); t.set(b, 3); t.set(e, 6); t.set(e, 9); t.set(b, 12); t.set(c, 15);
    const A = len(a), B = len(b), C = len(c), E = len(e); t[18] = Math.min(A, B, C, E) - sag; t[19] = Math.max(A, B, C, E);
    if (this.pairs.size >= KEEP) this.pairs.delete(this.pairs.keys().next().value!);
    this.pairs.set(key, t);
    return t;
  }
  private cell(d: Vector3) {
    const { face, u, v } = faceOf(d), x = (u + 1) / 2 * this.n, y = (v + 1) / 2 * this.n;
    const i = Math.max(0, Math.min(Math.floor(x), this.n - 1)), j = Math.max(0, Math.min(Math.floor(y), this.n - 1));
    return { face, i, j, low: (x - i) + (y - j) <= 1 };
  }
  private under(d: Vector3): [Vector3, Vector3, Vector3] {
    const { face, i, j, low } = this.cell(d), t = this.pair(face, i, j), o = low ? 0 : 9;
    return [[t[o]!, t[o + 1]!, t[o + 2]!], [t[o + 3]!, t[o + 4]!, t[o + 5]!], [t[o + 6]!, t[o + 7]!, t[o + 8]!]];
  }
  height(d: Vector3): number { const [a, b, c] = this.under(d), n = cross(sub(b, a), sub(c, a)); return dot(n, a) / dot(n, d) - this.relief.radiusM; }
  faces(d: Vector3): Vector3 { const [a, b, c] = this.under(d), n = unit(cross(sub(b, a), sub(c, a))); return dot(n, d) < 0 ? mul(n, -1) : n; }
  matter(d: Vector3, h: number): Matter { return this.relief.matter?.(d, h) ?? ROCK; }

  cells(d: Vector3, reach: number, each: (face: number, i: number, j: number) => void, every = 1): void {
    const { face, u, v } = faceOf(d), n = this.n / every, R = this.relief.radiusM, l2 = 1 + u * u + v * v;
    const du = Math.ceil(reach * l2 / (R * Math.sqrt(1 + v * v)) * n / 2 * 1.02 + 0.02), dv = Math.ceil(reach * l2 / (R * Math.sqrt(1 + u * u)) * n / 2 * 1.02 + 0.02);
    const x = (u + 1) / 2 * n, y = (v + 1) / 2 * n, x0 = Math.floor(x - du), x1 = Math.floor(x + du), y0 = Math.floor(y - dv), y1 = Math.floor(y + dv);
    if (x0 >= 0 && y0 >= 0 && x1 < n && y1 < n) { for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) each(face, i * every, j * every); return; }
    const seen = new Set<number>();
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
      if (i >= 0 && j >= 0 && i < n && j < n) { const k = (face * n + j) * n + i; if (!seen.has(k)) { seen.add(k); each(face, i * every, j * every); } continue; }
      const f = faceOf(onFace(face, 2 * (i + 0.5) / n - 1, 2 * (j + 0.5) / n - 1)), a = Math.floor((f.u + 1) / 2 * n), b = Math.floor((f.v + 1) / 2 * n);
      for (let q = Math.max(b - 1, 0); q <= Math.min(b + 1, n - 1); q++) for (let p = Math.max(a - 1, 0); p <= Math.min(a + 1, n - 1); p++) {
        const k = (f.face * n + q) * n + p; if (!seen.has(k)) { seen.add(k); each(f.face, p * every, q * every); }
      }
    }
  }
  triangles(p: Vector3, reach: number, into: number[], line?: { from: Vector3; way: Vector3; wide: number }): void {
    const l = len(p), d = mul(p, 1 / l), R = this.relief.radiusM;
    if (l - reach > R + this.relief.top(d, 1.05 * reach * Math.max(R / l, 1))) return;
    const w = line && flat(line.way, d), ww = w ? dot(w, w) : 0, side = line ? line.wide + 0.75 * this.cellM : 0;
    this.cells(d, reach * 1.05 * Math.max(R / Math.max(l - reach, R / 2), 1), (face, i, j) => {
      if (line) {
        const q = flat(sub(mul(direction(face, 2 * (i + 0.5) / this.n - 1, 2 * (j + 0.5) / this.n - 1), l), line.from), d),
          t = ww > 0 ? Math.max(0, Math.min(1, dot(q, w!) / ww)) : 0,
          e = sub(q, mul(w!, t));
        if (dot(e, e) > side * side) return;
      }
      const t = this.pair(face, i, j); if (t[19]! < l - reach || t[18]! > l + reach) return;
      for (let k = 0; k < 18; k++) into.push(t[k]!);
    });
  }
}

export const off: Vector3 = [0, 0, 1];
let best = 0, bx = 0, by = 0, bz = 0, sx = 0, sy = 0, sz = 0, inner = false;
function keep(x: number, y: number, z: number, tx: number, ty: number, tz: number, inside: boolean) {
  const a = x - tx, b = y - ty, c = z - tz, d = a * a + b * b + c * c;
  if (d < best) { best = d; bx = a; by = b; bz = c; sx = x; sy = y; sz = z; inner = inside; }
}
// source: Ericson, Real-Time Collision Detection, 5.1.5
function point(t: ArrayLike<number>, o: number, x: number, y: number, z: number) {
  const ax = t[o]!, ay = t[o + 1]!, az = t[o + 2]!, ux = t[o + 3]! - ax, uy = t[o + 4]! - ay, uz = t[o + 5]! - az, vx = t[o + 6]! - ax, vy = t[o + 7]! - ay, vz = t[o + 8]! - az;
  const px = x - ax, py = y - ay, pz = z - az, d1 = ux * px + uy * py + uz * pz, d2 = vx * px + vy * py + vz * pz;
  const at = (s: number, w: number, inside: boolean) => keep(x, y, z, ax + ux * s + vx * w, ay + uy * s + vy * w, az + uz * s + vz * w, inside);
  if (d1 <= 0 && d2 <= 0) return at(0, 0, false);
  const uu = ux * ux + uy * uy + uz * uz, uv = ux * vx + uy * vy + uz * vz, vv = vx * vx + vy * vy + vz * vz, d3 = d1 - uu, d4 = d2 - uv;
  if (d3 >= 0 && d4 <= d3) return at(1, 0, false);
  const c = d1 * d4 - d3 * d2;
  if (c <= 0 && d1 >= 0 && d3 <= 0) return at(d1 / (d1 - d3), 0, false);
  const d5 = d1 - uv, d6 = d2 - vv;
  if (d6 >= 0 && d5 <= d6) return at(0, 1, false);
  const b = d5 * d2 - d1 * d6;
  if (b <= 0 && d2 >= 0 && d6 <= 0) return at(0, d2 / (d2 - d6), false);
  const a = d3 * d6 - d5 * d4;
  if (a <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) { const w = (d4 - d3) / (d4 - d3 + (d5 - d6)); return at(1 - w, w, false); }
  const k = 1 / (a + b + c);
  at(b * k, c * k, true);
}
export function pointGapSquaredM2(t: ArrayLike<number>, o: number, p: Vector3): number {
  best = Infinity;
  point(t, o, p[0], p[1], p[2]);
  if (!inner || !Number.isFinite(best)) return best;
  const side = (i: number): Vector3 => [t[o + i]! - t[o]!, t[o + i + 1]! - t[o + 1]!, t[o + i + 2]! - t[o + 2]!];
  const normal = cross(side(3), side(6));
  const delta: Vector3 = [p[0] - t[o]!, p[1] - t[o + 1]!, p[2] - t[o + 2]!];
  return dot(delta, normal) ** 2 / dot(normal, normal);
}
function edge(px: number, py: number, pz: number, ux: number, uy: number, uz: number, ax: number, ay: number, az: number, cx: number, cy: number, cz: number) {
  const vx = cx - ax,
    vy = cy - ay,
    vz = cz - az,
    rx = px - ax,
    ry = py - ay,
    rz = pz - az,
    a = ux * ux + uy * uy + uz * uz,
    e = vx * vx + vy * vy + vz * vz,
    f = vx * rx + vy * ry + vz * rz,
    c = ux * rx + uy * ry + uz * rz,
    b = ux * vx + uy * vy + uz * vz,
    D = a * e - b * b;
  let s = D > 1e-12 * a * e ? (b * f - c * e) / D : 0; s = s < 0 ? 0 : s > 1 ? 1 : s;
  let t = (b * s + f) / e;
  if (t < 0) { t = 0; s = -c / a; } else if (t > 1) { t = 1; s = (b - c) / a; }
  s = s < 0 ? 0 : s > 1 ? 1 : s;
  keep(px + ux * s, py + uy * s, pz + uz * s, ax + vx * t, ay + vy * t, az + vz * t, false);
}
export function gapTriangle(t: ArrayLike<number>, o: number, p: Vector3, up: Vector3, tall: number, sheet = false): number {
  best = Infinity;
  point(t, o, p[0], p[1], p[2]);
  if (tall > 0) {
    const ux = up[0] * tall, uy = up[1] * tall, uz = up[2] * tall;
    point(t, o, p[0] + ux, p[1] + uy, p[2] + uz);
    for (let k = 0; k < 3; k++) { const a = o + 3 * k, b = o + 3 * ((k + 1) % 3);
    edge(p[0], p[1], p[2], ux, uy, uz, t[a]!, t[a + 1]!, t[a + 2]!, t[b]!, t[b + 1]!, t[b + 2]!); }
  }
  const d = Math.sqrt(best);
  if (inner && !sheet || d < 1e-9) {
    const ax = t[o + 3]! - t[o]!, ay = t[o + 4]! - t[o + 1]!, az = t[o + 5]! - t[o + 2]!, cx = t[o + 6]! - t[o]!, cy = t[o + 7]! - t[o + 1]!, cz = t[o + 8]! - t[o + 2]!;
    let nx = ay * cz - az * cy, ny = az * cx - ax * cz, nz = ax * cy - ay * cx;
    const l = Math.sqrt(nx * nx + ny * ny + nz * nz) * (nx * sx + ny * sy + nz * sz < 0 ? -1 : 1);
    nx /= l; ny /= l; nz /= l; off[0] = nx; off[1] = ny; off[2] = nz;
    return bx * nx + by * ny + bz * nz < 0 ? -d : d;
  }
  off[0] = bx / d; off[1] = by / d; off[2] = bz / d;
  return d;
}

