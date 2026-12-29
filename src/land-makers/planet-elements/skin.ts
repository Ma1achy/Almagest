// The ground's top: shares of components at a place, their minerals and elements, and the colour that follows.
import { type V3, clamp, sat, smooth } from '../planet-surfaces/core.ts';
import { C } from './ground/height.ts';
import { type World } from './ground/worlds.ts';
import { EL, type Mix, MINERALS, NAMES, christiansen, elements, normal } from './minerals.ts';
import { NODES, type Soil, type Table, reflectance, table } from './optics.ts';

export interface Component { name: string; mix: Mix; soil: Soil; /** Lies on top in patches instead of mixing grain by grain. */ areal?: boolean }
export interface Place { p: V3; u: V3; alt: number; tan: number; ch: Float64Array; fp: number; mot: number }
export interface Geo {
  comps: Component[]; strata?: boolean; rays?: number; macro?: (w: World, d: V3, o: Float64Array, i: number) => void;
  /** Fills the shares (any scale) of each component; returns exposure state 0..1. */
  shares: (w: World, q: Place, s: Float64Array) => number;
  /** The same in the top metre, for gamma rays and neutrons. */ deep?: (w: World, q: Place, s: Float64Array) => void;
  /** Surge, its width, slope variance of the soil. */ look?: [number, number, number];
}
export const REFL = Float64Array.from({ length: 513 }, (_, i) => reflectance(Math.min(i / 512, 0.99995)));
const reflectFast = (w: number) => { const x = clamp(w, 0, 0.9999) * 512, i = x | 0; return REFL[i]! + (REFL[i + 1]! - REFL[i]!) * (x - i); };

/** Cheaper setting: only the strongest rocks at a place, and every other exposure step. 0: all. Set with SKIN=4 (or 3). */
export const LESS = { keep: 0 };
export class Skin {
  w: World; geo: Geo; um: number[]; tab: Table[]; el: Float64Array[]; min: Float64Array[]; cf: number[]; s: Float64Array; age = 1;
  constructor(w: World, um: number[]) {
    this.w = w; this.geo = w.geo as unknown as Geo; this.um = um; const c = this.geo.comps;
    this.tab = c.map(x => table(x.mix, x.soil, um)); this.el = c.map(x => elements(x.mix)); this.min = c.map(x => { const m = normal(x.mix); return Float64Array.from(NAMES, k => m[k] ?? 0); });
    this.cf = c.map(x => christiansen(x.mix)); this.s = new Float64Array(c.length);
  }
  /** Shares at a place, adding to one. */
  at(q: Place, deep = false): Float64Array {
    const s = this.s; s.fill(0); if (deep && this.geo.deep) this.geo.deep(this.w, q, s); else this.age = clamp(this.geo.shares(this.w, q, s), 0, 1);
    let t = 0; for (let i = 0; i < s.length; i++) { if (s[i]! < 0) s[i] = 0; t += s[i]!; } for (let i = 0; i < s.length; i++) s[i]! /= t; return s;
  }
  paint(p: V3, u: V3, alt: number, tan: number, ch: Float64Array, fp: number, mot: number, alb: Float64Array, k: { rough: number; soil: boolean; surge: number; width: number }): void {
    this.at({ p, u, alt, tan, ch, fp, mot }); this.colour(alb); k.soil = true; [k.surge, k.width, k.rough] = this.geo.look ?? [1.6, 0.06, 0.06];
  }
  /** Reflectance in each band from the current shares and exposure. */
  colour(alb: Float64Array): void {
    const n = this.um.length, c = this.geo.comps, hop = LESS.keep ? 2 : 1, x = this.age * (NODES - 1) / hop, a0 = Math.min(x | 0, (NODES - 1) / hop - 1), f = x - a0, a = a0 * hop; let s = this.s, over = 0;
    if (LESS.keep) { s = s.slice(); const cut = Array.from(s).sort((p, q) => q - p)[LESS.keep - 1]!; let t = 0, left = LESS.keep; for (let j = 0; j < s.length; j++) { if (s[j]! < cut || !left) s[j] = 0; else if (s[j]! > 0) left--; t += s[j]!; } for (let j = 0; j < s.length; j++) s[j]! /= t; }
    for (let j = 0; j < s.length; j++) if (c[j]!.areal) over += s[j]!;
    for (let i = 0; i < n; i++) {
      let q = 0, w = 0, r = 0;
      for (let j = 0; j < s.length; j++) {
        const sj = s[j]!; if (sj < 1e-5) continue; const t = this.tab[j]!, o = a * n + i, up = o + n * hop, Q = t.q[o]! + (t.q[up]! - t.q[o]!) * f, W = t.w[o]! + (t.w[up]! - t.w[o]!) * f;
        if (c[j]!.areal) r += sj * reflectFast(W); else { q += sj * Q; w += sj * Q * W; }
      }
      alb[i] = clamp((q > 0 ? (1 - over) * reflectFast(w / q) : 0) + r, 0.003, 0.985);
    }
  }
  /** Mass shares of the elements (EL order). */
  elements(out: Float64Array): void { out.fill(0, 0, EL.length); for (let j = 0; j < this.s.length; j++) { const q = this.s[j]!; if (q > 0) for (let i = 0; i < EL.length; i++) out[i]! += q * this.el[j]![i]!; } }
  minerals(out: Float64Array): void { out.fill(0, 0, NAMES.length); for (let j = 0; j < this.s.length; j++) { const q = this.s[j]!; if (q > 0) for (let i = 0; i < NAMES.length; i++) out[i]! += q * this.min[j]![i]!; } }
  /** Christiansen feature, um; exposure moves it 0.1 um long (Lucey et al. 2017, PRIOR). */
  christiansen(): number { let a = 0, v = 0; for (let j = 0; j < this.s.length; j++) if (this.cf[j]) { a += this.s[j]! * this.cf[j]!; v += this.s[j]!; } return v > 0.02 ? a / v + 0.1 * this.age : 0; }
}
/** How long ago this ground was made, as a state from fresh to saturated. n0: exposure that takes it 63 % of the way. Steep ground sheds its soil. */
export const ripeness = (q: Place, n0: number, ray = 0.8) => (1 - Math.exp(-q.ch[C.e]! / n0)) * (1 - ray * sat(q.ch[C.b]!)) * (1 - 0.6 * smooth(0.42, 0.75, q.tan)) * (1 - 0.35 * sat(q.ch[C.c]!)) - 0.04 * q.mot;
void MINERALS;
