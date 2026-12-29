import { type Bed, column } from './beds';

interface Step { z: number; bed: Bed; hard: boolean }
export class Profile {
  lv: Float32Array[]; inv: Float32Array; steps: Step[] = []; width: number; top: number; from: number;
  constructor(seed: number, relief: number) {
    const all = column(seed).beds; let a = 0, best = -1e9;
    for (let i = 3; i < all.length; i++) { const b = all[i]!; if (b.hard < 0.7 || b.top < relief + 60) continue; let j = i; while (j > 0 && b.top - all[j - 1]!.top + all[j - 1]!.thick < relief) j--; const score = Math.min(b.thick, 90) + (all[i - 1]!.hard < 0.5 ? 40 : 0) + (all[j]!.hard < 0.5 ? 20 : 0); if (score > best) { best = score; a = i; } }
    const cap = all[a]!; this.from = cap.top - relief; const pts: [number, number][] = [[-1e4, 0], [0, 0]]; let D = 0;
    for (const b of all) { if (b.top <= this.from || b.top > cap.top) continue; const lo = Math.max(b.top - b.thick, this.from) - this.from, hi = b.top - this.from, t = hi - lo, hard = b.hard > 0.6; this.steps.push({ z: hi, bed: b, hard }); if (hard) { const parts = Math.max(1, Math.round(t / 45)); for (let p = 0; p < parts; p++) { D += t / parts * 0.09; pts.push([D, lo + t * (p + 1) / parts]); if (p < parts - 1) { D += 3 + 0.04 * t; pts.push([D, lo + t * (p + 1) / parts + 1]); } } D += b === cap ? 0 : 6 + 0.25 * t; pts.push([D, hi + 0.5]); } else { D += 0.45 * t / 0.75; pts.push([D, lo + 0.45 * t]); D += 0.55 * t / 0.62 * 0.8; pts.push([D, hi]); } }
    this.width = D; this.top = relief; const M = 4096, base = new Float32Array(M); let q = 0; for (let i = 0; i < M; i++) { while (q < pts.length - 1 && pts[q + 1]![0] <= i) q++; const p = pts[q]!, r = pts[q + 1]; base[i] = r ? p[1] + (r[1] - p[1]) * (i - p[0]) / (r[0] - p[0]) : relief + Math.min(6, (i - D) * 0.01); }
    this.inv = new Float32Array(Math.ceil(relief) + 2).fill(D); for (let i = M - 1; i >= 0; i--) { const z = Math.floor(base[i]!); for (let k = z; k >= 0 && k < this.inv.length && this.inv[k]! > i; k--) this.inv[k] = i; }
    this.lv = [base]; for (let m = M; m > 8; m >>= 1) { const s = this.lv.at(-1)!, o = new Float32Array(m >> 1); for (let i = 0; i < o.length; i++) o[i] = (s[2 * i]! + s[2 * i + 1]!) / 2; this.lv.push(o); }
  }
  at(d: number, fp: number): number { const l = Math.max(0, Math.min(this.lv.length - 2, Math.log2(Math.max(fp, 1)))), i = l | 0, t = l - i, a = this.one(d, i); return t < 0.02 ? a : a * (1 - t) + t * this.one(d, i + 1); }
  private one(d: number, l: number) { const a = this.lv[l]!, x = Math.max(0, Math.min(a.length - 1.001, d / (1 << l) - (l ? 0.5 : 0))), i = x | 0, f = x - i; return a[i]! * (1 - f) + a[i + 1]! * f; }
  bed(z: number): Step { for (const s of this.steps) if (z <= s.z) return s; return this.steps.at(-1)!; }
}
