// Fringing reef, barrier reef, atoll.
// Cause: warm clear sea, coral that builds up to low tide as fast as an old volcano sinks (Darwin 1842). One slider, the depth sunk since the reef
// began: 0 fringing, a few hundred m barrier with a peak in the lagoon, more: a ring. The outer slope is steep because the reef grows upward.
// Growth is best where waves bring food (windward: broad, high, with grooves), poor inside, so the middle fills slowly: the lagoon.
import { type Region, Rand, clamp, cover, distance, f2, mix, n2, smooth } from '../region.ts';

export interface ReefIn { rim: (a: number) => number; x: number; y: number; island?: Float32Array; sunk: number; wind: number; lagoon: number }   // wind: direction it blows from, rad
export function atoll(r: Region, q: ReefIn): void {
  const { n, dx } = r, N = n * n, g = new Rand(r.seed), inside = (i: number) => { const x = (i % n + 0.5) * dx - q.x, y = (((i / n) | 0) + 0.5) * dx - q.y, a = Math.atan2(y, x); return Math.hypot(x, y) < q.rim(a) * (1 + 0.035 * n2(x / 420, y / 420, r.seed + 1) + 0.012 * n2(x / 90, y / 90, r.seed + 2)); }, out = distance(inside, n, dx), inn = distance(i => !inside(i), n, dx), sand = cover(r, 'sand'), forest = cover(r, 'forest'), foam = cover(r, 'foam'), dark = cover(r, 'dark'), grass = cover(r, 'grass'); void g;
  const pass: number[] = []; for (let k = 0; k < 3; k++) pass.push(q.wind + 3.14 + (g.u() - 0.5) * 3);
  for (let i = 0; i < N; i++) {
    const X = (i % n + 0.5) * dx, Y = (((i / n) | 0) + 0.5) * dx, x = X - q.x, y = Y - q.y, a = Math.atan2(y, x), face = Math.cos(a - q.wind), wide = 330 * (1 + 0.45 * face) * (1 + 0.3 * n2(a * 3, 0.5, 3)), d = inn[i]!, o = out[i]!; let z: number;
    const groove = n2(a * q.rim(a) / 34, 0.5, 6) * smooth(-0.2, 0.5, face);
    if (o > 0) { z = -1.4 - 0.10 * Math.min(o, 70) - 0.62 * Math.max(0, o - 70) * (1 + 0.10 * n2(X / 60, Y / 60, 7)); z += 1.5 * groove * smooth(90, 15, o) - 0; z = Math.max(z, -900); }
    else { const flat = -0.75 + 0.35 * smooth(30, 80, d) * smooth(wide, 80, d) + 0.35 * f2(X, Y, 60, 0.5, 0.5, 2 * dx, 8), t = d - wide, deep = -q.lagoon * smooth(0, 900, t) ** 0.8, heads = 0.75 * smooth(0.95, 1.5, n2(X / 95, Y / 95, 9) + 0.5 * n2(X / 37, Y / 37, 10)); z = t > 0 ? -1.1 + deep : flat; if (t > 60) z = mix(z, -0.9, clamp(heads, 0, 1) * smooth(60, 300, t)); if (t > -60 && t < 300) sand[i] = 1;
      let gap = 0; for (const p of pass) { const e = Math.abs(Math.atan2(Math.sin(a - p), Math.cos(a - p))) * q.rim(a); gap = Math.max(gap, smooth(130, 55, e)); } if (gap > 0) { z = mix(z, -14, gap * smooth(-50, 80, wide + 250 - d)); }
      // islands: storm-thrown rubble and sand on the inner flat, longest to windward, cut by shallow channels
      const isl = smooth(-0.25, 0.5, n2(a * 5.5, 2.5, 12) + 0.55 * face + 0.25 * n2(a * 19, 3.5, 13)) * (1 - gap), mid = wide * 0.62, w = (45 + 75 * isl) * (1 + 0.3 * n2(a * 30, 1.5, 14)), e = Math.abs(d - mid) / Math.max(w, 1); if (isl > 0.12 && e < 1.5) { const up = 2.6 * smooth(1.05, 0.55, e) * smooth(0.12, 0.35, isl) - 0.9 * smooth(1.5, 1.0, e) * 0; z = Math.max(z, -0.85 + 1.35 * up); if (z > 0.75) forest[i] = smooth(0.75, 1.5, z) * 0.97; } }
    if (q.island) { const h = q.island[i]! - q.sunk; if (h > z) { z = h; forest[i] = smooth(1.5, 6, z); grass[i] = 1; sand[i] = smooth(2.5, 1, z); } }
    r.rock[i] = z; r.water[i] = 0; if (z > -30 && z <= 0.4 && !sand[i]) { const live = smooth(-0.2, 0.7, n2(X / 23, Y / 23, 15) + 0.5 * n2(X / 7.5, Y / 7.5, 16) + (o > 0 ? 0.35 : 0)); dark[i] = live * 0.85; sand[i] = 1 - 0; } else if (z > -30) sand[i] = Math.max(sand[i]!, z > 0.4 ? 1 : 0.9); else sand[i] = 1;
    const edge = o > 0 ? o : d, ph = (o > 0 ? o : -d) / 30 + 0.35 * n2(a * 60, 0.5, 31); foam[i] = clamp(smooth(-0.55, 0.45, face) * (smooth(26, 4, edge) + 0.55 * smooth(0.55, 0.95, ph - Math.floor(ph)) * smooth(140, 20, edge)) + 0.25 * smooth(16, 2, edge), 0, 1); r.silt[i] = 0;
  }
}
