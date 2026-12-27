/**
 * Small living things as records (small_life.py of cloud/inner-zoom, line by line): a kind names a maker and its ranges; the seed fills them in; the place decides which kinds
 * and how many. Makers add thickness and pigment to a View (scope.ts). Sizes in um.
 */
import { cells, fbm, latticeNoise, soft, u01 } from '../noise';
import { clip, interp } from '../numpy';
import { CYAN, DUST, GOLD, GREEN, RED, ball, rod, type RGB, type Seat, type View } from '../view/scope';

const { sin, cos, sqrt, exp, abs, floor, min, max, hypot, round, atan2, PI } = Math;
const bell = (x: number) => exp(-x * x), on = (b: boolean) => b ? 1 : 0, trunc = Math.trunc;
type Maker = 'centric' | 'pennate' | 'chain' | 'horned' | 'armoured' | 'ciliate' | 'whip' | 'desmid' | 'thread' | 'colony' | 'plate' | 'beads' | 'rod' | 'copepod';
export interface LifeKind { size: readonly [number, number]; /** How many in a microlitre, by place. */ sea: number; pond: number; pig: RGB | null }
export const KINDS: Readonly<Record<Maker, LifeKind>> = {
  centric: { size: [40, 110], sea: 0.010, pond: 0.004, pig: GOLD }, pennate: { size: [35, 120], sea: 0.02, pond: 0.05, pig: GOLD }, chain: { size: [12, 22], sea: 0.02, pond: 0, pig: GOLD },
  horned: { size: [90, 160], sea: 0.008, pond: 0.001, pig: GOLD }, armoured: { size: [25, 45], sea: 0.03, pond: 0.006, pig: GOLD }, ciliate: { size: [45, 170], sea: 0.006, pond: 0.02, pig: null },
  whip: { size: [5, 14], sea: 0.6, pond: 1, pig: GREEN }, desmid: { size: [70, 260], sea: 0, pond: 0.012, pig: GREEN }, thread: { size: [24, 34], sea: 0, pond: 0.006, pig: GREEN },
  colony: { size: [120, 260], sea: 0, pond: 0.004, pig: GREEN }, plate: { size: [40, 90], sea: 0, pond: 0.012, pig: GREEN }, beads: { size: [4, 6], sea: 0.004, pond: 0.015, pig: CYAN },
  rod: { size: [1.2, 3.2], sea: 800, pond: 2500, pig: null }, copepod: { size: [900, 1500], sea: 0.0004, pond: 0.0003, pig: RED },
};
export type LifeId = Maker;
/** np.round: halves go to the even one. */
const even = (x: number) => { const r = round(x); return abs(x % 1) === 0.5 && r % 2 ? r - 1 : r; };
const floorMod = (a: number, b: number) => ((a % b) + b) % b;
/** A horn that starts at x0, y0, runs away from the middle and curves; tapers to a point. */
function horn(X: number, Y: number, x0: number, y0: number, bend: number, L: number, r: number): number {
  const u = (x0 > 0 ? 1 : -1) * (X - x0), v = Y - y0 - bend * max(u, 0) * 0.55, w = r * clip(1 - u / L, 0.12, 1), q = w * w - v * v;
  return q > 0 && u > -r && u < L ? 2 * sqrt(q) : 0;
}

