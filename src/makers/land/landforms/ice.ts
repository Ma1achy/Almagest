// Ice shells: a plain crossed by double ridges, and the places where it broke up, rafted and froze again.
import { Rand, cell, cells, noise, sat, shown, smooth } from '../planet-surfaces/core.ts';
import { type Ground, type Look, mottle } from './scene.ts';
import { keep } from './store.ts';
import { Tile } from './tile.ts';
const twin = (t: number) => { const a = (t - 0.55) / 0.34, b = t / 0.2, c = (t - 1.75) / 0.45; return Math.exp(-a * a) - 0.4 * Math.exp(-b * b) - 0.1 * Math.exp(-c * c); };
/** Ridge lines across a square of side L: older first; each buries what lies under it. */
function lines(L: number, seed: number) { const r = new Rand(seed), o: { x: number; y: number; c: number; s: number; w: number; H: number; b: number; f: number; st: number }[] = []; const sets = [r.u() * 3.14, r.u() * 3.14, r.u() * 3.14]; for (let i = 0; i < 95; i++) { const a = sets[i % 3]! + 0.22 * r.n() + (i % 7 ? 0 : r.u() * 3), w = i < 70 ? 35 + 160 * r.u() ** 2 : 160 + 520 * r.u() ** 2; o.push({ x: r.u() * L, y: r.u() * L, c: Math.cos(a), s: Math.sin(a), w, H: Math.min(190, 0.16 * w + 12) * (0.7 + 0.6 * r.u()), b: 0.07 * r.n() / L, f: 1.5 + 3 * r.u(), st: r.u() }); } return o; }
export interface IceSpec { seed: number; /** share of the broken region in the middle, 0 none */ chaos: number; n?: number; dx?: number }
export class IceGround implements Ground {
  steep = true; h: Tile; k: Tile; top: number; L: number; s: number;
  constructor(q: IceSpec) {
    const n = q.n ?? 1024, dx = q.dx ?? 28, L = n * dx, s = this.s = q.seed; this.L = L; const all = keep(`ice2-${s}-${q.chaos}-${n}-${dx}`, () => {
      const li = lines(L, s), o = new Float32Array(2 * n * n);
      const plain = (x: number, y: number): [number, number] => { let h = 0, c = 0; for (const l of li) { const u = (x - l.x) * l.c + (y - l.y) * l.s, v = Math.abs(-(x - l.x) * l.s + (y - l.y) * l.c + l.b * u * u + 60 * noise(u / 2600, l.x, 0.5, s + 2)) / l.w; if (v > 3) continue; const e = twin(v) * l.H * (0.85 + 0.3 * noise(u / 700, l.y, 0.5, s + 3)), k = smooth(1.9, 0.9, v); h = h * (1 - 0.8 * k) + e; c = Math.max(c * (1 - 0.6 * k), (0.35 + 0.65 * l.st) * smooth(2.6, 0.5, v)); } return [h + 14 * noise(x / 1900, y / 1900, 0.5, s + 4), c]; };
      for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
        const x = (i + 0.5) * dx, y = (j + 0.5) * dx, R = L * 0.36, r = Math.hypot(x - L / 2, (y - L / 2) * 1.25) + 2600 * noise(x / 6000, y / 6000, 0.5, s + 5) + 700 * noise(x / 1500, y / 1500, 0.5, s + 6), broken = q.chaos ? smooth(R, R * 0.93, r) : 0; let [h, c] = plain(x, y);
        if (broken > 0) {
          // rafts: pieces of the same plain, moved, turned and tipped, fewer and smaller towards the middle; slush between
          const Z = 3100, X = x + 700 * noise(x / 3300, y / 3300, 0.5, s + 7), Y = y + 700 * noise(x / 3300, y / 3300, 5.5, s + 7); cells(X / Z, Y / Z, 0.5, s + 8); const id = cell.id, e = cell.edge * Z, f = (k: number) => ((id >>> k) & 255) / 255, inn = 1 - r / R, stay = f(3) > 0.06 + 0.5 * inn, gap = 70 + 620 * inn * f(11); let raft = 0;
          if (stay) { cells(X / 1050, Y / 1050, 0.5, s + 9); const crack = f(17) > 0.6 ? smooth(60, 110, cell.edge * 1050) : 1; raft = smooth(gap - 14, gap + 14, e) * crack; }
          const hum = 26 * noise(x / 520, y / 520, 0.5, s + 10) + 26 * Math.abs(noise(x / 230, y / 230, 0.5, s + 11)) + 15 * Math.abs(noise(x / 95, y / 95, 0.5, s + 12)) - 95; const a = (f(9) - 0.5) * 0.9 * (0.3 + inn), ca = Math.cos(a), sa = Math.sin(a), cx = x - 300 * (f(1) - 0.5) * 4, cy = y - 300 * (f(20) - 0.5) * 4, px = Math.round(X / Z) * Z, py = Math.round(Y / Z) * Z; const [h2, c2] = plain(px + (cx - px) * ca - (cy - py) * sa, py + (cx - px) * sa + (cy - py) * ca);
          const tip = 0.035 * ((f(4) - 0.5) * (x - px) + (f(13) - 0.5) * (y - py)), hr = h2 + 45 + 60 * (f(6) - 0.5) + tip; const g = hum * (1 - raft) + hr * raft, gc = (1 - raft) * (0.75 + 0.2 * noise(x / 900, y / 900, 0.5, s + 13)) + raft * c2; h = h * (1 - broken) + g * broken; c = c * (1 - broken) + gc * broken;
        }
        o[j * n + i] = h; o[n * n + j * n + i] = c;
      } return o; });
    this.h = new Tile(all.subarray(0, n * n), n, dx); this.k = new Tile(all.subarray(n * n), n, dx); let m = 0; for (let i = 0; i < n * n; i++) m = Math.max(m, all[i]!); this.top = m + 130;
  }
  height(x: number, y: number, fp: number): number { let h = this.h.at(x, y, fp) + 110; for (const [l, a] of [[170, 7], [75, 3.4], [33, 1.6], [14, 0.7], [6, 0.3], [2.5, 0.13], [1, 0.05], [0.4, 0.02]] as const) { const w = shown(l, fp); if (w > 0) h += w * a * (Math.abs(noise(x / l, y / l, 0.5, this.s + 30 + l)) - 0.8); } return h; }
  look(x: number, y: number, _z: number, steep: number, fp: number, o: Look): void {
    const c = this.k.at(x, y, fp), m = mottle(x, y, 900, fp, this.s + 40); o.put('oldIce', 1); o.put('stain', sat(0.75 * c + 0.12 * m) * (1 - 0.7 * smooth(0.45, 0.9, steep))); o.put('blueIce', 0.3 * smooth(0.5, 1, steep)); o.mul = 0.92 * (1 + 0.05 * m); o.rough = 0.03; o.soil = true;
  }
}
