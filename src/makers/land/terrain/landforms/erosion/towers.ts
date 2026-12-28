import { Neighbours } from './neighbours';
import { FinGrid, finSpacingM, rowOffsetM } from './fins';
import { Rand, hash4, noise, sat, shown, smooth } from '../../../surfaces/core.ts';
import { type Rock, faceOut } from '../../cover/face.ts';
import { floorAt, top as open } from '../../cover/floor.ts';
import { DUSTY, type Dress, type Ground, type Look, mottle } from '../scene.ts';

const bed = (z: number, s: number) => Math.max(-1, Math.min(1, 1.15 * noise(z / 3.1, 0.5, 0.5, s) + 0.6 * noise(z / 1.1, 7.5, 0.5, s + 1)));
const colours = (z: number, x: number, y: number, s: number, o: Look) => { const w = z + 0.5 * noise(x / 14, y / 14, 0.5, s + 5), a = noise(w / 5.5, 2.5, 0.5, s + 2), b = bed(w, s); o.put('redRock', 1); o.put('sand', 0.24 + 0.14 * a); o.put('limestone', 0.10 + 0.55 * smooth(0.5, 1.0, a) + 0.14 * sat(b)); o.mul = 1 + 0.09 * b + 0.06 * noise(x / 2, y / 2, z / 0.5, s + 6); };

