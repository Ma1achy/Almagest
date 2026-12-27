// source: cloud/cmb sheets.py, eye.py, views.py, cluster.py
import type { Slab, Triple } from '../core';

// source: cloud/cmb background.py; K, cMpc
export const T0 = 2.7255;
export const LAYER = { near: 13685.559008587741, far: 13992.202111578688, middle: 13880.366360565236 };
export const AXIS: Triple = [1, .3, .2];
// source: cloud/cmb (fullsky.png)
export const OLD_SEED = 7;

export type Vector3 = [number, number, number];
export const unit = (v: ArrayLike<number>): Vector3 => { const l = Math.hypot(v[0]!, v[1]!, v[2]!) || 1; return [v[0]! / l, v[1]! / l, v[2]! / l]; };
const cross = (a: ArrayLike<number>, b: ArrayLike<number>): Vector3 => [a[1]! * b[2]! - a[2]! * b[1]!, a[2]! * b[0]! - a[0]! * b[2]!, a[0]! * b[1]! - a[1]! * b[0]!];
// source: cloud/cmb layer.py (frame_for)
export function frameFor(axis: ArrayLike<number>): [Vector3, Vector3, Vector3] { const z = unit(axis), x = unit(cross([0, 0, 1], z)); return [x, cross(z, x), z]; }

export const ringAngle = (r: number, n: number): number => { const k = n - 1 - r, t = Math.PI * (k + .75) / (n + .5); return t + 1 / (8 * (n + .5) ** 2) / Math.tan(t); };

// source: cloud/cmb patch.py
export const PATCH = { w: 960, h: 540, degrees: 16, top: 7 } as const;
export const PATCH_STEP = PATCH.degrees * Math.PI / 180 / PATCH.w;
export function patchWay(axis: ArrayLike<number>, x: number, y: number): Vector3 {
  const f = frameFor(axis), a = (x - PATCH.w / 2 + .5) * PATCH_STEP, b = -(y - PATCH.h / 2 + .5) * PATCH_STEP;
  return unit([0, 1, 2].map(i => a * f[0][i]! + b * f[1][i]! + f[2][i]!));
}
const D1 = [-1 / 60, 9 / 60, -45 / 60, 0, 45 / 60, -9 / 60, 1 / 60], D2 = [2 / 180, -27 / 180, 270 / 180, -490 / 180, 270 / 180, -27 / 180, 2 / 180];
// source: cloud/cmb sheets.py (polarise)
export function polarise(psi: ArrayLike<number>, w: number, h: number, step: number): Float32Array<ArrayBuffer> {
  const out = new Float32Array(2 * w * h), at = (x: number, y: number) => psi[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))]!;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let xx = 0, yy = 0, xy = 0;
    for (let a = 0; a < 7; a++) { xx += D2[a]! * at(x + a - 3, y); yy += D2[a]! * at(x, y + a - 3); if (D1[a]) for (let b = 0; b < 7; b++) xy += D1[a]! * D1[b]! * at(x + b - 3, y + a - 3); }
    out[2 * (y * w + x)] = (yy - xx) / step ** 2; out[2 * (y * w + x) + 1] = 2 * xy / step ** 2;
  }
  return out;
}
export function spinOf(psi: ArrayLike<number>, rows: number, cols: number, row0: number, edge: number, rings = 1536): Float32Array<ArrayBuffer> {
  const h = rows - 2 * edge, w = cols - 2 * edge, out = new Float32Array(2 * w * h), dt = Math.PI / (rings + .5), dp = Math.PI / rings;
  for (let r = 0; r < h; r++) {
    const th = ringAngle(row0 + edge + r, rings), s = Math.sin(th), cot = Math.cos(th) / s;
    for (let c = 0; c < w; c++) {
      let xx = 0, yy = 0, xy = 0, x1 = 0, y1 = 0;
      const at = (a: number, b: number) => psi[(r + edge + a) * cols + c + edge + b]!;
      for (let a = -3; a <= 3; a++) {
        xx += D2[a + 3]! * at(0, a); yy += D2[a + 3]! * at(a, 0); x1 += D1[a + 3]! * at(0, a); y1 += D1[a + 3]! * at(a, 0);
        if (a) for (let b = -3; b <= 3; b++) xy += D1[a + 3]! * D1[b + 3]! * at(a, b);
      }
      const north = y1 / dt, q = yy / dt ** 2 - (xx / (dp * s) ** 2 - cot * north), u = 2 * (xy / (dt * dp * s) + cot * x1 / (dp * s));
      out[2 * (r * w + c)] = q; out[2 * (r * w + c) + 1] = -u;
    }
  }
  return out;
}

