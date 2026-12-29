// Long bright rays of the few young, large craters: thin streaks of fresh rock far beyond the blanket.
import { type V3, dot, hash4, len, noise, sat, scale, shown, smooth } from '../planet-surfaces/core.ts';
import { type Crater, exposure, gather } from './ground/craters.ts';
import { type World } from './ground/worlds.ts';

const known = new Map<World, Crater[]>();
/** Craters over 24 km wide that still have rays, over the whole body. The same draw as the surface pages use. */
export function rayed(w: World): Crater[] {
  let a = known.get(w); if (!a) { const all: Crater[] = []; gather([0, 0, 0], w.R, w.R, exposure(w.age), w.craters!, w.seed + 901, 16e3, all); a = all.filter(k => k.R > 12e3 && k.n1 < 1.0e-3); known.set(w, a); } return a;
}
/** Share of fresh rock that rays add at p. Streaks point at the crater, start and end anywhere along the way, and are made of clots. */
export function longRays(w: World, p: V3, texel: number): number {
  let s = 0; const reach = w.geo!.rays!;
  for (const k of rayed(w)) {
    const c = dot(p, k.c) / (w.R * w.R); if (c < 0.2) continue; const D = Math.acos(Math.min(1, c)) * w.R, r = D / k.R; if (r < 1 || r > reach) continue;
    const n = scale(k.c, 1 / len(k.c)), e = Math.hypot(n[0], n[1]) || 1, x = (-n[1] * p[0] + n[0] * p[1]) / e, y = (-n[2] * n[0] * p[0] - n[2] * n[1] * p[1]) / e + e * p[2], a = Math.atan2(y, x), I = k.id | 0, young = Math.exp(-k.n1 / 5e-4);
    let q = 0;
    for (let i = 0; i < 46; i++) {
      const h = hash4(i, 3, 9, I), h2 = hash4(i, 4, 9, I), a0 = (h & 4095) / 4096 * 6.2832 + 0.3 * Math.sin(i), l = (0.25 + 0.75 * ((h >>> 12) & 1023) / 1023) ** 1.4 * reach; if (r > l) continue;
      let d = a - a0 - 0.05 * Math.sin(r * 0.35 + (h2 & 255) / 40) * ((h2 >>> 8) & 255) / 255; d -= 6.2832 * Math.round(d / 6.2832); const off = Math.abs(d) * Math.max(Math.sin(D / w.R) * w.R / k.R, 1), wd = 0.07 + 0.2 * ((h >>> 22) & 255) / 255 + 0.012 * r; if (off > 3 * wd) continue;
      const clot = 0.62 + 0.38 * noise(p[0] / k.R * 1.5, p[1] / k.R * 1.5, p[2] / k.R * 1.5, I + 40) * shown(k.R * 0.7, texel) + 0.3 * noise(p[0] / k.R * 5, p[1] / k.R * 5, p[2] / k.R * 5, I + 41) * shown(k.R * 0.2, texel) + 0.25 * noise(p[0] / k.R * 14, p[1] / k.R * 14, p[2] / k.R * 14, I + 43) * shown(k.R * 0.07, texel);
      q = Math.max(q, Math.exp(-((off / wd) ** 2)) * smooth(l, 0.45 * l, r) * sat(clot + 0.25));
    }
    const near = smooth(4.5, 1.2, r) * smooth(1, 1.5, r) * (0.55 + 0.3 * noise(Math.cos(a) * 5, Math.sin(a) * 5, r, I + 42)); s = Math.max(s, young * Math.max(0.8 * q * smooth(1.2, 2.2, r), near));
  }
  return sat(s);
}