interface Tower { x: number; y: number; r: number; z0: number; top: number; cap: number; k: number; lean: number }
export class Hoodoos implements Ground {
  air = DUSTY; top = 112; s: number; steep = true; stride = 0.3; dress: Dress; rock: Rock; S = 7.5;
  constructor(seed: number) { this.s = seed; this.rock = { bed: 1.7, joint: 2.6, massive: 0.45, relief: 0.2, stain: 0, strike: 0.9, seed: seed + 300 }; this.dress = { rock: this.rock, floor: { stone: 0.8, cover: 0.42, sharp: 0.75, wash: 0, shrub: 0.8, shrubs: 0.16, tuft: 0.05, rough: 0.06, seed: seed + 200 }, loose: (_x, _y, st) => smooth(1.1, 0.6, st), tilt: () => 0.45, stone: [['redRock', 0.6], ['limestone', 0.35]], sand: [['sand', 0.25]] }; }
  private rib(x: number, y: number): number { const w = x / 62 + 0.35 * noise(x / 90, y / 70, 0.5, this.s + 10); return 0.5 + 0.5 * Math.cos(2 * Math.PI * w); }
  private edge(x: number, y: number, rib = this.rib(x, y)): number { return y - 260 - 40 * noise(x / 210, 0.5, 0.5, this.s + 11) - 32 * rib * -1; }
  height(x: number, y: number, fp: number): number {
    const r = this.rib(x, y), t = this.edge(x, y, r) / 210; let h = 8 + 84 * smooth(0, 1, t) + 9 * r * smooth(-0.25, 0.15, t) * smooth(1.05, 0.75, t);
    for (const [l, a] of [[24, 1.7], [9, 0.75], [3.5, 0.28], [1.3, 0.1], [0.45, 0.035], [0.15, 0.012]] as const) { const w = shown(l, fp); if (w > 0) h += w * a * (0.75 - Math.abs(noise(x / l, y / (1.3 * l), 0.5, this.s + 20 + l * 10))); } if (fp < 1) { floorAt(this.dress.floor!, x, y, 0.45, 0, fp); h += open.h; } return h;
  }
  private readonly towers = new Neighbours<Tower | null>((i, j, seed, spacingM) => {
    const r = new Rand(hash4(i, j, 3, seed));
    const x = (i + 0.2 + 0.6 * r.u()) * spacingM, y = (j + 0.2 + 0.6 * r.u()) * spacingM;
    const rib = this.rib(x, y), e = this.edge(x, y, rib) / 210;
    const on = smooth(-0.06, 0.14, e) * smooth(1.0, 0.72, e) * smooth(0.28, 0.85, rib);
    if (r.u() >= on * 0.92) return null;
    const z0 = this.height(x, y, 4), tall = (8 + 22 * r.u() ** 1.3) * (0.45 + 0.55 * on);
    return { x, y, r: 1.55 + 1.25 * r.u() + 0.03 * tall, z0, top: z0 + tall, cap: r.u(), k: r.s & 1023, lean: 0.05 * r.n() };
  });
  private column?: { x: number; y: number; seed: number; heightM: number };
  private baseM(x: number, y: number): number {
    const last = this.column;
    if (last && last.x === x && last.y === y && last.seed === this.s) return last.heightM;
    const heightM = this.height(x, y, 3);
    this.column = { x, y, seed: this.s, heightM };
    return heightM;
  }
  solid(x: number, y: number, z: number, fine: number): number {
    const g = this.S, i = Math.floor(x / g), j = Math.floor(y / g); let d = 3.4, near = 0; if (z > this.top + 6) return z - this.top; let zg = 0, foot = 0, layer = 0;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const t = this.towers.at(i + a, j + b, this.s, g);
      if (!t) continue;
      const u = z - t.z0, l = Math.hypot(x - t.x - t.lean * u, y - t.y - t.lean * 0.6 * u);
      if (l > 9) continue;
      if (!near) {
        zg = z - this.baseM(x, y);
        foot = smooth(4.5, -0.5, zg);
        layer = bed(z, this.s);
      }
      const q = Math.max(0, Math.min(1, u / (t.top - t.z0)));
      let r = 1.1 * t.r * foot * foot + t.r * (1.32 - 0.62 * q + 0.27 * layer * (0.4 + 0.6 * q)); r *= 1 + 0.2 * noise(t.x, z / 6, t.y, this.s + 33); r -= 0.32 * t.r * Math.exp(-(((q - 0.86) / 0.06) ** 2)) * t.cap; const wall = l - r, over = z - t.top + 0.35 * l; let v = Math.max(wall, over); if (wall > 0 && over > 0) v = Math.hypot(wall, over); v = Math.max(v, -zg - 3);
      const m = 1.1, h = Math.max(0, 1 - Math.abs(d - v) / m); d = Math.min(d, v) - h * h * m * 0.25; near = 1;
    }
    if (near) { const M = 0.9; if (d < 1.6 * M) { const q = d - faceOut(this.rock, x, y, z, Math.max(fine, 0.012)) + 0.12 * noise(x / 1.9, y / 1.9, z / 2.4, this.s + 30); d = d > 0.45 && q > 0 ? Math.min(q, Math.max(0.12, d - M * 0.55)) : q; } else d -= M; } return d * 0.4;
  }
  look(x: number, y: number, z: number, steep: number, fp: number, o: Look): void { colours(z, x, y, this.s, o); const loose = smooth(0.9, 0.45, steep), m = mottle(x, y, 30, fp, this.s + 40), e = this.edge(x, y) / 210; o.put('sand', loose * 0.35); o.put('forest', loose * 0.8 * smooth(0.5, 1.1, m + 0.5 * shown(2.5, fp) * noise(x / 2.5, y / 2.5, 0.5, this.s + 41)) * Math.max(smooth(0.0, -0.35, e), smooth(0.95, 1.1, e))); o.rough = 0.06; }
}
export class Fins implements Ground {
  private readonly grid = new FinGrid();
  air = DUSTY; top = 46; s: number; steep = true; stride = 0.3; constructor(seed: number) { this.s = seed; }
  height(x: number, y: number, fp: number): number { const s = this.s; let h = 9 + 4 * noise(x / 130, y / 90, 0.5, s) + 1.6 * noise(x / 38, y / 26, 0.5, s + 1); const u = h * 0.9 + 0.3 * noise(x / 20, y / 20, 0.5, s + 2), f = u - Math.floor(u); h += 0.55 * (smooth(0.25, 0.75, f) - f); for (const [l, a] of [[7, 0.3], [2.4, 0.1], [0.8, 0.035], [0.25, 0.012], [0.08, 0.004]] as const) { const w = shown(l, fp); if (w > 0) h += w * a * noise(x / l, y / l, 0.5, s + 10 + l * 10); } return h; }
  solid(x: number, y: number, z: number, fine: number): number {
    if (z > this.top + 4) return z - this.top; const s = this.s, P = 34, j0 = Math.round(y / P); let d = 12;
    for (let j = j0 - 1; j <= j0 + 1; j++) {
      if (((j % 5) + 5) % 5 === 3) continue; const i0 = Math.round((x + rowOffsetM(j)) / finSpacingM);
      for (let i = i0 - 1; i <= i0 + 1; i++) {
        const fin = this.grid.at(i, j, s), X = x - fin.centreM;
        if (j === -1 && Math.abs(fin.centreM) < 100 || Math.abs(X) > fin.lengthM + 14) continue;
        const { lengthM: len, heightM: tall, thicknessM: th, hole } = fin;
        const Y = y - j * P - 1.6 * noise(x / 26, j, 0.5, s + 20);
        const u = z - (fin.baseM ??= this.height(fin.centreM, j * P, 8) - 3);
        const crest = tall * (1 - 0.32 * (X / len) ** 2 + 0.10 * noise(X / 13, i, j, s + 21)), wide = th * (1.15 - 0.35 * sat(u / tall) + 0.13 * bed(z, s)), a = Math.abs(X) - len + 0.25 * u, b = Math.abs(Y) - wide, c = u - crest, R = 1.8, qx = Math.max(a + R, 0), qy = Math.max(b + R, 0), qz = Math.max(c + R, 0); let v = Math.hypot(qx, qy, qz) + Math.min(Math.max(a, b, c) + R, 0) - R;
        if (hole) { const main = i === 0 && j === 0, hx = main ? 2 : len * 0.2, w = 13.5 * hole, hh = (main ? 17.5 : 11) * (tall / 25), arch = hh * (1 - (Math.cosh(1.6 * (X - hx) / w) - 1) / (Math.cosh(1.6) - 1)), o = Math.min((arch - (u - 3)) * 0.42, w * 1.05 - Math.abs(X - hx)) + 0.5 * noise(X / 5, Y / 5, u / 5, s + 22) - 0.05 * Y * Y * 0.2; const m = 1.4, k = Math.max(0, 1 - Math.abs(v - o) / m); v = Math.max(v, o) + k * k * m * 0.25; }
        d = Math.min(d, v);
      }
    }
    if (d < 1.6) { d += 0.2 * noise(x / 2.6, y / 2.6, z / 1.3, s + 30) + 0.1 * bed(z * 2.3, s + 3); if (fine < 0.25) d += 0.05 * noise(x / 0.6, y / 0.6, z / 0.25, s + 31); if (fine < 0.08) d += 0.018 * noise(x / 0.17, y / 0.17, z / 0.09, s + 32); } return d * 0.48;
  }
  stones(x: number, y: number): number { return 1.5 + 4 * smooth(9, 2, this.solid(x, y, this.height(x, y, 2) + 1, 1)); }
  look(x: number, y: number, z: number, steep: number, fp: number, o: Look): void {
    const s = this.s, m = mottle(x, y, 25, fp, s + 40), a = noise(x / 60, y / 60, z / 2.6, s + 41); o.put('redRock', 1); o.put('sand', 0.3 + 0.12 * a); const face = smooth(0.9, 2, steep); o.put('basalt', 0.33 * face * smooth(0.35, 1.2, noise(x / 1.6, y / 1.6, z / 22, s + 42) + 0.5 * a)); const flat = smooth(0.35, 0.08, steep) * (1 - face), pocket = smooth(0.2, 0.9, m); o.put('sand', flat * pocket * 0.55); o.put('redRock', flat * pocket * 0.3); o.put('dryGrass', flat * smooth(0.75, 1.3, m + 0.5 * shown(0.7, fp) * noise(x / 0.7, y / 0.7, 0.5, s + 43)) * 0.8); o.mul = 1 + 0.07 * a + 0.05 * m; o.rough = 0.05;
  }
}
