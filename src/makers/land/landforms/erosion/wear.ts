// Ground worn or dried by itself: wind-cut ridges in soft beds, and a salt pan with its polygons.
import { cell, cells, hash4, noise, sat, shown, smooth } from '../../planet-surfaces/core.ts';
import { flat } from '../../terrain/noise.ts';
import { floorAt, top as open } from '../../terrain/floor.ts';
import { DUSTY, type Dress, type Ground, type Look, mottle } from '../scene.ts';

/** Yardangs. Water gullies and joints cut a dry lake bed along the wind; blown sand then wears the gaps low and the prows round.
 *  Plan: a body with a blunt head into the wind (from -x) and a long tail, 3 to 4.5 times as long as wide (Lut mean 3.5; Ward and Greeley's least-drag shape 4).
 *  Beds, joints and ledges come from the shared rock (terrain/face.ts). */
export class Yardangs implements Ground {
  air = DUSTY; steep = true; stride = 0.3; H: number; W: number; s: number; top: number; age: number; dress: Dress;
  constructor(o: { H: number; /** width between gaps, m */ W: number; seed: number; /** 0 fresh .. 1 nearly gone */ age: number }) { this.H = o.H; this.W = o.W; this.s = o.seed; this.age = o.age; this.top = o.H * 1.35 + 14;
    this.dress = { rock: { bed: o.H / 9, joint: o.H / 5, massive: 0.15, relief: 0.34, stain: 0.12, strike: 0.2, seed: o.seed + 3 }, floor: { stone: 0.5, cover: 0.34, sharp: 0.9, wash: 0, plate: 0.9, shrub: 0.3, shrubs: 0, tuft: 0, rough: 0.045, seed: o.seed + 200 }, loose: (x, y, st) => smooth(0.75, 0.3, st) * (0.15 + 0.85 * smooth(0.35, 0.12, this.body(x, y, 1))), stone: [['shale', 0.4]], sand: [['sand', 0.6]] }; }
  /** Share of the full height, 0 in the gaps. */
  body(x: number, y: number, fp: number): number {
    const W = this.W, s = this.s, Lx = 3.1 * W, Ly = 1.05 * W, X = x + 0.25 * W * flat(x / (2.2 * W), y / (1.6 * W), s), Y = y + 0.24 * W * flat(x / (2.6 * W), y / (1.4 * W), s + 1), j0 = Math.floor(Y / Ly); let b = 0; void fp;
    for (let j = j0 - 1; j <= j0 + 1; j++) { const sh = (hash4(j, 3, 1, s) & 255) / 255, i0 = Math.floor(X / Lx - sh); for (let i = i0 - 1; i <= i0 + 1; i++) { const h = hash4(i, j, 2, s), u = (k: number) => ((h >>> k) & 255) / 255; if (u(0) < this.age * 0.75) continue; const big = 0.35 + 0.65 * u(8) ** 0.8, len = W * (2.4 + 2.2 * u(16)) * (0.6 + 0.4 * big), x0 = (i + sh + 0.35 * u(24)) * Lx, t = (X - x0) / len; if (t <= 0 || t >= 1) continue; const cy = (j + 0.5 + 0.3 * (u(4) - 0.5)) * Ly; if (Math.abs(Y - cy) > W * 0.95 * big) continue; const hw = W * 0.62 * big * 1.72 * Math.sqrt(t) * (1 - t) ** 0.8 * (1 + 0.16 * flat(x / (0.5 * W), j + 0.37, s + 4)), e = Math.abs(Y - cy) / (hw + 1e-3); if (e >= 1.25) continue;
      const v = big * smooth(1.12, 0.42, e) * (0.35 + 0.65 * smooth(0, 0.16, t)) * (1 - 0.72 * t * t) * (1 + 0.10 * flat(x / (0.35 * W), y / (0.35 * W), s + 6)), k = Math.max(0, 1 - Math.abs(v - b) / 0.12); b = Math.max(b, v) + 0.03 * k * k * smooth(0, 0.1, Math.min(b, v)); } } return b;
  }
  /** Level distance to the nearest body, in bent coordinates, shortened by the most the bend can stretch. */
  reach(u0: number, v0: number): number { const W = this.W, s = this.s, x = u0 + 0.25 * W * flat(u0 / (2.2 * W), v0 / (1.6 * W), s), y = v0 + 0.24 * W * flat(u0 / (2.6 * W), v0 / (1.4 * W), s + 1), Lx = 3.1 * W, Ly = 1.05 * W, j0 = Math.floor(y / Ly); let b = 0.9 * Ly; for (let j = j0 - 2; j <= j0 + 2; j++) { const sh = (hash4(j, 3, 1, s) & 255) / 255, i0 = Math.floor(x / Lx - sh); for (let i = i0 - 2; i <= i0 + 1; i++) { const h = hash4(i, j, 2, s), u = (k: number) => ((h >>> k) & 255) / 255; if (u(0) < this.age * 0.75) continue; const big = 0.35 + 0.65 * u(8) ** 0.8, len = W * (2.4 + 2.2 * u(16)) * (0.6 + 0.4 * big), x0 = (i + sh + 0.35 * u(24)) * Lx, cy = (j + 0.5 + 0.3 * (u(4) - 0.5)) * Ly; b = Math.min(b, Math.max(Math.abs(y - cy) - W * 0.95 * big, x0 - x, x - x0 - len)); } } return Math.max(0, b) * 0.58; }
  height(x: number, y: number, fp: number): number {
    const b = this.body(x, y, fp), H = this.H, s = this.s; let h = H * b; const on = smooth(0.02, 0.2, b);
    for (const [l, a] of [[17, 0.5], [6, 0.2], [2.1, 0.07]] as const) { const w = shown(l, fp); if (w > 0) h += w * a * on * (0.7 - Math.abs(flat(x / (2.4 * l), y / l, s + 60 + l))); }      // flutes along the wind
    if (fp < 1.5 && b < 0.4) { floorAt(this.dress.floor!, x, y, 0, 0, fp); h += open.h * (1 - on); }
    // sand lies in the lee and along the gaps in long low streaks
    return h + 3 + 0.03 * H * flat(x / (9 * this.W), y / (1.2 * this.W), s + 9) + (1 - on) * shown(6, fp) * 0.07 * flat(x / 22, y / 5, s + 10);
  }
  look(x: number, y: number, z: number, steep: number, fp: number, o: Look): void {
    const s = this.s, b = this.body(x, y, fp), low = smooth(0.12, 0.0, b), bed = noise(x / 400, y / 400, z / (this.H / 7), s + 20), m = mottle(x / 6, y, 60, fp, s + 22);
    o.put('limestone', 1); o.put('soil', 0.42 + 0.2 * bed); o.put('sand', 0.3); o.put('sand', low * sat(0.35 + 0.35 * m)); o.mul = 1 + 0.08 * bed; o.rough = 0.04; void steep;
  }
}
/** A salt pan. Brine sinking in cells under the crust feeds the ridges between them (Lasser and others 2023: 1 to 2 m, whatever the crust);
 *  crust swells, buckles and overthrusts along the ridges; wetter patches are smooth and dark, old ones dusty. */
