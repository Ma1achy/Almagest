// River trees without simulation. Each level has one point per lattice cell (cells three times finer per level).
// A level-0 point drains to its lowest neighbour; a finer point drains to the nearest river of the level above,
// or to the neighbour closest to one. Distance to a river falls at every link, so trees have no loops.
// Any point can be asked for alone: links are found from a few cells around it and kept by cell key.
import { hash4, len, scale, type V3 } from './core.ts';

export interface Node { p: V3; to: V3; v: number; end: boolean }
export const RATIO = 3;

export class Rivers {
  R: number; seed: number; S0: number; ground: (d: V3) => number;
  memo = new Map<number, Node | null>(); points = new Map<number, V3 | null>(); dist = new Map<number, number>();
  constructor(R: number, seed: number, S0: number, ground: (d: V3) => number) { this.R = R; this.seed = seed; this.S0 = S0; this.ground = ground; }
  spacing(n: number) { return this.S0 / RATIO ** n; }
  key(n: number, x: number, y: number, z: number) { return (((x + 32768) * 65536 + (y + 32768)) * 65536 + (z + 32768)) * 8 + n; }

  /** The point of a cell, on the sphere; null where the cell's point is off the shell. */
  point(n: number, x: number, y: number, z: number): V3 | null {
    const k = this.key(n, x, y, z), m = this.points.get(k); if (m !== undefined) return m;
    const S = this.spacing(n), h = hash4(x, y, z, this.seed + n * 101);
    const q: V3 = [(x + 0.15 + 0.7 * (h & 1023) / 1023) * S, (y + 0.15 + 0.7 * ((h >>> 10) & 1023) / 1023) * S, (z + 0.15 + 0.7 * ((h >>> 20) & 1023) / 1023) * S];
    const r = len(q), out = Math.abs(r - this.R) < S / 2 ? scale(q, this.R / r) : null;
    if (this.points.size > 400000) this.points.clear();
    this.points.set(k, out); return out;
  }
  /** Height to flow down at level 0; distance to the coarser rivers below that. */
  cost(n: number, k: number, p: V3): number {
    const m = this.dist.get(k); if (m !== undefined) return m;
    const v = n === 0 ? this.ground(scale(p, 1 / this.R)) : this.nearest(n - 1, p).d;
    if (this.dist.size > 400000) this.dist.clear();
    this.dist.set(k, v); return v;
  }
  node(n: number, x: number, y: number, z: number): Node | null {
    const k = this.key(n, x, y, z), m = this.memo.get(k); if (m !== undefined) return m;
    const p = this.point(n, x, y, z); let out: Node | null = null;
    if (p) {
      const v = this.cost(n, k, p), S = this.spacing(n);
      let best = v, to = p, end = true;
      if (n > 0 && v < 1.1 * S) { to = this.nearest(n - 1, p).at; end = false; }
      else if (n > 0 || v > 0) for (let c = -1; c <= 1; c++) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
        if (!a && !b && !c) continue;
        const q = this.point(n, x + a, y + b, z + c); if (!q) continue;
        const w = this.cost(n, this.key(n, x + a, y + b, z + c), q);
        if (w < best) { best = w; to = q; end = false; }
      }
      out = { p, to, v, end };
    }
    if (this.memo.size > 400000) this.memo.clear();
    this.memo.set(k, out); return out;
  }
  /** Nearest point on level n or any coarser level. */
  nearest(n: number, p: V3): { d: number; at: V3 } {
    let d = 1e30, at: V3 = p;
    for (let l = n; l >= 0; l--) {
      for (const s of this.near(l, p, 0)) { const r = toSegment(p, s); if (r < d) { d = r; at = [hit[0], hit[1], hit[2]]; } }
    }
    return { d, at };
  }
  /** Links of one level that can matter within rad of p. */
  near(n: number, p: V3, rad: number): Node[] {
    const S = this.spacing(n), out: Node[] = [], q = rad + S;
    for (let z = Math.floor((p[2] - q) / S); z <= Math.floor((p[2] + q) / S); z++) for (let y = Math.floor((p[1] - q) / S); y <= Math.floor((p[1] + q) / S); y++) for (let x = Math.floor((p[0] - q) / S); x <= Math.floor((p[0] + q) / S); x++) {
      const s = this.node(n, x, y, z); if (s && !s.end) out.push(s);
    }
    return out;
  }
}
const hit: V3 = [0, 0, 0];
export function toSegment(p: V3, s: Node): number {
  const ax = s.p[0], ay = s.p[1], az = s.p[2], bx = s.to[0] - ax, by = s.to[1] - ay, bz = s.to[2] - az, px = p[0] - ax, py = p[1] - ay, pz = p[2] - az;
  const l = bx * bx + by * by + bz * bz, t = l > 0 ? Math.min(1, Math.max(0, (px * bx + py * by + pz * bz) / l)) : 0;
  hit[0] = ax + bx * t; hit[1] = ay + by * t; hit[2] = az + bz * t;
  return Math.hypot(p[0] - hit[0], p[1] - hit[1], p[2] - hit[2]);
}
