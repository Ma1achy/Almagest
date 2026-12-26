// Scabland: basalt plain torn by the sudden emptying of an ice-dammed lake.
// Cause: a dam of ice or rubble that fails above jointed lava, on Earth or Mars. Water tens of metres deep plucks columns where it runs fastest,
// in braided channels among islands streamlined to a length near three times their width (Baker, PRIOR); dry falls at steps, plunge lakes, giant ripples.
import { type Region, cover, f2, mix, n2, smooth } from '../region.ts';

export function scabland(r: Region, q: { depth: number; step: number }): void {
  const { n, dx } = r, N = n * n, S = n * dx, W = 520, sand = cover(r, 'gravel'), grass = cover(r, 'grass'), deb = cover(r, 'debris');
  for (let i = 0; i < N; i++) { const X = (i % n + 0.5) * dx, Y = (((i / n) | 0) + 0.5) * dx, path = S / 2 + 520 * n2(X / 3600, 0.5, r.seed), half = 1500 + 300 * n2(X / 2300, 5.5, r.seed), e = Math.abs(Y - path) / half;
    // islands: noise drawn out three to one along the flow, round upstream, tapering down
    const bend = 180 * n2(X / 1500, Y / 1500, r.seed + 1), isl = n2(X / (W * 3), (Y + bend) / W, r.seed + 2) + 0.45 * n2(X / (W * 1.1), (Y + bend) / (W * 0.42), r.seed + 3), run = smooth(1.05, 0.9, e) * smooth(0.55, 0.22, isl), core = run * smooth(0.0, -0.9, isl);
    const lip = Math.floor((X - 380 * n2(Y / 520, 1.5, r.seed + 4) - 120 * n2(Y / 170, 2.5, r.seed + 5) + 500 * core) / 1900), high = 300 + 12 * n2(X / 2100, Y / 2100, r.seed + 6) + 5 * n2(X / 600, Y / 600, r.seed + 7), floor = high - q.depth * (0.55 + 0.9 * core) - q.step * lip * 0.55 + 9;
    const benches = (h: number) => { const t = h / 14, k = Math.floor(t); return (k + smooth(0.35, 0.65, t - k)) * 14; }, pits = -13 * smooth(0.9, 1.7, n2(X / 130, Y / 95, r.seed + 8) + 0.6 * core) * run, knobs = 9 * Math.max(0, n2(X / 48, Y / 40, r.seed + 9)) * run; let z = mix(high, benches(Math.min(high - 6, floor + knobs)) + pits, run);
    const bar = smooth(0.35, 0.8, n2(X / 900, Y / 260, r.seed + 10)) * run * (1 - core) * smooth(0.12, 0.3, e), rip = 2.6 * Math.cos((X + 26 * n2(X / 260, Y / 190, r.seed + 11)) / 62 * 6.2832) * bar; z += bar * 9 + rip; sand[i] = bar; const loess = 1 - run; grass[i] = Math.max(loess, 0.55 * bar) ; deb[i] = 0; r.rock[i] = z; if (pits < -5) { r.water[i] = benches(floor) - 5.5; r.silt[i] = 0.01; } void f2; }
}
