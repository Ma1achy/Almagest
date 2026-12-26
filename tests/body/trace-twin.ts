/**
 * The ray of kinds/planet/land/shaders/land.wgsl (land_hit) on the processor, in double precision, on the pages of a real store, against an even march of small steps
 * over the same drawn ground. The shader's constants are read from its own text.
 */
import landWgsl from '../../src/kinds/planet/land/shaders/land.wgsl?raw';
import { STORE, faceOf } from '../../src/core/cube';
import type { LandStore } from '../../src/kinds/planet/land/store';
import type { Page } from '../../src/kinds/planet/land/page';
import type { PageName } from '../../src/kinds/planet/land/table';
import type { V3 } from '../../src/core/sunlight';

const constant = (name: string) => { const m = new RegExp(`const ${name} = ([0-9.]+)u?;`).exec(landWgsl); if (!m) throw Error(`no ${name} in land.wgsl`); return Number(m[1]); };
const UNDER = constant('LAND_UNDER');
/** Of a ray: its steps at most, and those before they grow. A test may try others. */
export const LIMITS = { steps: constant('LAND_STEPS'), even: constant('LAND_EVEN') };
/** `single`: heights along the ray in 32 bits, every step of the sum, as the card has them. */
export const NUMBERS = { single: false };
export const named = (n: PageName) => `${n.ball}/${n.face}/${n.level}/${n.i}/${n.j}`;

interface Place { face: number; u: number; v: number; front: number }
interface Spot { slot: number; level: number; x: number; y: number; page: Page }
export interface Hit { cover: number; far: number; steps: number; lookups: number }
/** What a fine march finds: where the ground is first `deep` pixels over the ray, where the ray comes out of it again, and how near it passes at least, px (below 0: under ground). */
export interface Truth { at: number; out: number; gap: number }

export class DrawnGround {
  private readonly head: Float32Array;
  /** Searches of the page table so far. */
  lookups = 0;
  reads = 0;
  reused = 0;
  iterations = 0;
  constructor(private readonly store: LandStore, private readonly pages: ReadonlyMap<string, Page>, readonly R: number, readonly top: number,
    readonly pixel: number, readonly texel: number, readonly levels: number) { this.head = (store as unknown as { head: Float32Array }).head; }

  private place(p: V3): Place { const { face, u, v } = faceOf(p), l = Math.hypot(...p); return { face, u, v, front: Math.max(...p.map(Math.abs)) / l }; }
  private spot(f: Place, wanted: number): Spot {
    for (let level = Math.min(wanted, this.levels); ; level--) {
      const n = 2 ** level, a = (f.u + 1) / 2 * n, b = (f.v + 1) / 2 * n, i = Math.min(Math.max(Math.floor(a), 0), n - 1), j = Math.min(Math.max(Math.floor(b), 0), n - 1), name = { ball: 0, face: f.face, level, i, j }, slot = this.store.table.find(name);
      this.lookups++;
      if (slot < 0) { if (!level) throw Error('a face is missing'); continue; }
      return { slot, level, x: Math.min(Math.max(a - i, 0), 1) * 64, y: Math.min(Math.max(b - j, 0), 1) * 64, page: this.pages.get(named(name))! };
    }
  }
  private shown(s: Spot) { return s.level ? this.store.table.shown(s.slot) : 1; }
  private read({ page, x, y }: Spot): number {
    this.reads++;
    const a = Math.min(Math.floor(x), 63), b = Math.min(Math.floor(y), 63), s = x - a, t = y - b, h = (i: number, j: number) => page.height[2 * ((j + 1) * STORE + i + 1)]!;
    return (page.midM + (h(a, b) * (1 - s) + h(a + 1, b) * s) * (1 - t) + (h(a, b + 1) * (1 - s) + h(a + 1, b + 1) * s) * t) / 1e3;
  }
  private heightOn(f: Place, level: number, known?: Spot): number {
    if (known) this.reused++;
    let s = known ?? this.spot(f, level), h = 0, left = 1;
    for (let k = 0; k < UNDER; k++) {
      const part = left * (k === UNDER - 1 ? 1 : this.shown(s));
      if (part > 0) h += part * this.read(s);
      left -= part;
      if (left <= 0) break;
      s = this.spot(f, s.level - 1);
    }
    return h;
  }
  private levelOf(width: number, front: number) { return Math.min(Math.max(Math.log2(this.R * front ** 1.5 / (32 * Math.max(width, 1e-9))), 0), this.levels); }
  private landH(f: Place, level: number, at?: number, known?: Spot) {
    const l = Math.floor(level), t = level - l;
    const h = this.heightOn(f, l, at === l ? known : undefined);
    return t < 0.02 ? h : h + (this.heightOn(f, l + 1, at === l + 1 ? known : undefined) - h) * t;
  }

  /** The ray from `eye` (km from the middle, on the ground's axes) along the unit vector `d`. */
  private ray(eye: V3, d: V3) {
    const R = this.R, b = 2 * (eye[0] * d[0] + eye[1] * d[1] + eye[2] * d[2]), power = eye[0] ** 2 + eye[1] ** 2 + eye[2] ** 2 - R * R, lowest = -b / 2;
    const at = (v: number) => eye.map((x, k) => x + d[k]! * v) as V3, height = (v: number) => {
      if (NUMBERS.single) { const f = Math.fround, w = f(v), r = f(R), e = f(f(power) + f(w * f(f(b) + w))); return f(e / f(f(Math.sqrt(f(f(r * r) + e))) + r)); }
      const e = power + v * (b + v); return e / (Math.sqrt(R * R + e) + R); };
    const cross = (h: number, side: number, none: number) => { const e = b * b / 4 - power + h * (2 * R + h); return e < 0 ? none : lowest + side * Math.sqrt(e); };
    const top = Math.max(this.top, Math.max(lowest, 0) * this.pixel);
    return { at, height, cross, lowest, first: Math.max(cross(top, -1, 0), 0), last: cross(top, 1, -1e30) };
  }

