// Ground of worlds without rain: blades cut by sublimation, ice stretched into grooves, overturned crust, and hollows.
import { Rand, cell, cells, hash4, noise, sat, shown, smooth } from '../planet-surfaces/core.ts';
import { type Ground, type Look, mottle } from './scene.ts';
export type Cold = 'blades' | 'grooves' | 'cantaloupe' | 'hollows';
const rough = (x: number, y: number, fp: number, s: number, k: number, from: number) => { let h = 0; for (let l = from, o = 0; l > 0.3; l /= 2.4, o++) { const w = shown(l, fp); if (w <= 0) break; h += w * k * l * noise(x / l, y / l, 0.5, s + o); } return h; };
export class ColdGround implements Ground {
  kind: Cold; s: number; top: number; steep = true; stride: number;
  constructor(kind: Cold, seed: number) { this.kind = kind; this.s = seed; this.top = { blades: 1100, grooves: 1500, cantaloupe: 2400, hollows: 700 }[kind]; this.stride = kind === 'hollows' ? 0.3 : 0.4; }
  /** Main form and a share used for colour. */
  form(x: number, y: number, fp: number): [number, number] {
    const s = this.s;
    if (this.kind === 'blades') {                     // methane ice lost fastest from sheltered troughs, so troughs deepen and crests sharpen; all lie one way, set by the sun
      const X = x + 900 * noise(x / 9000, y / 14000, 0.5, s) + 260 * noise(x / 2600, y / 5000, 0.5, s + 1), P = 2300, a = Math.abs(noise(X / P, y / (4.2 * P), 0.5, s + 2)), b = Math.abs(noise(X / P * 1.9, y / (3 * P) + 4, 2.5, s + 3)), H = 520 * (0.75 + 0.25 * noise(x / 30000, y / 30000, 0.5, s + 4));
      const c1 = Math.exp(-a * 3.4), c2 = Math.exp(-b * 3.6), c = Math.max(c1, 0.62 * c2); return [200 + H * c + 60 * noise(x / 12000, y / 12000, 0.5, s + 5), c];
    }
    if (this.kind === 'grooves') {                    // swaths of a stretched shell: tilted blocks, a saw-tooth of ridges, each swath cut by the next
      let h = 500, c = 0.25, old = 1; h += 90 * noise(x / 6000, y / 6000, 0.5, s) + 60 * noise(x / 2200, y / 2200, 0.5, s + 1);
      for (let i = 0; i < 9; i++) { const r = new Rand(hash4(i, 5, 2, s)), a = r.u() * 3.1416, C = Math.cos(a), Z = Math.sin(a), wide = 5000 + 11000 * r.u(), off = (r.u() - 0.5) * 60000, u = -x * Z + y * C - off + 1400 * noise(x / 30000, y / 30000, i, s + 7), v = x * C + y * Z, e = wide / 2 - Math.abs(u); if (e < -300) continue; const on = smooth(-150, 250, e), P = 700 + 1300 * r.u(), w = (u + 160 * noise(u / 3000, v / 15000, i, s + 8)) / P + 0.35 * noise(v / 22000, u / P / 3, i, s + 9), t = w - Math.floor(w), k = 0.5 + 0.5 * ((hash4(Math.floor(w), i, 9, s) & 255) / 255), saw = t < 0.62 ? t / 0.62 : (1 - t) / 0.38, w2 = w * 3.3, t2 = w2 - Math.floor(w2); h = h * (1 - on) + on * (420 + 0.21 * P * k * (saw - 0.5) + 0.045 * P * Math.abs(t2 - 0.5) + 70 * smooth(600, 0, e)); c = c * (1 - on) + on * (0.65 + 0.35 * r.u() + 0.2 * (saw - 0.5)); old *= 1 - on; }
      return [h, c - 0.001 * old];
    }
    if (this.kind === 'cantaloupe') {                 // lighter ice rose through the crust: close-packed round dimples about 35 km wide with rims, crossed by double ridges
      const P = 35000, X = x + 5200 * noise(x / 26000, y / 26000, 0.5, s) + 1500 * noise(x / 8000, y / 8000, 0.5, s + 1), Y = y + 5200 * noise(x / 26000, y / 26000, 7.5, s) + 1500 * noise(x / 8000, y / 8000, 7.5, s + 1); cells(X / P * 0.9, Y / P * 0.9, 0.5, s + 2); const e = cell.edge, id = cell.id, d = 0.7 + 0.6 * ((id >>> 6) & 255) / 255; const rim = Math.exp(-((e / 0.085) ** 2)); let h = 380 + 900 * d * rim * (0.75 + 0.35 * noise(x / 9000, y / 9000, 0.5, s + 4)) - 420 * d * smooth(0.1, 0.34, e) + 260 * d * Math.exp(-((cell.f1 / 0.13) ** 2));
      for (let i = 0; i < 5; i++) { const r = new Rand(hash4(i, 6, 2, s)), a = r.u() * 3.1416, u = -x * Math.sin(a) + y * Math.cos(a) - (r.u() - 0.5) * 160000 + 3500 * noise(x / 50000, y / 50000, i, s + 7), q = Math.abs(u) / 3200; if (q < 2.5) h += 260 * (Math.exp(-(((q - 0.7) / 0.35) ** 2)) - 0.5 * Math.exp(-((q / 0.3) ** 2))); }
      return [h + 90 * noise(x / 3500, y / 3500, 0.5, s + 5) + 50 * Math.abs(noise(x / 1300, y / 1300, 0.5, s + 6)), smooth(0.05, 0.4, e)];
    }
    // hollows: something in fresh rock turns to vapour; floors stop at one depth, walls keep backing away and pits join
    const base = 330 + 150 * noise(x / 5200, y / 5200, 0.5, s) + 50 * noise(x / 1500, y / 1500, 0.5, s + 1), zone = smooth(-0.5, 0.5, noise(x / 4200, y / 4200, 0.5, s + 2) + 0.25), w = 1 / 330, X = x + 90 * noise(x / 260, y / 260, 0.5, s + 3), Y = y + 90 * noise(x / 260, y / 260, 5.5, s + 3); cells(X * w, Y * w, 0.5, s + 4); const pit = ((cell.id >>> 8) & 255) / 255 < zone * 0.85 ? 1 : 0, r = 0.50 + 0.3 * ((cell.id >>> 16) & 255) / 255, big = smooth(0.3, -0.25, noise(X / 700, Y / 700, 0.5, s + 5) + 0.55 - 0.8 * zone), f = pit * smooth(r, r - 0.085, cell.f1), g = Math.max(f, big * zone); void fp;
    return [base - 38 * g, Math.max(0.9 * g, zone * 0.5 * smooth(r + 0.35, r, cell.f1) * pit)];
  }
  height(x: number, y: number, fp: number): number { const [h] = this.form(x, y, fp), k = this.kind; return h + rough(x, y, fp, this.s + 100, k === 'hollows' ? 0.035 : k === 'blades' ? 0.022 : k === 'cantaloupe' ? 0.03 : 0.04, k === 'hollows' ? 120 : 420) + 40; }
  stones(): number { return this.kind === 'hollows' ? 1 : 0.6; }
  look(x: number, y: number, _z: number, steep: number, fp: number, o: Look): void {
    const [, c] = this.form(x, y, fp), m = mottle(x, y, 2500, fp, this.s + 40); o.soil = true; o.rough = 0.04;
    if (this.kind === 'hollows') { o.put('highland', 1); o.put('fresh', sat(c * (0.9 + 0.15 * m))); o.mul = 0.42 + 0.13 * sat(c) + 0.02 * m; return; }
    o.put('oldIce', 1); if (this.kind === 'blades') { o.put('stain', 0.55 * (1 - 0.8 * c) + 0.1 * m); o.mul = 0.88; } else if (this.kind === 'grooves') { o.put('stain', sat(0.85 - 0.9 * c + 0.12 * m)); o.put('basalt', sat(0.42 - 0.6 * c)); o.mul = 0.85; } else { o.put('stain', sat(0.2 + 0.1 * m)); o.put('co2Ice', 0.25 * c); o.mul = 0.9; } o.put('blueIce', 0.2 * smooth(0.5, 1, steep));
  }
}
