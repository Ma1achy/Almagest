import { hash } from '../../terrain/lava-places/noise';
import type { Hydraulics } from './hydraulics';

export type CoursePoint = readonly [eastM: number, northM: number, levelM: number, dischargeM3S: number];
type Four = [number, number, number, number];

export interface CourseNode {
  x: number; y: number; z: number; q: number;
  w: number; d: number; u: number; slope: number; k: number; s: number;
}
export interface CoursePlace { readonly s: number; readonly n: number; readonly v: CourseNode; readonly tx: number; readonly ty: number }

// source: cloud/rivers-lakes pat.rs bit, as stream_bit in kinds/land/planet/living/stream/index.wgsl.
function bit(h: number, k: number): number {
  let q = Math.imul(h ^ Math.imul(k, 0x9e3779b9), 0x85ebca6b);
  q = Math.imul(q ^ (q >>> 13), 0xc2b2ae35);
  return ((q ^ (q >>> 16)) >>> 8) / 16777216;
}

export function spaced(points: readonly CoursePoint[], gapM: number): Four[] {
  const out: Four[] = [[...points[0]!]];
  let left = gapM;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!, b = points[i]!, long = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let t = left;
    while (t <= long) {
      const f = t / long;
      out.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f, a[3] + (b[3] - a[3]) * f]);
      t += gapM;
    }
    left = t - long;
  }
  return out;
}

export function ease(points: Four[], times: number): void {
  for (let n = 0; n < times; n++) {
    const was = points.map(p => [...p] as Four);
    for (let i = 1; i < points.length - 1; i++)
      for (let k = 0; k < 4; k++) points[i]![k] = 0.25 * was[i - 1]![k]! + 0.5 * was[i]![k]! + 0.25 * was[i + 1]![k]!;
  }
}

export interface Bends { readonly line: Four[]; readonly cutOff: Four[][] }

// source: Howard and Knutson 1984, bends worn by the curvature felt upstream, as cloud/rivers-lakes course.rs.
export function bends(points: readonly CoursePoint[], widthM: number, steps: number, rate: number, free: (x: number, y: number) => number, seed: number): Bends {
  const gap = 0.6 * widthM, cutOff: Four[][] = [];
  let p = spaced(points, gap);
  for (let t = 0; t < steps; t++) {
    const m = p.length, moves: [number, number][] = Array.from({ length: m }, () => [0, 0]);
    let run = 0;
    for (let i = 1; i < m - 1; i++) {
      const a = p[i - 1]!, b = p[i]!, c = p[i + 1]!;
      const ax = b[0] - a[0], ay = b[1] - a[1], cx = c[0] - b[0], cy = c[1] - b[1];
      const la = Math.hypot(ax, ay) + 1e-6, lc = Math.hypot(cx, cy) + 1e-6;
      const k = Math.min(0.7, Math.max(-0.7, (ax * cy - ay * cx) / (la * lc) * 2 / (la + lc) * widthM));
      const keep = Math.exp(-la / (2.2 * widthM));
      run = run * keep + k * (1 - keep);
      const push = 2.5 * run - k, tx = (ax + cx) / (la + lc), ty = (ay + cy) / (la + lc);
      const end = Math.min(Math.min(i, m - 1 - i) / 10, 1), v = -rate * widthM * push * end * free(b[0], b[1]);
      const jitter = t < 3 ? 0.06 * widthM * (bit(hash(i, t, 3, seed), 1) - 0.5) : 0;
      moves[i] = [-ty * v + jitter, tx * v + jitter];
    }
    for (let i = 0; i < m; i++) { p[i]![0] += moves[i]![0]; p[i]![1] += moves[i]![1]; }
    const q: Four[] = [p[0]!];
    for (let i = 1; i < m; i++) {
      const a = q[q.length - 1]!, b = p[i]!, long = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (long > 1.7 * gap) q.push([0.5 * (a[0] + b[0]), 0.5 * (a[1] + b[1]), 0.5 * (a[2] + b[2]), 0.5 * (a[3] + b[3])]);
      if (long > 0.45 * gap || i === m - 1) q.push(b);
    }
    p = q;
    if (t % 4 === 3) cutLoops(p, widthM, cutOff);
  }
  ease(p, 3);
  return { line: spaced(p, 0.5 * widthM), cutOff };
}

function cutLoops(p: Four[], widthM: number, cutOff: Four[][]): void {
  for (let i = 0; i < p.length; i++) {
    for (let j = Math.min(i + 80, p.length - 1); j > i + 6; j--) {
      if (Math.hypot(p[i]![0] - p[j]![0], p[i]![1] - p[j]![1]) < 1.3 * widthM) {
        cutOff.push(p.slice(i, j + 1));
        p.splice(i + 1, j - i - 1);
        break;
      }
    }
  }
}

export class Course {
  readonly p: readonly CourseNode[];
  private readonly cell: number;
  private readonly x0: number;
  private readonly y0: number;
  private readonly nx: number;
  private readonly ny: number;
  private readonly grid: number[][];

