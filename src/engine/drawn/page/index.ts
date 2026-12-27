/** The processor's own pen: marks into an ink page. Twin of the drawn stage's raster. */
import { edgeOf, type Blot } from '../placement/grow';
import type { Stroke } from '../hand';

export type Rgb = readonly [number, number, number];
/** A sheet of cut-out marks: one ink value a texel, each cell with its own smaller copies. */
export interface Sheet { cellW: number; cellH: number; count: number; levels: { w: number; h: number; data: Uint8Array }[] }

/** What the paper does to a mark: ink wanted and place, giving ink left. Ink ignores it, chalk and pencil do not. */
export type Bite = (cover: number, x: number, y: number) => number;

const smooth = (a: number, b: number, x: number) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };

export class InkPage {
  /** Premultiplied colour and cover. */
  readonly ink: Float32Array;
  private readonly part: Float32Array;
  marks = 0;
  /** What is being laid just now: lines of the arms, of the dust, the mass of a core, or the owner's drawings. Only a page that writes its marks down asks (export.ts). */
  what: 'arms' | 'dust' | 'cores' | 'drawings' = 'arms';
  /** How hard the hand presses: every mark's strength is multiplied by it, and layers add up. */
  press = 1;
  constructor(readonly w: number, readonly h: number) { this.ink = new Float32Array(4 * w * h); this.part = new Float32Array(w * h); }

  /** Its size for whoever lays marks on it; a page that only writes them down has no pixels. */
  get size() { return { w: this.w, h: this.h }; }

  private put(i: number, a: number, c: Rgb) {
    a *= this.press; const p = 4 * i, k = 1 - a, q = this.ink;
    q[p] = q[p]! * k + c[0] * a; q[p + 1] = q[p + 1]! * k + c[1] * a; q[p + 2] = q[p + 2]! * k + c[2] * a; q[p + 3] = q[p + 3]! * k + a;
  }

