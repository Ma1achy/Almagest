// Cause: a vanished ice sheet over soft ground. Drumlins: a wave in the sliding bed, 250 to 1000 m long, 120 to 300 m wide, 0.5 to 40 m high
// (Clark et al. 2009, PRIOR), blunt end up the flow. Esker: gravel of a tunnel river, winding, keeping its way over hills. Kettles: buried ice melted.
import { type Region, clamp, cover, fractalNoise2D, hash2D, noise2D, smooth, spread } from '../region.ts';
import { along, lazy } from '../channels/meander.ts';

// source: Clark et al. 2009, blunt end faces up the ice flow.
export function drumlin(seed: number) {
  const lengthM = 260 + 330 * ((seed & 255) / 255);
  return { lengthM, widthM: lengthM * (0.24 + 0.10 * ((seed >>> 8) & 255) / 255), heightM: 6 + 24 * ((seed >>> 16) & 255) / 255 };
}

export function drumlinProfile(x: number, y: number) {
  const along = Math.abs(x / (x < 0 ? 0.62 : 1));
  if (along >= 1 || Math.abs(y) >= 1.6) return 0;
  const span = Math.sqrt(1 - along * along) * (x > 0 ? 1 - 0.35 * x : 1) + 1e-3;
  const crest = Math.max(0, 1 - (y / span) ** 2);
  return crest * crest * (0.35 + 0.65 * crest) * (1 - along * along) ** 0.6 * 1.1;
}

export function till(r: Region, q: { flow: number; esker: boolean; kettles: number; end: number }): void {
  const { n, dx } = r, N = n * n, S = n * dx, cs = Math.cos(q.flow), sn = Math.sin(q.flow), grass = cover(r, 'grass'), forest = cover(r, 'forest'), reed = cover(r, 'reed'), gravel = cover(r, 'gravel'), CX = 620, CY = 250, z = new Float32Array(N);
  for (let i = 0; i < N; i++) { const X = (i % n + 0.5) * dx, Y = (((i / n) | 0) + 0.5) * dx, u = X * cs + Y * sn, v = Y * cs - X * sn + 60 * noise2D(u0(X, S), Y / 2600, 3), a = Math.floor(u / CX), b = Math.floor(v / CY); let h = 0; for (let k = b - 1; k <= b + 1; k++) for (let j = a - 1; j <= a + 1; j++) { const g = hash2D(j, k, r.seed), g2 = hash2D(k, j, r.seed + 1); if ((g & 255) < 40) continue; const x0 = (j + 0.5 + 0.7 * (((g >>> 8) & 255) / 255 - 0.5) + (k & 1) * 0.5) * CX, y0 = (k + 0.5 + 0.6 * (((g >>> 16) & 255) / 255 - 0.5)) * CY, shape = drumlin(g2); h = Math.max(h, shape.heightM * drumlinProfile((u - x0) / shape.lengthM, (v - y0) / shape.widthM)); }
    const pond = smooth(0.75, 1.5, noise2D(X / 240, Y / 240, r.seed + 5) + 0.35 * noise2D(X / 70, Y / 70, r.seed + 6)) * q.kettles * (h > 2 ? 0.2 : 1); z[i] = 20 + 5 * noise2D(X / 1900, Y / 1900, 7) + h + 1.2 * fractalNoise2D(X, Y, 260, 0.5, 0.6, 20, 8) - 8 * pond; grass[i] = 1; }
  if (q.esker) { const best = new Float32Array(N), st = new Int32Array(N).fill(-1); along(r, lazy(r, S * 0.47, 330, 1500), 60, (i, o, s) => { const w = 26 * (1 + 0.3 * noise2D(s * 0.09, 0.5, 9)), e = Math.abs(o) / w, H = 15 * (1 + 0.45 * noise2D(s * 0.06, 2.5, 9)) * smooth(-1.2, -0.8, noise2D(s * 0.025, 4.5, 9)); if (e < 1) { z[i] = Math.max(z[i]!, 22 + 3 * noise2D(s * 0.03, 1, 7) - 3 + H * (1 - e * e) ** 0.8); gravel[i] = 0.5 * smooth(0.8, 0.2, e); } }, best, st, 0); }
  for (let i = 0; i < N; i++) { const X = (i % n + 0.5) * dx, Y = (((i / n) | 0) + 0.5) * dx, lv = 16.6 + 3.2 * noise2D(X / 1900, Y / 1900, 7) * 1.4; r.rock[i] = z[i]! - 4; r.soil[i] = 4; if (z[i]! < lv + 1.5) r.water[i] = lv; r.silt[i] = 0.005; reed[i] = smooth(lv + 1.0, lv + 0.2, z[i]!); const wood = fractalNoise2D(X, Y, 700, 0.75, 0.5, 40, 12); forest[i] = clamp(smooth(0.25, 0.6, wood) + (gravel[i]! > 0.05 ? 0.8 : 0), 0, 0.95) * smooth(lv + 0.4, lv + 1.2, z[i]!); }
  spread(r, 2);
}
const u0 = (x: number, S: number) => x / S * 2;