  /** An even march of `share` of a pixel a step. */
  truth(eye: V3, d: V3, deep = 3, share = 0.7): Truth {
    const q = this.ray(eye, d), out: Truth = { at: Infinity, out: Infinity, gap: Infinity };
    for (let v = q.first; v <= q.last; v += Math.max(share * v * this.pixel, 2e-6)) {
      const f = this.place(q.at(v)), px = Math.max(v * this.pixel, 1e-7), gap = (q.height(v) - this.landH(f, this.levelOf(this.texel * px, f.front))) / px;
      out.gap = Math.min(out.gap, gap);
      if (gap < -deep && out.at === Infinity) out.at = v;
      if (out.at < Infinity && gap > 0) { out.out = v; break; }
    }
    return out;
  }

  /** Drawn height at a place seen from `far` km: what the shader shows there, and the level of the page it comes from less the level it wants. */
  drawn(p: V3, far: number): { h: number; short: number; px: number } {
    const f = this.place(p), px = Math.max(far * this.pixel, 1e-7), level = this.levelOf(this.texel * px, f.front);
    return { h: this.landH(f, level), short: Math.floor(level) - this.spot(f, Math.floor(level)).level, px };
  }

  hit(eye: V3, d: V3): Hit {
    const q = this.ray(eye, d), began = this.lookups;
    if (q.last <= 0) return { cover: 0, far: Infinity, steps: 0, lookups: 0 };
    let v = q.first, pageLevel = 0, before: [number, number] = [v, 0], found = false, far = Infinity, close = 1e9, deep = 0, i = 0;
    const onto = (on: number) => { v = v < q.lowest && on > q.lowest ? q.lowest : on; };
    for (; i < LIMITS.steps && v <= q.last; i++) {
      this.iterations++;
      const longer = 2 ** (Math.max(i - LIMITS.even, 0) / 16), a = q.height(v), f = this.place(q.at(v)), px = Math.max(v * this.pixel, 1e-7);
      const level = this.levelOf(this.texel * px, f.front), s = this.spot(f, pageLevel);
      const high = this.head[16 * s.slot + 2]!, steep = this.head[16 * s.slot + 3]!, end = v + this.pageEnd(f, s, this.R + a, d) + 0.25 * px;
      if (a > high + px) {
        const down = q.cross(high + 0.99 * px, -1, 1e30);
        const there = down <= v && v < q.lowest;
        onto(Math.max(there ? v : down > v ? Math.min(end, down) : end, v + 0.25 * longer * px));
        pageLevel = Math.max(pageLevel - 1, 0);
        continue;
      }
      if (pageLevel < Math.min(Math.floor(level) + 1, this.levels)) { pageLevel++; continue; }
      const h = this.landH(f, level, pageLevel, s), gap = a - h;
      if (!found && gap / px < close) { close = gap / px; far = v; }
      if (gap < 0) {
        if (!found) {
          found = true;
          let y = before[1] > 0 ? before[0] + (v - before[0]) * before[1] / (before[1] - gap) : v;
          const down = q.cross(this.landH(this.place(q.at(y)), level), -1, 1e30);
          if (down > before[0] && down < v) y = down;
          far = y;
        }
        deep = Math.max(deep, -gap / px);
        if (deep >= 0.5) break;
      }
      before = [v, gap];
      const falls = Math.max(-(v - q.lowest) / (this.R + a), 0);
      onto(Math.min(v + Math.max(Math.abs(gap) / (steep + falls + 1e-6), (found ? 1 : 0.5) * longer * px), Math.max(end, v + 0.25 * longer * px)));
    }
    if (!found && i >= LIMITS.steps && v <= q.last) {
      const px = Math.max(v * this.pixel, 1e-7), f = this.place(q.at(v)), h = this.landH(f, this.levelOf(this.texel * px, f.front)), down = q.cross(h, -1, 1e30);
      found = true; deep = 0.5; far = Math.max(down < 1e30 ? down : q.lowest, v);
    }
    return { cover: Math.min(Math.max(found ? 0.5 + deep : 0.5 - close, 0), 1), far, steps: i, lookups: this.lookups - began };
  }
  private pageEnd(f: Place, s: Spot, r: number, d: V3): number {
    const a = f.face >> 1, way = f.face & 1 ? -1 : 1, du = d[(a + 1) % 3]!, dv = d[(a + 2) % 3]!, dw = way * d[a]!, wide = 2 / 2 ** s.level, k = f.front * r * wide;
    let end = 1e30;
    for (const [at, speed, side] of [[f.u, du, s.x / 64], [f.v, dv, s.y / 64]] as const) {
      const ahead = speed - (at + (1 - side) * wide) * dw, behind = (at - side * wide) * dw - speed;
      if (ahead > 1e-12) end = Math.min(end, (1 - side) * k / ahead);
      if (behind > 1e-12) end = Math.min(end, side * k / behind);
    }
    return end;
  }
}
