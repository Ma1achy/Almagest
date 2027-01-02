import { remaining } from './exposure';
// source: cloud/architecture 3d05d7467 buildings/age.ts
// source: ESTIMATE, wear/decay rates
import { type Vector3, type Wear, mix, noise, sat, smooth } from '../towns/architecture/buildings/solid.ts';
import type { Practice } from '../towns/architecture/buildings/practice';
import { MATTER } from '../towns/architecture/buildings/matter.ts';
export interface Drip { p: Vector3; w: number; long: number; k: number; tint?: Vector3 }
export interface Setting {
  years: number; wet: number; soot: number; shade: Vector3;
  ground: (x: number, y: number) => number; seed: number; drips: Drip[]; eaves?: number;
}
export function wearOf(s: Setting): Wear {
  const sd = s.seed & 255, age = sat(s.years / 60), grid = new Map<number, Drip[]>();
  const key = (x: number, y: number) => Math.floor(x / 2) * 4096 + Math.floor(y / 2), none: Drip[] = [];
  for (const d of s.drips) {
    for (let i = Math.floor((d.p[0] - d.w) / 2); i <= Math.floor((d.p[0] + d.w) / 2); i++) {
      for (let j = Math.floor((d.p[1] - d.w) / 2); j <= Math.floor((d.p[1] + d.w) / 2); j++) {
        const k = i * 4096 + j, l = grid.get(k); if (l) l.push(d); else grid.set(k, [d]);
      }
    }
  }
  return (p, n) => {
    const h = p[2] - s.ground(p[0], p[1]), side = 1 - sat(Math.abs(n[2]) * 1.4);
    const sh = sat(0.5 + 0.7 * (n[0] * s.shade[0] + n[1] * s.shade[1]));
    const a = noise(p[0] * 0.42, p[1] * 0.42, p[2] * 0.42, sd);
    const b = noise(p[0] * 1.7, p[1] * 1.7, p[2] * 1.2, sd + 1);
    let k = 1 + 0.09 * a + 0.05 * b, g = 0, m = 1 + 0.5 * a;
    const rise = 0.35 + 0.35 * s.wet + 0.3 * a + 0.15 * b, foot = side * smooth(rise, rise * 0.15, h) * s.wet;
    k *= 1 - 0.36 * foot * (0.5 + 0.5 * age); g += 0.5 * foot * (0.3 + 0.7 * sh); m += 1.0 * foot;
    k *= 1 - s.soot * (0.30 + 0.22 * a + (n[2] < -0.3 ? 0.3 : 0)) * (0.4 + 0.6 * age);
    const wash = side * sh * s.wet * age; g += 0.18 * wash * sat(0.4 + a); m += 0.5 * wash + (n[2] > 0.5 ? 0.3 : 0);
    if (side > 0.2) for (const d of grid.get(key(p[0], p[1])) ?? none) {
      const z = d.p[2] - p[2]; if (z < -0.02 || z > d.long * 2.5) continue;
      const r = Math.hypot(p[0] - d.p[0], p[1] - d.p[1]); if (r > d.w) continue;
      const e = smooth(d.w, d.w * 0.4, r);
      const t = 0.5 + 0.7 * noise((p[0] + p[1]) * 9, (p[0] - p[1]) * 9, p[2] * 0.5, sd + 2)
        + 0.4 * noise((p[0] + p[1]) * 23, (p[0] - p[1]) * 23, p[2] * 0.4, sd + 3);
      const q = d.k * e * sat(t) * remaining(z, d.long) * (0.35 + 0.65 * age);
      k *= 1 - 0.55 * q; g += 0.25 * q; m += 0.7 * q;
    }
    k = Math.max(0.25, k);
    return { k: [k * (1 - 0.16 * g), k * (1 - 0.02 * g), k * (1 - 0.24 * g)], moss: Math.min(1.9, m) };
  };
}
export interface Fate {
  cover: number; timber: number; floor: number; joinery: number;
  head: (x: number, y: number, top: number, thick: number, weak: number) => number;
  robbed: number; soil: number; years: number;
}
export function fate(
  years: number, o: { cover: string; timber: string; wall: string; wet: number; robbed?: number; seed: number; ageing?: Practice['ageing'] },
): Fate {
  const c = o.ageing === 'exposed' && o.cover === 'lead' && o.robbed ? 38 : MATTER[o.cover]?.years ?? 60;
  const t = MATTER[o.timber]?.years ?? 60, w = MATTER[o.wall]?.years ?? 600, k = mix(0.55, 1.25, o.wet);
  const open = c * 0.9 / k, cover = smooth(c * 0.25 / k, c * 1.7 / k, years);
  const timber = smooth(open + t * 0.15, open + t * 1.5, years), floor = smooth(open, open + t * 1.0, years);
  const bare = Math.max(0, years - open - t * 0.25), sd = o.seed & 511, wallRate = o.ageing === 'exposed' ? 9.5 : 5.2;
  return {
    cover, timber, floor, joinery: smooth(8, 45, years), robbed: 1 - remaining(bare, 100, o.robbed ?? 0.3),
    soil: Math.min(0.5, bare * 0.0012), years,
    head: (x, y, top, thick, weak) => {
      if (bare <= 0) return 1e9;
      const n = noise(x * 0.16, y * 0.16, 1, sd) + 0.55 * noise(x * 0.5, y * 0.5, 2, sd) + 0.35 * noise(x * 1.4, y * 1.4, 3, sd);
      const rate = wallRate / (w * thick ** 0.8) * k, lost = bare * rate * Math.max(0.05, 0.55 + 0.75 * n + 0.75 * weak);
      return Math.max(0.15 + 0.25 * n, top - lost);
    },
  };
}