  constructor(points: readonly CoursePoint[], size: (dischargeM3S: number, slope: number) => Hydraulics) {
    const n = points.length;
    let s = 0;
    const o: CourseNode[] = points.map((p, i) => {
      if (i > 0) s += Math.hypot(p[0] - points[i - 1]![0], p[1] - points[i - 1]![1]);
      return { x: p[0], y: p[1], z: p[2], q: p[3], w: 0, d: 0, u: 0, slope: 0, k: 0, s };
    });
    const r = Math.max(Math.min(4, Math.floor(n / 4)), 1);
    for (let i = 0; i < n; i++) {
      const a = Math.max(0, i - r), b = Math.min(n - 1, i + r), here = o[i]!;
      here.slope = Math.max((o[a]!.z - o[b]!.z) / Math.max(o[b]!.s - o[a]!.s, 1e-6), 2e-5);
      const flow = size(here.q, here.slope);
      here.w = flow.widthM; here.d = flow.depthM; here.u = flow.speedMS;
      if (i > 0 && i < n - 1) {
        const ex = here.x - o[i - 1]!.x, ey = here.y - o[i - 1]!.y, fx = o[i + 1]!.x - here.x, fy = o[i + 1]!.y - here.y;
        const l = Math.hypot(ex, ey), m = Math.hypot(fx, fy);
        here.k = 2 * (ex * fy - ey * fx) / Math.max(l * m * (l + m), 1e-9);
      }
    }
    for (let pass = 0; pass < 3; pass++) {
      const was = o.map(v => ({ k: v.k, d: v.d, u: v.u }));
      for (let i = 1; i < n - 1; i++)
        for (const key of ['k', 'd', 'u'] as const) o[i]![key] = 0.25 * was[i - 1]![key] + 0.5 * was[i]![key] + 0.25 * was[i + 1]![key];
    }
    let a = 1e30, b = 1e30, c = -1e30, d = -1e30, wide = 0;
    for (const v of o) { a = Math.min(a, v.x); b = Math.min(b, v.y); c = Math.max(c, v.x); d = Math.max(d, v.y); wide = Math.max(wide, v.w); }
    this.p = o;
    this.cell = Math.max(3 * wide, Math.max(c - a, d - b) / 700, 1e-3);
    this.x0 = a; this.y0 = b;
    this.nx = Math.trunc((c - a) / this.cell) + 1;
    this.ny = Math.trunc((d - b) / this.cell) + 1;
    this.grid = Array.from({ length: this.nx * this.ny }, () => []);
    for (let i = 0; i < n - 1; i++) {
      const u = o[i]!, v = o[i + 1]!, col = (x: number) => Math.trunc((x - a) / this.cell), row = (y: number) => Math.trunc((y - b) / this.cell);
      for (let j = row(Math.min(u.y, v.y)); j <= row(Math.max(u.y, v.y)); j++)
        for (let k = col(Math.min(u.x, v.x)); k <= col(Math.max(u.x, v.x)); k++) this.grid[j * this.nx + k]!.push(i);
    }
  }

  near(x: number, y: number, r: number): CoursePlace | undefined {
    const { cell, nx, ny, p } = this;
    let best = r * r, at = 0, along = 0, hit = false;
    const ci = Math.floor((x - this.x0) / cell), cj = Math.floor((y - this.y0) / cell), top = Math.ceil(r / cell) + 1;
    for (let ring = 0; ring <= top; ring++) {
      if (hit && (Math.max(ring - 1, 0) * cell) ** 2 > best) break;
      for (let j = -ring; j <= ring; j++) {
        const step = Math.abs(j) === ring ? 1 : Math.max(2 * ring, 1);
        for (let i = -ring; i <= ring; i += step) {
          const a = ci + i, b = cj + j;
          if (a < 0 || b < 0 || a >= nx || b >= ny) continue;
          for (const k of this.grid[b * nx + a]!) {
            const u = p[k]!, v = p[k + 1]!, ex = v.x - u.x, ey = v.y - u.y;
            const t = Math.min(1, Math.max(0, ((x - u.x) * ex + (y - u.y) * ey) / Math.max(ex * ex + ey * ey, 1e-12)));
            const d = (u.x + t * ex - x) ** 2 + (u.y + t * ey - y) ** 2;
            if (d < best) { best = d; at = k; along = t; hit = true; }
          }
        }
      }
    }
    if (!hit) return undefined;
    const a = p[at]!, b = p[at + 1]!, mix = (f: keyof CourseNode) => a[f] + (b[f] - a[f]) * along;
    const tangent = (i: number): [number, number] => {
      const from = p[Math.max(i - 1, 0)]!, to = p[Math.min(i + 1, p.length - 1)]!;
      const ex = to.x - from.x, ey = to.y - from.y, m = Math.max(Math.hypot(ex, ey), 1e-9);
      return [ex / m, ey / m];
    };
    const ta = tangent(at), tb = tangent(at + 1);
    let tx = ta[0] + (tb[0] - ta[0]) * along, ty = ta[1] + (tb[1] - ta[1]) * along;
    const m = Math.max(Math.hypot(tx, ty), 1e-6);
    tx /= m; ty /= m;
    const v: CourseNode = { x: mix('x'), y: mix('y'), z: mix('z'), q: mix('q'), w: mix('w'), d: mix('d'), u: mix('u'), slope: mix('slope'), k: mix('k'), s: mix('s') };
    const side = tx * (y - v.y) - ty * (x - v.x);
    return { s: v.s, n: side < 0 ? -Math.sqrt(best) : Math.sqrt(best), v, tx, ty };
  }

  get lengthM(): number { return this.p[this.p.length - 1]!.s; }

  share(x: number, y: number, footprintM: number): number {
    const far = footprintM + 0.6 * Math.min(Math.max(...this.p.map(v => v.w)), this.cell);
    const a = this.near(x, y, far);
    if (!a) return 0;
    const h = 0.5 * a.v.w, r = 0.5 * footprintM, n = Math.abs(a.n);
    return Math.min(Math.max(Math.min(h, n + r) - Math.max(-h, n - r), 0) / footprintM, 1);
  }
}