  /** One mark from a sheet. (ax, ay), (bx, by): the cell's two sides in pixels. */
  stamp(s: Sheet, index: number, x: number, y: number, ax: number, ay: number, bx: number, by: number, c: Rgb, alpha: number, bite?: Bite, edge: readonly [number, number] = [.12, .55]) {
    const det = ax * by - bx * ay; if (Math.abs(det) < 1e-4 || alpha <= 0) return;
    const hx = (Math.abs(ax) + Math.abs(bx)) / 2 + 1, hy = (Math.abs(ay) + Math.abs(by)) / 2 + 1;
    const x0 = Math.max(0, Math.floor(x - hx)), x1 = Math.min(this.w - 1, Math.ceil(x + hx)), y0 = Math.max(0, Math.floor(y - hy)), y1 = Math.min(this.h - 1, Math.ceil(y + hy));
    if (x0 > x1 || y0 > y1) return;
    this.marks++;
    const rho = Math.max(Math.hypot(by, ay) * s.cellW, Math.hypot(bx, ax) * s.cellH) / Math.abs(det), lod = Math.min(Math.max(Math.log2(rho), 0), s.levels.length - 1);
    const l0 = Math.floor(lod), f = lod - l0, l1 = Math.min(l0 + 1, s.levels.length - 1);
    const read = (l: number, u: number, v: number) => {
      const { w, h, data } = s.levels[l]!, tx = u * w - .5, ty = v * h - .5, ix = Math.floor(tx), iy = Math.floor(ty), fx = tx - ix, fy = ty - iy, o = index * w * h;
      const t = (i: number, j: number) => i < 0 || j < 0 || i >= w || j >= h ? 0 : data[o + j * w + i]!;
      return ((t(ix, iy) * (1 - fx) + t(ix + 1, iy) * fx) * (1 - fy) + (t(ix, iy + 1) * (1 - fx) + t(ix + 1, iy + 1) * fx) * fy) / 255;
    };
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) {
      const dx = i + .5 - x, dy = j + .5 - y, u = (by * dx - bx * dy) / det + .5, v = (ax * dy - ay * dx) / det + .5;
      if (u < 0 || v < 0 || u > 1 || v > 1) continue;
      let a = smooth(edge[0], edge[1], read(l0, u, v) * (1 - f) + (f ? read(l1, u, v) * f : 0)) * alpha;
      if (a > 0 && bite) a = bite(a, i, j);
      if (a > .002) this.put(j * this.w + i, a, c);
    }
  }

  /** A grown dot: its edge is known by angle. */
  blot(b: Blot, x: number, y: number, radius: number, turn: number, c: Rgb, alpha: number, bite?: Bite) {
    const m = radius * 1.9 + 1; if (x < -m || y < -m || x > this.w + m || y > this.h + m || alpha <= 0) return; this.marks++;
    for (let j = Math.max(0, Math.floor(y - m)); j <= Math.min(this.h - 1, Math.ceil(y + m)); j++) for (let i = Math.max(0, Math.floor(x - m)); i <= Math.min(this.w - 1, Math.ceil(x + m)); i++) {
      const dx = i + .5 - x, dy = j + .5 - y, r = Math.hypot(dx, dy), e = r > .3 * radius ? edgeOf(b, Math.atan2(dy, dx) - turn) * radius : r + 1; let a = Math.min(1, Math.max(0, e - r + .5)) * Math.min(1, radius * 1.6) * alpha; if (a <= 0) continue; if (bite) a = bite(a, i, j); if (a > .002) this.put(j * this.w + i, a, c); }
  }

  /** A long scanned line laid along a path: the sheet's length along it, its height across. `width`: height of the cell in pixels at each point. */
  ribbon(s: Sheet, index: number, r: Stroke, u0: number, u1: number, c: Rgb, alpha: number, bite?: Bite, edge: readonly [number, number] = [.12, .55]) {
    if (r.n < 2 || alpha <= 0) return;
    let len = 0; for (let k = 1; k < r.n; k++) len += Math.hypot(r.x[k]! - r.x[k - 1]!, r.y[k]! - r.y[k - 1]!);
    if (len < 1) return;
    this.marks++;
    const part = this.part, W = this.w, wide = Math.max(...r.w), lod = Math.min(Math.max(Math.log2(Math.max(s.cellH / wide, 1)), 0), s.levels.length - 1), { w, h, data } = s.levels[Math.round(lod)]!, o0 = index * w * h;
    let L = W, R = -1, T = this.h, B = -1, at = 0;
    for (let k = 0; k + 1 < r.n; k++) {
      const ax = r.x[k]!, ay = r.y[k]!, dx = r.x[k + 1]! - ax, dy = r.y[k + 1]! - ay, l = Math.hypot(dx, dy) || 1e-6, m = Math.max(r.w[k]!, r.w[k + 1]!) / 2 + 1;
      const a0 = Math.max(0, Math.floor(Math.min(ax, ax + dx) - m)), a1 = Math.min(W - 1, Math.ceil(Math.max(ax, ax + dx) + m)), b0 = Math.max(0, Math.floor(Math.min(ay, ay + dy) - m)), b1 = Math.min(this.h - 1, Math.ceil(Math.max(ay, ay + dy) + m));
      L = Math.min(L, a0); R = Math.max(R, a1); T = Math.min(T, b0); B = Math.max(B, b1);
      for (let j = b0; j <= b1; j++) for (let i = a0; i <= a1; i++) {
        const px = i + .5 - ax, py = j + .5 - ay, t = (px * dx + py * dy) / (l * l); if (t < -.02 || t > 1.02) continue;
        const q = (px * -dy + py * dx) / l, half = (r.w[k]! + (r.w[k + 1]! - r.w[k]!) * t) / 2, v = q / (2 * half) + .5; if (v < .02 || v > .98) continue;
        const turns = u0 + (u1 - u0) * (at + t * l) / len, u = turns - Math.floor(turns - 1e-6), tx = Math.min(Math.max(u * w - .5, 0), w - 1.001), ty = Math.min(Math.max(v * h - .5, 0), h - 1.001), ix = Math.floor(tx), iy = Math.floor(ty), fx = tx - ix, fy = ty - iy, o = o0 + iy * w + ix;
        const g = smooth(edge[0], edge[1], ((data[o]! * (1 - fx) + data[o + 1]! * fx) * (1 - fy) + (data[o + w]! * (1 - fx) + data[o + w + 1]! * fx) * fy) / 255);
        if (g > part[j * W + i]!) part[j * W + i] = g;
      }
      at += l;
    }
    for (let j = T; j <= B; j++) for (let i = L; i <= R; i++) { const o = j * W + i; let a = part[o]!; if (!a) continue; part[o] = 0; a *= alpha; if (bite) a = bite(a, i, j); if (a > .002) this.put(o, a, c); }
  }

  /** A piece of a scanned line between four corners (the start's two sides, then the end's), two triangles as the first engine cut it. */
  quad(s: Sheet, index: number, p: readonly (readonly [number, number])[], u0: number, u1: number, c: Rgb, alpha: number, edge: readonly [number, number] = [.12, .55]) {
    const xs = p.map(q => q[0]), ys = p.map(q => q[1]), x0 = Math.max(0, Math.floor(Math.min(...xs))), x1 = Math.min(this.w - 1, Math.ceil(Math.max(...xs))), y0 = Math.max(0, Math.floor(Math.min(...ys))), y1 = Math.min(this.h - 1, Math.ceil(Math.max(...ys))); if (alpha <= 0 || x0 > x1 || y0 > y1) return; this.marks++;
    const cut = ([a, b, d]: readonly [number, number, number]) => { const [ax, ay] = p[a]!, ex = p[b]![0] - ax, ey = p[b]![1] - ay, fx = p[d]![0] - ax, fy = p[d]![1] - ay, det = ex * fy - ey * fx; return Math.abs(det) < 1e-6 ? null : (x: number, y: number): [number, number, number] | null => { const m = ((x - ax) * fy - (y - ay) * fx) / det, n = (ex * (y - ay) - ey * (x - ax)) / det; return m < 0 || n < 0 || m + n > 1 ? null : [1 - m - n, m, n]; }; }, U = [u0, u0, u1, u1], V = [.02, .98, .02, .98], parts = ([[0, 1, 2], [1, 3, 2]] as const).map(t => ({ t, of: cut(t) }));
    const long = Math.hypot(xs[2]! - xs[0]!, ys[2]! - ys[0]!), wide = Math.hypot(xs[1]! - xs[0]!, ys[1]! - ys[0]!), lod = Math.min(Math.max(Math.round(Math.log2(Math.max(Math.abs(u1 - u0) * s.cellW / Math.max(long, 1e-3), .96 * s.cellH / Math.max(wide, 1e-3), 1))), 0), s.levels.length - 1), { w, h, data } = s.levels[lod]!, o0 = index * w * h;
    for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) { let at: { t: readonly number[]; k: number[] } | undefined; for (const q of parts) { const k = q.of?.(i + .5, j + .5); if (k) { at = { t: q.t, k }; break; } } if (!at) continue;
      const mix = (v: number[]) => at!.k.reduce((n, k, m) => n + k * v[at!.t[m]!]!, 0), u = mix(U), tx = Math.min(Math.max((u - Math.floor(u)) * w - .5, 0), w - 1.001), ty = Math.min(Math.max(mix(V) * h - .5, 0), h - 1.001), ix = Math.floor(tx), iy = Math.floor(ty), fx = tx - ix, fy = ty - iy, o = o0 + iy * w + ix;
      const a = Math.min(1, smooth(edge[0], edge[1], ((data[o]! * (1 - fx) + data[o + 1]! * fx) * (1 - fy) + (data[o + w]! * (1 - fx) + data[o + w + 1]! * fx) * fy) / 255) * alpha); if (a > .002) this.put(j * this.w + i, a, c); }
  }

  /** One line of the pen. Its own crossings do not darken it: a stroke is one wet line. */
  stroke(s: Stroke, c: Rgb, alpha = 1, bite?: Bite) {
    if (s.n < 2 || alpha <= 0) return;
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9, m = 0;
    for (let i = 0; i < s.n; i++) { x0 = Math.min(x0, s.x[i]!); x1 = Math.max(x1, s.x[i]!); y0 = Math.min(y0, s.y[i]!); y1 = Math.max(y1, s.y[i]!); m = Math.max(m, s.w[i]!); }
    m = m / 2 + 1.5;
    const L = Math.max(0, Math.floor(x0 - m)), R = Math.min(this.w - 1, Math.ceil(x1 + m)), T = Math.max(0, Math.floor(y0 - m)), B = Math.min(this.h - 1, Math.ceil(y1 + m));
    if (L > R || T > B) return;
    this.marks++;
    const part = this.part, W = this.w;
    for (let k = 0; k + 1 < s.n; k++) {
      const ax = s.x[k]!, ay = s.y[k]!, dx = s.x[k + 1]! - ax, dy = s.y[k + 1]! - ay, l2 = dx * dx + dy * dy || 1e-9, wa = s.w[k]! / 2, wb = s.w[k + 1]! / 2, r = Math.max(wa, wb) + 1;
      const a0 = Math.max(L, Math.floor(Math.min(ax, ax + dx) - r)), a1 = Math.min(R, Math.ceil(Math.max(ax, ax + dx) + r)), b0 = Math.max(T, Math.floor(Math.min(ay, ay + dy) - r)), b1 = Math.min(B, Math.ceil(Math.max(ay, ay + dy) + r));
      for (let j = b0; j <= b1; j++) for (let i = a0; i <= a1; i++) {
        const px = i + .5 - ax, py = j + .5 - ay, t = Math.min(Math.max((px * dx + py * dy) / l2, 0), 1), half = wa + (wb - wa) * t;
        // A line thinner than a pixel keeps its ink by being paler, not wider.
        const thin = Math.min(2 * half, 1), v = Math.min(Math.max(Math.max(half, .5) + .5 - Math.hypot(px - t * dx, py - t * dy), 0), 1) * thin;
        if (v > part[j * W + i]!) part[j * W + i] = v;
      }
    }
    for (let j = T; j <= B; j++) for (let i = L; i <= R; i++) {
      const o = j * W + i; let a = part[o]!; if (!a) continue;
      part[o] = 0; a *= alpha; if (bite) a = bite(a, i, j);
      if (a > .002) this.put(o, a, c);
    }
  }
}
