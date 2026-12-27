/** The surface under the marks and the medium on it. Fields, blends and the fifteen inks are the first engine's (src/render/surface.ts, palette.ts). */
import { SLIPPED } from '../lines/galaxy/plates';
import type { Bite, InkPage, Rgb } from '../page/index';

const hex = (h: string): Rgb => { const n = parseInt(h.slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
/** Star temperature from dust-red to periwinkle (0 to 10), then nebula rose, crimson, lilac and teal (11 to 14). */
const PENCILS: Rgb[] = [[.5, .18, .14], [.62, .26, .12], [.68, .38, .1], [.66, .46, .12], [.58, .48, .14], [.52, .47, .22], [.34, .32, .27], [.28, .36, .44], [.18, .36, .58], [.1, .3, .62], [.26, .26, .6], [.7, .18, .4], [.74, .1, .3], [.48, .26, .58], [.12, .46, .44]];
/** Three pencils that say how old the light is: ochre for old stars, blue for young ones, rose for glowing gas. */
const AGES: Rgb[] = Array.from({ length: 15 }, (_, i) => i >= 11 ? [.72, .26, .38] : i >= 7 ? [.17, .33, .58] : [.66, .43, .16]);
const PASTELS: Rgb[] = [[.8, .45, .4], [.9, .55, .4], [.94, .66, .4], [.94, .76, .45], [.93, .84, .55], [.93, .9, .7], [.92, .91, .84], [.84, .9, .95], [.7, .83, .96], [.6, .76, .97], [.66, .68, .95], [.95, .62, .74], [.93, .52, .66], [.8, .66, .92], [.6, .86, .82]];

export type ModeId = 'ink' | 'chalk' | 'observer' | 'white-ink' | 'pencil' | 'graphite' | 'oil' | 'watercolour' | 'wash';
export interface Mode {
  id: ModeId; field: Rgb; blend: 'multiply' | 'soft-light'; grain: number; vignette: number;
  ink: Rgb; inks: readonly Rgb[]; colour: boolean;
  /** Marks are lighter than the paper: then light is always drawn, and nothing is left bare for it. */
  light: boolean;
  /** Tooth: how much of a light touch the hollows of the paper refuse. 0 for liquid ink. */
  tooth: number;
  /** Flat washes under the marks. */
  washes: number;
}
export const MODES: Record<ModeId, Mode> = {
  ink: { id: 'ink', field: hex('#e6dece'), blend: 'multiply', grain: 1, vignette: 0, ink: hex('#1d1b19'), inks: PENCILS, colour: false, light: false, tooth: 0, washes: 0 },
  chalk: { id: 'chalk', field: hex('#262b28'), blend: 'soft-light', grain: 1, vignette: .35, ink: [.925, .894, .824], inks: PASTELS, colour: false, light: true, tooth: .75, washes: 0 },
  observer: { id: 'observer', field: hex('#e9dcc0'), blend: 'multiply', grain: 1, vignette: .12, ink: hex('#3b2a1c'), inks: PENCILS, colour: false, light: false, tooth: 0, washes: 3 },
  'white-ink': { id: 'white-ink', field: hex('#17171a'), blend: 'multiply', grain: .5, vignette: 0, ink: [.95, .95, .93], inks: PASTELS, colour: false, light: true, tooth: 0, washes: 0 },
  pencil: { id: 'pencil', field: hex('#efe8d9'), blend: 'multiply', grain: .8, vignette: 0, ink: hex('#3a3734'), inks: AGES, colour: true, light: false, tooth: .5, washes: 0 },
  watercolour: { id: 'watercolour', field: hex('#f6f3ed'), blend: 'multiply', grain: 0, vignette: 0, ink: hex('#34353a'), inks: AGES, colour: false, light: false, tooth: 0, washes: 5 },
  wash: { id: 'wash', field: hex('#f6f3ed'), blend: 'multiply', grain: 0, vignette: 0, ink: hex('#34353a'), inks: AGES, colour: false, light: false, tooth: 0, washes: 4 },
  oil: { id: 'oil', field: hex('#1a1a2e'), blend: 'multiply', grain: 0, vignette: 0, ink: hex('#1a1a2e'), inks: PENCILS, colour: true, light: true, tooth: 0, washes: 0 },
  graphite: { id: 'graphite', field: hex('#f3f0e8'), blend: 'multiply', grain: .5, vignette: 0, ink: hex('#34353a'), inks: AGES, colour: false, light: false, tooth: .8, washes: 0 },
};

export interface Texture { w: number; h: number; rgb: Uint8Array }
const at = (t: Texture, x: number, y: number, c: number) => {
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, q = (a: number, b: number) => t.rgb[3 * ((((b % t.h) + t.h) % t.h) * t.w + (((a % t.w) + t.w) % t.w)) + c]!;
  return ((q(i, j) * (1 - f) + q(i + 1, j) * f) * (1 - g) + (q(i, j + 1) * (1 - f) + q(i + 1, j + 1) * f) * g) / 255;
};
const soft = (b: number, s: number) => s <= .5 ? b - (1 - 2 * s) * b * (1 - b) : b + (2 * s - 1) * ((b <= .25 ? ((16 * b - 12) * b + 4) * b : Math.sqrt(b)) - b);

/** Height of the paper's tooth, 0 to 1, even from 0 to 1 so that a touch of p covers a share p of the paper. */
export function toothOf(size: number, seed: number): Float32Array {
  const n = size * size, a = new Float32Array(n); let s = seed >>> 0;
  for (let i = 0; i < n; i++) { s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x9e3779b9 >>> 0; a[i] = s / 4294967296; }
  const blur = (src: Float32Array) => { const b = new Float32Array(n), w = (v: number) => (v + size) % size;
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) b[y * size + x] = (4 * src[y * size + x]! + 2 * (src[y * size + w(x - 1)]! + src[y * size + w(x + 1)]! + src[w(y - 1) * size + x]! + src[w(y + 1) * size + x]!) + src[w(y - 1) * size + w(x - 1)]! + src[w(y - 1) * size + w(x + 1)]! + src[w(y + 1) * size + w(x - 1)]! + src[w(y + 1) * size + w(x + 1)]!) / 16; return b; };
  const one = blur(a), two = blur(blur(blur(one))), h = one.map((v, i) => (v - .5) + 1.4 * (two[i]! - .5)), order = Uint32Array.from(h, (_, i) => i).sort((p, q) => h[p]! - h[q]!), out = new Float32Array(n);
  order.forEach((i, k) => { out[i] = k / n; }); return out;
}
/** Dry medium: the peaks take it first. (ox, oy) carries the grain along with a mark, or is 0 to leave it in the paper. */
export const biteOf = (tooth: Float32Array, size: number, k: number, ox = 0, oy = 0): Bite => (a, x, y) => {
  const h = tooth[((Math.round(y + oy) % size) + size) % size * size + ((Math.round(x + ox) % size) + size) % size]!, press = a * (1.25 - .25 * k), t = Math.min(Math.max((h - (1 - press)) / .22 + .5, 0), 1);
  return a * (1 - k) + k * t * Math.min(1, .55 + .5 * a);
};

/** Marks over paper, encoded sRGB, 8 bits. `wash`: for each pixel how much of the medium's ink lies there as a flat tone. */
export function compose(page: InkPage, mode: Mode, paper: Texture, dpr = 1, wash?: Float32Array, slip = false): Uint8Array {
  const { w, h, ink } = page, plate = Math.min(w, h) / 800, near = (x: number, y: number) => ink[4 * (Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))) + 3]!, cover = (x: number, y: number) => { const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j; return (near(i, j) * (1 - f) + near(i + 1, j) * f) * (1 - g) + (near(i, j + 1) * (1 - f) + near(i + 1, j + 1) * f) * g; }, out = new Uint8Array(3 * w * h), k = paper.w / (512 * dpr);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const p = 4 * (y * w + x), o = 3 * (y * w + x), ex = Math.min(x, w - 1 - x), ey = Math.min(y, h - 1 - y), v = mode.vignette * (1 - (1 - Math.exp(-((ex / 60) ** 1.4))) * (1 - Math.exp(-((ey / 60) ** 1.4)))) * .7;
    const under = slip ? SLIPPED.map(s => s.gain * cover(x - plate * s.off[0], y - plate * s.off[1])) : [];
    for (let c = 0; c < 3; c++) {
      const t = 1 + (at(paper, x * k, y * k, c) - 1) * mode.grain; let b = mode.blend === 'multiply' ? mode.field[c]! * t : soft(mode.field[c]!, t);
      b *= 1 - v; if (wash) b *= 1 - wash[y * w + x]! * (1 - mode.ink[c]!);
      under.forEach((a, i) => { b += (SLIPPED[i]!.ink[c]! - b) * a; });
      out[o + c] = Math.round(255 * Math.min(Math.max(b * (1 - ink[p + 3]!) + ink[p + c]!, 0), 1));
    }
  }
  return out;
}