export class SaltPan implements Ground {
  air = DUSTY; top = 60; s: number; size: number; constructor(o: { seed: number; size?: number }) { this.s = o.seed; this.size = o.size ?? 1.6; }
  private rim(x: number, y: number, l: number, k: number): number { const w = 0.16 * l; cells((x + w * noise(x / l * 1.7, y / l * 1.7, 0.5, k)) / l, (y + w * noise(x / l * 1.7, y / l * 1.7, 7.5, k)) / l, 0.5, k + 1); return cell.edge; }
  shore(x: number, y: number): number { return (y + 900 * noise(x / 3500, y / 3500, 0.5, this.s + 3) + 200 * noise(x / 700, y / 700, 0.5, this.s + 4) - 5200) / 1000; }
  wet(x: number, y: number, fp: number): number { return smooth(0.35, 1.1, mottle(x, y, 900, fp, this.s + 11, 5, 0.6)); }
  height(x: number, y: number, fp: number): number {
    const s = this.s, L = this.size, out = this.shore(x, y); let h = 1; const old = 1 - 0.85 * this.wet(x, y, fp);
    if (fp < 0.8 * L && out < 0.1) { const e = this.rim(x, y, L, s), id = cell.id, w = shown(0.35 * L, fp), up = Math.max(0, 1 - e / 0.10), vary = 0.5 + 0.5 * Math.min(1.6, noise(x / 2.3, y / 2.3, 0.5, s + 6) ** 2); h += w * old * L * (0.034 * up * up * vary + 0.012 * smooth(0.35, 0, e) + 0.008 * (((id >>> 9) & 255) / 255 - 0.5));
      if (fp < 0.1 * L) { const e2 = this.rim(x, y, 0.3 * L, s + 20); h += shown(0.1 * L, fp) * old * 0.006 * Math.max(0, 1 - e2 / 0.12) * smooth(0.02, 0.14, e); } }
    for (const [l, a] of [[0.4, 0.0025], [0.12, 0.0018], [0.04, 0.0016], [0.015, 0.001]] as const) { const w = shown(l, fp); if (w > 0) h += w * a * (0.3 + old) * noise(x / l, y / l, 0.5, s + 30 + l * 100); }
    if (out > 0) { h += 9 * out ** 1.2; for (const [l, a] of [[600, 20], [230, 9], [80, 3], [25, 0.9], [8, 0.3], [2, 0.09]] as const) { const w = shown(l, fp); if (w > 0) h += w * a * smooth(0, 2.4, out) * (0.9 - Math.abs(noise(x / l, y / l, 0.5, s + 40 + l))); } }
    return Math.min(h, this.top - 3);
  }
  stones(x: number, y: number): number { return this.shore(x, y) > 0.05 ? 3 : 0; }
  look(x: number, y: number, _z: number, steep: number, fp: number, o: Look): void {
    const s = this.s, out = this.shore(x, y), w = this.wet(x, y, fp), m = mottle(x, y, 60, fp, s + 12), edge = smooth(-0.5, 0.04, out + 0.12 * m); o.put('gravel', 1); o.put('soil', 0.4); const e = fp < 0.5 * this.size ? this.rim(x, y, this.size, s) : 0.15, fresh = 0.93 + 0.1 * smooth(0.16, 0.02, e) + 0.08 * m;
    o.put('salt', (1 - edge) * sat(fresh - 0.12 * w)); o.put('soil', (1 - edge) * (0.02 + 0.13 * w + 0.03 * smooth(0.1, 0.4, e))); o.mul = 1 - 0.12 * w - 0.04 * edge; o.rough = 0.02; void steep;
  }
}