export class Things {
  /** How far the whips have beaten, radians. */ beat = 0;
  constructor(readonly v: View, readonly seed = 1) {}
  private r(...w: number[]): number { return u01(this.seed, ...w); }
  put(kind: Maker, x: number, y: number, a: number, size?: number | null, z = 0, k = 0): void {
    const K = KINDS[kind], [lo, hi] = K.size; this[kind](x, y, a, size || lo + (hi - lo) * this.r(k, 90), z, k, K.pig);
  }
  /** Chloroplasts or grains: n eggs of radius about R at seeded places for which inside(x, y) holds. X, Y: the thing's own axes. */
  private dots(w: Seat, inside: (u: number, v: number) => boolean, n: number, reach: readonly [number, number], R: number, pig: RGB | null, k: number, amount = 0.33): void {
    const { v } = this;
    for (let i = 1, got = 0; got < n && i <= n * 6; i++) {
      const px = (this.r(k, i, 1) * 2 - 1) * reach[0], py = (this.r(k, i, 2) * 2 - 1) * reach[1];
      if (!inside(px, py)) continue;
      got++;
      const q = R * (0.7 + 0.6 * this.r(k, i, 3)), a = 3.14 * this.r(k, i, 4), ca = cos(a), sa = sin(a);
      this.close(w, px, py, q * 1.31, (X, Y, o) => { const dx = X - px, dy = Y - py; if (dx * dx + dy * dy < q * q * 1.7) v.add(w.k, o, 0.045, ball(dx * ca + dy * sa, dy * ca - dx * sa, q * 1.2, q * 0.8), pig, amount, pig ? 0 : 0.03); });
    }
  }
  /** The pixels of a seat within `r` of a place on the thing's axes: what is drawn there is nothing outside. */
  private close(w: Seat, px: number, py: number, r: number, f: (X: number, Y: number, i: number) => void): void {
    const p = this.v.px, cx = w.cx + (px * w.c - py * w.s) / p, cy = w.cy - (px * w.s + py * w.c) / p, R = r / p + 1;
    this.v.each({ ...w, x0: max(w.x0, floor(cx - R)), x1: min(w.x1, floor(cx + R) + 2), y0: max(w.y0, floor(cy - R)), y1: min(w.y1, floor(cy + R) + 2) }, f);
  }
  private centric(x: number, y: number, a: number, d: number, z: number, k: number, pig: RGB | null): void {
    const { v } = this, w = v.at(x, y, a, d * 0.55, z), R = d / 2; if (!w) return;
    const px = v.px, p = (1.5 + 1.6 * this.r(k, 1)) * (1 + R * 0.008), fine = px < p * 0.55;
    // Pores in rows out from the middle.
    v.each(w, (X, Y, i) => {
      const r = hypot(X, Y), th = atan2(Y, X), inn = on(r < R);
      v.add(w.k, i, 0.012, 9 * sqrt(clip(1 - (r / R) ** 8, 0, 1)) * inn); v.add(w.k, i, 0.10, bell((r - R * 0.965) / (R * 0.02 + px * 0.5)) * 1.8);
      if (fine && r < R * 0.94) v.add(w.k, i, 0.10, 0.8 * soft(0.40, 0.22, cells(X / p, Y / p, 300 + k, 0.16, true).d1));
      v.add(w.k, i, 0.06, 0.5 * (0.5 + 0.5 * cos(th * 40)) * soft(R * 0.8, R * 0.95, r) * inn);
    });
    this.dots(w, (u, q) => u * u + q * q < (R * 0.84) ** 2, trunc(R * (0.6 + 1.1 * this.r(k, 6))), [R, R], 2.2 + 1.6 * this.r(k, 7), pig, k);
    const nx = R * 0.4 * this.r(k, 2), ny = R * 0.3 * (this.r(k, 3) - 0.5), nr = R * (0.14 + 0.12 * this.r(k, 4)), ring = this.r(k, 5) > 0.5;
    v.each(w, (X, Y, i) => { v.add(w.k, i, 0.03, ball(X - nx, Y - ny, nr)); if (ring) v.add(w.k, i, 0.07, 1.2 * soft(R * 0.16, R * 0.10, hypot(X, Y))); });
  }
  private pennate(x: number, y: number, a: number, L: number, z: number, k: number, pig: RGB | null): void {
    const { v } = this, w = v.at(x, y, a, L * 0.55, z); if (!w) return;
    const wd = L * (0.07 + 0.08 * this.r(k, 1)), pw = 2.2 + 1.6 * this.r(k, 2), sway = this.r(k, 3) > 0.4 ? 3 : 0, px = v.px;
    v.each(w, (X, Y, i) => {
      const q = X / (L / 2), h = wd * clip(1 - abs(q) ** pw, 0, 1) ** 0.7, Y2 = Y - 0.10 * wd * sin(q * 3.14) * sway, m = abs(Y2) < h;
      if (m) v.add(w.k, i, 0.03, sqrt(clip(1 - (Y2 / max(h, 1e-6)) ** 6, 0, 1)) * wd * 0.9);
      if (abs(q) < 1) v.add(w.k, i, 0.10, 1.1 * bell((abs(Y2) - h * 0.95) / max(0.5, px)));
      if (px < 0.7) { if (m && abs(Y2) > h * 0.16 && cos(X * 2 * PI / 1.7) > 0.1) v.add(w.k, i, 0.07, 0.35); if (abs(q) < 0.93 && abs(q) > 0.04) v.add(w.k, i, 0.12, 0.8 * bell(Y2 / 0.35)); }
      for (const e of [-1, 1]) v.add(w.k, i, 0.045, clip(ball(X * 0.6, Y2 - e * wd * 0.48, L * 0.24, wd * 0.34), 0, 4), pig, 0.30);
      v.add(w.k, i, 0.03, ball(X, Y2, wd * 0.5)); for (const e of [-1, 1]) v.add(w.k, i, 0.12, ball(X - e * L * 0.19, Y2, wd * 0.16));
    });
  }
  private chain(x: number, y: number, a: number, D: number, z: number, k: number, pig: RGB | null): void {
    const n = 5 + trunc(6 * this.r(k, 1)), Ln = D * (0.45 + 0.75 * this.r(k, 3)), spread = 0.25 + 1.6 * this.r(k, 4), { v } = this, w = v.at(x, y, a, n * Ln * 0.5 + D * 5, z); if (!w) return;
    const lean = (this.r(k, 2) - 0.5) * 2, spots = Array.from({ length: n }, (_, i) => [0, 1, 2].map(j => [(this.r(k, i, j, 4) - 0.5) * Ln * 0.6, (this.r(k, i, j, 5) - 0.5) * D * 0.6] as const)), hairs = Array.from({ length: n }, (_, i) => [-1, 1].flatMap(e => [-1, 1].map(f => ({ e, f, ln: D * (3 + 2.2 * this.r(k, i, e, f)) }))));
    v.each(w, (X, Y0, o) => {
      const Y = Y0 - 2.2 * D * (X / (n * Ln)) ** 2 * lean;
      for (let i = 0; i < n; i++) {
        const c = (i - n / 2 + 0.5) * Ln, dx = X - c, inn = abs(Y) < D * 0.5;
        if (inn && abs(dx) < Ln * 0.43) v.add(w.k, o, 0.022, sqrt(clip(1 - (Y / (D * 0.5)) ** 2, 0, 1)) * D * 0.8);
        if (inn) v.add(w.k, o, 0.10, 0.7 * bell((abs(dx) - Ln * 0.42) / 0.5));
        for (const [sx, sy] of spots[i]!) v.add(w.k, o, 0.045, ball(dx - sx, Y - sy, 3, 2), pig, 0.33);
        for (const { e, f, ln } of hairs[i]!) {
          const u = e * Y - D * 0.42;
          if (u > 0 && u < ln) v.add(w.k, o, 0.14, 0.9 * bell((X - (c + f * Ln * 0.44 + f * 0.06 * u ** 1.35 * spread * (0.35 + 0.8 * abs(i - n / 2) / n))) / max(0.45, v.px * 0.6)) * min(1, 0.45 / (v.px * 0.6)));
        }
      }
    });
  }
  private armoured(x: number, y: number, a: number, D: number, z: number, k: number, pig: RGB | null): void {
    const { v } = this, w = v.at(x, y, a, D * 1.6, z); if (!w) return;
    const ax = D * (0.44 + 0.18 * this.r(k, 1)), by = D * (0.36 + 0.14 * this.r(k, 2)), bend = 1.6 * (this.r(k, 3) - 0.5), wag = 6.28 * this.r(k, 4), egg = 0.25 * this.r(k, 5);
    v.each(w, (X, Y, i) => {
      const t = ball(X, Y * (1 + egg * X / D), ax, by); v.add(w.k, i, 0.035, t);
      if (t > 0) { v.add(w.k, i, 0.09, 1.2 * bell((X + 0.06 * D * cos(Y / D * 5)) / (D * 0.035))); const c = cells(X / (D * 0.3), Y / (D * 0.3), 320 + k); v.add(w.k, i, 0.09, 0.7 * soft(0.10, 0.02, c.d2 - c.d1)); }
    });
    this.dots(w, (u, q) => (u / ax) ** 2 + (q / by) ** 2 < 0.62, 12 + trunc(16 * this.r(k, 6)), [D / 2, D / 2], D * (0.05 + 0.03 * this.r(k, 7)), pig, k, 0.5);
    v.each(w, (X, Y, i) => {
      v.add(w.k, i, 0.06, ball(X - D * 0.16, Y, D * 0.15)); const tail = X + D * 0.5;
      if (tail < 0 && tail > -D) v.add(w.k, i, 0.12, 0.5 * bell((Y - bend * tail - D * 0.12 * sin(tail / D * 9 + wag)) / max(0.35, v.px * 0.6)));
    });
  }
  private horned(x: number, y: number, a: number, L: number, z: number, k: number, pig: RGB | null): void {
    const { v } = this, w = v.at(x, y, a, L * 0.8, z); if (!w) return;
    const D = L * 0.26, A = D * (0.45 + 0.3 * this.r(k, 1)), B = D * (0.40 + 0.25 * this.r(k, 2)), h1 = 0.45 + 0.30 * this.r(k, 3), h2 = 0.12 + 0.40 * this.r(k, 4), h3 = 0.10 + 0.40 * this.r(k, 5), c0 = 0.3 + 1.1 * this.r(k, 6), tip = 0.08 * (this.r(k, 7) - 0.5);
    const thick = (X: number, Y: number) => max(ball(X, Y, A, B), horn(X, Y, D * 0.4, 0, tip, L * h1, D * 0.12), horn(X, Y, -D * 0.3, D * 0.3, c0, L * h2, D * 0.10), horn(X, Y, -D * 0.3, -D * 0.3, -c0 * 0.8, L * h3, D * 0.10));
    v.each(w, (X, Y, i) => { v.add(w.k, i, 0.045, thick(X, Y)); if (abs(Y) < D * 0.5) v.add(w.k, i, 0.09, bell(X / (D * 0.06)) * 1.4); });
    this.dots(w, (u, q) => (u / D) ** 2 + (q / D) ** 2 < 0.24, 20, [D * 0.5, D * 0.5], D * 0.07, pig, k, 0.5);
    if (v.px < 1.2) v.each(w, (X, Y, i) => { if (thick(X, Y) > 0.5) v.add(w.k, i, 0.06, 0.5 * soft(0.35, 0.15, cells(X / 3.2, Y / 3.2, 330 + k).d1)); });
  }
  private ciliate(x: number, y: number, a: number, L: number, z: number, k: number, _pig: RGB | null): void {
    const { v } = this, w = v.at(x, y, a, L * 0.72, z); if (!w) return;
    const wd = L * (0.16 + 0.08 * this.r(k, 1)), wave = 5 * this.r(k, 2), px = v.px;
    const meals = Array.from({ length: 16 }, (_, i) => ({ u: (this.r(k, i, 5) - 0.5) * L * 0.7, c: (this.r(k, i, 6) - 0.5) * wd, R: wd * (0.09 + 0.12 * this.r(k, i, 7)), pig: this.r(k, i, 8) < 0.45 ? GREEN : GOLD }));
    v.each(w, (X, Y, i) => {
      const q = X / (L / 2), h = wd * sqrt(clip(1 - q * q, 0, 1)) * (1 + 0.22 * q + 0.10 * sin(q * 4)), Y2 = Y - 0.1 * wd * sin(q * 2.5), add = (dn: number, t: number, pig?: RGB | null, amount?: number, haze?: number) => v.add(w.k, i, dn, t, pig, amount, haze);
      add(0.022, 2 * sqrt(max(h * h - Y2 * Y2, 0)), null, 1, 0.0012); if (abs(q) < 1) add(0.07, 0.9 * bell((abs(Y2) - h) / max(0.6, px)));
      const out = abs(Y2) - h;
      if (out > -1 && out < min(9, L * 0.06) * (0.7 + 0.3 * sin(X * 0.23)) && abs(q) < 1.02) add(0.16, (0.5 + 0.5 * cos((X + 3.2 * sin(X * 0.16 + wave) + out * 0.6) * 2 * PI / max(1.9, px * 2.6))) ** 3);
      add(0.035, ball(X + L * 0.06, Y2 - wd * 0.1, L * 0.14, wd * 0.42), DUST, 0.012);
      const gx = X - L * 0.10, gy = Y2 - wd * 0.62; add(-0.020, ball(gx * 0.9 + gy * 0.5, gy, L * 0.17, wd * 0.30));
      // The groove to its mouth.
      if (gy < 0) add(0.10, 1.2 * bell((hypot(gx / (L * 0.17), gy / (wd * 0.34)) - 1) * wd * 0.3 / 1.2));
      if (abs(Y2) < h) for (const e of [-1, 1]) { const rx = X - e * L * 0.30, rr = hypot(rx, Y2); if (rr > wd * 0.28 && rr < wd * 0.62) { const th = atan2(Y2, rx); for (let j = 0; j < 7; j++) add(-0.03, 3.2 * bell((floorMod(th - (j * 0.8976 + e) + PI, 2 * PI) - PI) * rr / 1.5)); } }
      for (const m of meals) add(0.05, ball(X - m.u, Y2 - m.c, m.R), m.pig, 0.22);
      for (const e of [-1, 1]) add(-0.022, ball(X - e * L * 0.30, Y2, wd * 0.26));
      if (X > -L * 0.02 && X < L * 0.27) add(0.07, bell((Y2 - wd * 0.25 - X * 0.5) / 1.4));
    });
  }
  private whip(x: number, y: number, a: number, D: number, z: number, k: number, pig: RGB | null): void {
    const { v } = this, w = v.at(x, y, a, D * 3.2, z); if (!w) return;
    const beat = 6 * this.r(k, 3) + this.beat, px = v.px;
    v.each(w, (X, Y, i) => {
      v.add(w.k, i, 0.04, ball(X, Y, D * 0.55, D * 0.42), pig, 0.20); v.add(w.k, i, 0.05, ball(X + D * 0.1, Y, D * 0.3, D * 0.2), pig, 0.3);
      const u = X - D * 0.5; if (u > 0 && u < D * 1.6) for (const e of [-1, 1]) v.add(w.k, i, 0.14, 0.35 * bell((Y - e * (D * 0.12 + 0.30 * u + 0.22 * D * sin(u / D * 4 + beat))) / max(0.25, px * 0.6)) * min(1, 0.5 / px));
    });
  }
  private desmid(x: number, y: number, a: number, L: number, z: number, k: number, pig: RGB | null): void {
    const { v } = this, w = v.at(x, y, a, L * 0.6, z); if (!w) return;
    if (this.r(k, 1) < 0.5) {
      // A crescent.
      const bow = 0.15 + 0.75 * this.r(k, 5), fat = 0.055 + 0.06 * this.r(k, 6);
      v.each(w, (X, Y, i) => {
        const Y2 = Y + bow * X * X / L, q = X / (L * 0.5), h = L * fat * clip(1 - abs(q) ** 2.6, 0, 1) ** 0.8, t = 2 * sqrt(max(h * h - Y2 * Y2, 0)); v.add(w.k, i, 0.035, t);
        if (abs(X) > L * 0.018 && abs(q) < 0.86) v.add(w.k, i, 0.02, t * (0.72 + 0.28 * cos(Y2 / max(h, 0.1) * 7)), pig, 0.085);
        for (const c of [-0.75, -0.45, -0.2, 0.2, 0.45, 0.75]) v.add(w.k, i, 0.08, ball(X - c * L * 0.38, Y2, 2.6));
      });
      return;
    }
    // Two halves, notched and lobed.
    const D = L * 0.38, nl = [4, 6, 9, 12][trunc(4 * this.r(k, 7))]!, dp = 0.05 + 0.09 * this.r(k, 8), flat = 0.22 * (this.r(k, 9) - 0.3), drops = [0, 1, 2, 3, 4].map(i => [D * (0.2 + 0.5 * this.r(k, i, 3)), D * (this.r(k, i, 4) - 0.5)] as const);
    v.each(w, (X, Y, i) => {
      const ux = abs(X) - D * 0.08, th = atan2(abs(Y), ux), r = hypot(ux, Y), lob = D * (0.93 - dp + dp * cos(th * nl) + dp * 0.55 * cos(th * nl * 2)) * (1 - flat * cos(th) ** 2), gap = 0.022 * D * clip((abs(Y) - D * 0.15) / (D * 0.3), 0, 1.5);
      const deep = min(1, (abs(X) - gap) / (D * 0.05) + on(abs(Y) < D * 0.15)), t = r < lob && abs(X) > gap ? sqrt(clip(1 - (r / lob) ** 4, 0, 1)) * D * 0.22 * sqrt(clip(deep, 0, 1)) : 0;
      v.add(w.k, i, 0.035, t); if (r < lob * 0.92) v.add(w.k, i, 0.02, t * (0.75 + 0.25 * cos(th * nl)), pig, 0.12);
      v.add(w.k, i, 0.04, ball(X, Y, D * 0.13)); for (const [dx, dy] of drops) v.add(w.k, i, 0.07, ball(abs(X) - dx, Y - dy, 2.6));
    });
  }
  private thread(x: number, y: number, a: number, D: number, z: number, k: number, pig: RGB | null): void {
    const { v } = this, w = v.at(x, y, a, 4000, z); if (!w) return;
    const R = D / 2, Lc = D * 3.6, sway = 6 * this.r(k, 1), turn = 0.8 * this.r(k, 3), px = v.px;
    v.each(w, (X, Y0, i) => {
      const Y = Y0 - 60 * sin(X / 420 + sway); if (abs(Y) > R + 5 * max(0.7, px)) return;
      const u = X - (floor(X / Lc) + 0.5) * Lc, m = abs(Y) < R; v.add(w.k, i, 0.022, 2 * sqrt(max(R * R - Y * Y, 0)));
      v.add(w.k, i, 0.08, 1.6 * bell((abs(Y) - R) / max(0.7, px * 0.7)) + (m ? 1.4 * bell((abs(u) - Lc / 2) / max(0.7, px * 0.7)) : 0));
      if (!m) return;
      // A ribbon wound along the wall.
      const f = X * 2 * PI / (D * 1.25) + 0.55 * latticeNoise(X / 46, 0, 370 + k) + turn, yy = R * (0.80 + 0.08 * latticeNoise(X / 21, 0, 372)) * sin(f);
      if (abs(u) < Lc * 0.465) v.add(w.k, i, 0.045, 4.4 * (0.62 + 0.38 * cos(f)) * exp(-(((Y - yy) / (D * 0.135 * (1 + 0.35 * latticeNoise(X / 7, 0, 374 + k))) / sqrt(0.25 + cos(f) ** 2 * 1.6)) ** 4)), pig, 0.30);
      const py = floor(f / 0.9); v.add(w.k, i, 0.16, 2 * exp(-(((f - (py + 0.5) * 0.9) / 0.16) ** 2) - ((Y - yy) / 1.5) ** 2));
      v.add(w.k, i, 0.035, ball(u, Y, 6.5, 4.5));
    });
  }
  private colony(x: number, y: number, a: number, D: number, z: number, k: number, pig: RGB | null): void {
    const { v } = this, w = v.at(x, y, a, D * 0.56, z); if (!w) return;
    const R = D / 2, n = trunc(260 * (D / 180) ** 2), g = PI * (3 - sqrt(5));
    v.each(w, (X, Y, i) => v.add(w.k, i, 0.0016, ball(X, Y, R)));
    for (let i = 0; i < n; i++) { const zz = 1 - 2 * (i + 0.5) / n, q = sqrt(1 - zz * zz) * R * 0.97, px = q * cos(i * g), py = q * sin(i * g); this.close(w, px, py, 3, (X, Y, o) => v.add(w.k, o, 0.05, ball(X - px, Y - py, 3), pig, zz > 0 ? 0.26 : 0.17)); }
    for (let i = 0, m = 2 + trunc(4 * this.r(k, 2)); i < m; i++) {
      const t = 6.28 * this.r(k, i, 3), q = R * 0.52 * sqrt(this.r(k, i, 4)), r = R * (0.15 + 0.1 * this.r(k, i, 5)), px = q * cos(t), py = q * sin(t);
      this.close(w, px, py, r, (X, Y, o) => { const b = ball(X - px, Y - py, r); v.add(w.k, o, 0.03, b, pig, 0.022); if (b > 3) v.add(w.k, o, 0.05, 1.6 * soft(0.42, 0.2, cells(X / 7, Y / 7, 380 + i).d1), pig, 0.22); });
    }
  }
  private plate(x: number, y: number, a: number, D: number, z: number, k: number, pig: RGB | null): void {
    const { v } = this, w = v.at(x, y, a, D * 0.6, z); if (!w) return;
    const rings = 2 + trunc(3 * this.r(k, 1)), open = this.r(k, 2), st = D / 2 / (rings + 0.5);
    for (let i = 0; i <= rings; i++) {
      const n = i === 0 ? 1 : 5 * i + on(i > 1) + on(this.r(k, i, 3) > 0.6);
      for (let j = 0; j < n; j++) {
        const t = 2 * PI * (j + 0.3 * i + 0.22 * (this.r(k, i, j, 4) - 0.5)) / n, q2 = i * st * (1 + 0.10 * (this.r(k, i, j, 5) - 0.5)), ct = cos(t), sn = sin(t);
        v.each(w, (X, Y, o) => {
          const dx = X - q2 * ct, dy = Y - q2 * sn, u = dx * ct + dy * sn, q = dy * ct - dx * sn, notch = i !== rings || abs(q) > (u - st * (0.05 - 0.25 * open)) * (0.35 + 0.5 * open), b = notch ? min(ball(u, q, st * (0.58 - 0.10 * open), st * (0.56 - 0.12 * open)), st * 0.5) : 0;
          v.add(w.k, o, 0.04, b); if (hypot(u + st * 0.08, q) < st * 0.42) v.add(w.k, o, 0.02, b, pig, 0.20); v.add(w.k, o, 0.06, ball(u + st * 0.1, q, st * 0.13));
        });
      }
    }
  }
  private beads(x: number, y: number, a: number, D: number, z: number, k: number, pig: RGB | null): void {
    const n = 40 + trunc(50 * this.r(k, 1)), { v } = this, w = v.at(x, y, a, n * D * 0.5, z), sway = 5 * this.r(k, 2); if (!w) return;
    for (let i = 0; i < n; i++) { const u = (i - n / 2) * D * 0.92, h = 9 * D * sin(i * 0.11 + sway) * sin(i * 0.043 + 2), big = (i + k) % 17 === 9, q = D * (big ? 0.72 : 0.5); this.close(w, u, h, q, (X, Y, o) => v.add(w.k, o, 0.05, ball(X - u, Y - h, q), big ? null : pig, 0.22)); }
  }
  private rod(x: number, y: number, a: number, L: number, z: number, _k: number, _pig: RGB | null): void {
    const { v } = this, w = v.at(x, y, a, L, z); if (w) v.each(w, (X, Y, i) => v.add(w.k, i, 0.05, rod(X, Y, L * 0.5 - 0.35, 0.35)));
  }
  /** Seen from above. Front shield, four plates that lap, a narrow tail part, a fork with plumes; one eye in the middle; feelers of 24 joints with hairs. */
  private copepod(x: number, y: number, a: number, L: number, z: number, k: number, _pig: RGB | null): void {
    const { v } = this, w = v.at(x, y, a, L * 1.25, z); if (!w) return;
    const hair = max(0.0016, v.px / L * 0.55), line = (d: number, wd: number) => bell(d / max(wd, hair)) * min(1, wd / hair) ** 0.7, HX = Float64Array.of(-0.34, -0.30, -0.20, -0.05, 0.12, 0.24, 0.34, 0.385, 0.40), HY = Float64Array.of(0.050, 0.085, 0.118, 0.140, 0.146, 0.128, 0.085, 0.040, 0), VX = Float64Array.of(0, 0.1, 0.5, 0.82), VY = Float64Array.of(0.0125, 0.010, 0.0055, 0.0025);
    v.each(w, (X, Y, i) => {
      const q = X / L, p = Y / L, half = interp(q, HX, HY), inside = q > -0.34 && q < 0.40 && abs(p) < half, add = (dn: number, t: number, pig?: RGB | null, amount?: number, haze?: number) => v.add(w.k, i, dn, t, pig, amount, haze);
      if (inside) add(0.0028, sqrt(clip(1 - (p / max(half, 1e-6)) ** 2, 0, 1)) * L * 0.22 * (1 + 0.35 * fbm(X / (L * 0.03), Y / (L * 0.03), 395 + k, 4)), DUST, 0.0010, 0.0008);
      if (q > -0.34 && q < 0.395) add(0.016, L * 0.060 * line(abs(p) - half, 0.006));
      if (inside) for (const c of [0.03, -0.075, -0.165, -0.245]) { const g = q - c + 0.30 * p * p; add(0.014, L * 0.030 * line(g, 0.0045)); add(0.004, L * 0.012 * soft(0, 0.035, g) * soft(0.05, 0.03, g)); }
      let u0 = -0.34;
      for (const [ln, wd] of [[0.062, 0.046], [0.050, 0.038], [0.046, 0.034], [0.040, 0.031]] as const) {
        const m = q < u0 && q > u0 - ln && abs(p) < wd * (1 - 0.10 * abs((q - u0 + ln / 2) / ln * 2) ** 3);
        if (m) add(0.005, L * 0.05 * sqrt(clip(1 - (p / wd) ** 2, 0, 1)), DUST, 0.004);
        add(0.013, L * 0.010 * ((abs(p) < wd ? line(q - u0 + ln, 0.004) : 0) + (m ? line(abs(p) - wd, 0.0035) : 0))); u0 -= ln;
      }
      for (const e of [-1, 1]) {
        if (q < u0 && q > u0 - 0.055) add(0.012, L * 0.013 * exp(-(((e * p - 0.019 - 0.10 * max(u0 - q, 0)) / 0.010) ** 4)));
        for (let j = 0; j < 5; j++) { const f = e * p - 0.020 - 0.008 * (j - 2) - max(u0 - 0.05 - q, 0) * (0.10 + 0.20 * (j - 1)); if (q < u0 - 0.05 && q > u0 - 0.24 + 0.025 * abs(j - 2)) add(0.011, L * 0.016 * line(f, 0.0022)); if (q < u0 - 0.06 && q > u0 - 0.21 + 0.025 * abs(j - 2)) add(0.005, L * 0.010 * line(f, 0.012) * (0.5 + 0.5 * sin(q * 900 + 60 * f))); }
        // Feeler: out from the head, back along the body in a slack curve.
        const u = e * p - 0.05, arc = 0.335 + 0.10 * clip(u / 0.2, 0, 1) - 0.62 * max(u - 0.10, 0) ** 1.6;
        if (u > 0 && u < 0.82) {
          add(0.012, L * 0.034 * exp(-(((q - arc) / max(interp(u, VX, VY), hair)) ** 4)) * (0.55 + 0.45 * abs(sin(u * PI / 0.034)) ** 0.35));
          const c = even(u / 0.034), g = arc - q; if (g > 0 && g < 0.045 + (floorMod(c, 5) === 2 ? 0.055 : 0)) add(0.009, L * 0.012 * line(u - c * 0.034 + 0.35 * g, 0.0014));
        }
        for (let j = 0; j < 4; j++) { const g = e * p - (0.105 - 0.008 * j), c = q - (0.20 - 0.075 * j) + 0.8 * g + 2 * g * g; if (g > 0 && g < 0.12 - 0.012 * j) add(0.012, L * 0.030 * exp(-((c / 0.0075) ** 4))); if (cos(g * 520) > 0.2 && g > 0.04 && g < 0.125 - 0.012 * j && c < 0 && c > -0.030) add(0.007, L * 0.010); }
      }
      if (q < 0.25 && q > -0.33) { const gut = exp(-(((p + 0.010 * sin(q * 16)) / (0.018 + 0.012 * sin(q * 23) ** 2)) ** 4)); add(0.004, gut * L * 0.05, [0.30, 0.40, 0.9], 0.008); add(0.004, L * 0.030 * gut * clip(fbm(X / (L * 0.02), Y / (L * 0.02), 390 + k, 3), 0, 1), [0.55, 0.35, 0.95], 0.05); }
      add(0.010, ball(q - 0.02, p - 0.035, 0.16, 0.022) * L * 0.5, RED, 0.010);   // its winter store, a sack of red-gold wax
      for (const [dx, dy] of [[0.352, -0.008], [0.352, 0.008], [0.362, 0]] as const) add(0.02, ball(q - dx, p - dy, 0.0065) * L, [0.35, 0.80, 0.85], 0.10);
    });
  }
}