const HC_K = 14387.768775, ARCSEC2 = (648000 / Math.PI) ** 2;
/** Black body, nMgy a square arcsecond, at a wavelength in um: its logarithm, which never runs out. */
export function lnPlanck(um: number, T: number): number {
  const x = HC_K / (um * T), nu = 2.99792458e14 / um;
  return Math.log(2 * 6.62607015e-34 * nu ** 3 / 2.99792458e8 ** 2 / ARCSEC2 / 3.6307805e-32) - (x > 30 ? x : Math.log(Math.expm1(x)));
}
export const LUT = { size: 4096, from: Math.log(.5), to: Math.log(60000) } as const;
/** Brightness given to the mean sky when its wavelengths are scaled, nMgy a square arcsecond in the middle band: that of a galaxy's disc (20 mag). The old pictures were each developed to their own median. */
export const SHOWN = 10;
export function lightTable(waves: readonly number[], matched = 0): Float32Array<ArrayBuffer> {
  const out = new Float32Array(4 * LUT.size), down = matched ? lnPlanck(waves[1]!, matched) - Math.log(SHOWN) : 0;
  for (let i = 0; i < LUT.size; i++) { const T = Math.exp(LUT.from + (LUT.to - LUT.from) * i / (LUT.size - 1)); for (let c = 0; c < 3; c++) out[4 * i + c] = Math.max(-300, lnPlanck(waves[c]!, T) - down); }
  return out;
}
export const shows = (um: number, T: number): boolean => HC_K / (um * T) < 40;

/** The Sun's motion: speed over light's, and where to, degrees of galactic longitude and latitude (Planck 2018 I). */
export const MOTION = { beta: 369.82 / 299792.458, l: 264.021, b: 48.253 } as const;
export const motionWay = (): Vector3 => { const l = MOTION.l * Math.PI / 180, b = MOTION.b * Math.PI / 180; return [Math.cos(b) * Math.cos(l), Math.cos(b) * Math.sin(l), Math.sin(b)]; };
export const doppler = (beta: number, cos: number): number => Math.sqrt(1 - beta * beta) / (1 - beta * cos);

// source: cloud/cmb cluster.py (sz_shape)
export function szShape(ghz: number): number { const x = .0479924 * ghz / T0; return x < 1e-4 ? -2 : x / Math.tanh(x / 2) - 4; }
export const ghzOf = (um: number): number => 299792.458 / um;

// source: cloud/cmb views.py
export const SLABS = {
  near: { axis: AXIS, half: [480, 290], du: 4, dr: 4, bands: 8 },
  mid: { axis: AXIS, half: [800, 470], du: 5, dr: 5, bands: 8 },
  far: { axis: AXIS, half: [2100, 1200], du: 8, dr: 7, bands: 7 },
} as const satisfies Record<string, Slab>;
export const slabFor = (toGo: number): keyof typeof SLABS => toGo > 1300 ? 'far' : toGo > 650 ? 'mid' : 'near';
export function mapShare(toGo: number): number { if (toGo <= 2300) return 0; const a = Math.min(1, Math.log(toGo / 2300) / Math.log(3100 / 2300)); return a * a * (3 - 2 * a); }
export const stepAt = (toGo: number): number => toGo > 650 ? 4 : toGo > 60 ? 2.5 : 1;
export const QUALITY = { reference: [.12, 1e-3, 1], default: [.3, .01, 1.6], cheap: [.6, .03, 3] } as const;
const GAINS: readonly [number, number][] = [[-45, 12000], [0, 9530], [45, 6219], [120, 4750], [300, 5409], [600, 4013], [1200, 3801], [2400, 3596], [13880, 2909]];
export function pictureGain(toGo: number): number {
  const a = Math.asinh(toGo / 60);
  let i = 0; while (i < GAINS.length - 2 && a > Math.asinh(GAINS[i + 1]![0] / 60)) i++;
  const [d0, g0] = GAINS[i]!, [d1, g1] = GAINS[i + 1]!, t = Math.min(1, Math.max(0, (a - Math.asinh(d0 / 60)) / (Math.asinh(d1 / 60) - Math.asinh(d0 / 60))));
  return Math.exp(Math.log(g0) * (1 - t) + Math.log(g1) * t);
}
// source: cloud/cmb views.py (clip); cMpc
export function approachWay(): number[] {
  const n = 264, key = [13880, 9000, 5000, 3000, 1500, 700, 330, 150, 60, 10, -25, -55].map(k => Math.asinh(k / 60));
  const s = Array.from({ length: n }, (_, i) => { const x = i * (key.length - 1) / (n - 1), j = Math.min(key.length - 2, Math.floor(x)); return key[j]! + (key[j + 1]! - key[j]!) * (x - j); });
  const w = Array.from({ length: 25 }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / 24)), sum = w.reduce((a, b) => a + b, 0);
  return s.map((_, i) => Math.sinh(w.reduce((a, k, j) => a + k * s[Math.min(n - 1, Math.max(0, i + 12 - j))]!, 0) / sum) * 60);
}

// source: cloud/cmb sheets.py
export const SCALE: readonly Vector3[] = [[.02, .04, .20], [.05, .20, .52], [.18, .47, .76], [.56, .77, .88], [.97, .94, .86], [.98, .74, .42], [.91, .42, .15], [.67, .13, .08], [.30, .02, .05]];
export function falseColour(v: number, limit: number): Vector3 {
  const u = (Math.min(1, Math.max(-1, v / limit)) + 1) * 4, i = Math.min(7, Math.floor(u)), g = u - i, f = g * g * (3 - 2 * g) * .35 + g * .65;
  return SCALE[i]!.map((a, c) => a * (1 - f) + SCALE[i + 1]![c]! * f) as Vector3;
}
