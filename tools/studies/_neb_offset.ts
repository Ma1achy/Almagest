// How far young regions stand downstream of the molecular ridge, by age, and that gathering keeps the gas.
import { scene } from '../nebular/craft/region';
import { gathered } from '../../src/makers/galaxy/physics/gas/gather';
import { evalSpiralKinematics } from '../../src/makers/galaxy/subsystems/galaxy-field';
const s = scene() as any, k = s.gas.kpcPerUnit, N = 1440;
const rows: { age: number; off: number; law: number; r: number }[] = [];
for (const c of s.clusters) {
  const R = Math.hypot(c.centre[0], c.centre[1]), r = R * k, phi = Math.atan2(c.centre[1], c.centre[0]);
  if (r < 4 || r > 12) continue;
  const kin = evalSpiralKinematics(s.ctx, R), dir = Math.sign(kin.driftPerUnitTime) || 1;
  const v = Array.from({ length: N }, (_, i) => s.gas.sigma('H2', r, 2 * Math.PI * i / N)), sin = s.ctx.tanPitch / Math.hypot(1, s.ctx.tanPitch);
  const mean = v.reduce((a: number, b: number) => a + b, 0) / N; let best = 1e9;
  for (let i = 0; i < N; i++) if (v[i] > 1.2 * mean && v[i] >= v[(i + 1) % N] && v[i] > v[(i + N - 1) % N]) {
    const d = dir * Math.atan2(Math.sin(phi - 2 * Math.PI * i / N), Math.cos(phi - 2 * Math.PI * i / N));
    if (Math.abs(d) < Math.abs(best)) best = d;
  }
  if (Math.abs(best) > 3) continue;
  rows.push({ age: c.ageMyr, off: best * r * 1000 * Math.abs(sin), law: Math.abs(kin.driftPerUnitTime) * c.ageMyr / 20 * r * 1000 * Math.abs(sin), r });
}
const q = (a: number[], p: number) => { const b = [...a].sort((x, y) => x - y); return b[Math.min(b.length - 1, Math.floor(p * b.length))] ?? NaN; };
console.log('regions', rows.length, 'pitch deg', (Math.atan(s.ctx.tanPitch) * 180 / Math.PI).toFixed(1), 'pattern', s.ctx.omegaPattern);
for (const r of [4, 6, 8, 10]) { const kin = evalSpiralKinematics(s.ctx, r / k); console.log('r', r, 'omega', kin.omega.toFixed(1), 'minus pattern', kin.deltaOmega.toFixed(1), 'pc per Myr across the arm', (Math.abs(kin.driftPerUnitTime) / 20 * r * 1000 * Math.sin(Math.atan(s.ctx.tanPitch))).toFixed(0)); }
for (const [a, b] of [[0, 1], [1, 2], [2, 3], [3, 4], [4, 6], [6, 8], [8, 12]]) { const g = rows.filter(x => x.age >= a! && x.age < b!); console.log(`age ${a}-${b}`, 'n', g.length, 'offset pc 25/50/75', [.25, .5, .75].map(p => q(g.map(x => x.off), p).toFixed(0)).join(' '), 'mean', (g.reduce((t, x) => t + x.off, 0) / g.length).toFixed(0), 'speed x age, median', q(g.map(x => x.law), .5).toFixed(0)); }
let worst = 0, folds = 0, n = 0, far = 0;
for (const c of s.clusters) for (const g of [c.gather, c.clump]) if (g?.pull > 0) {
  n++; const end = gathered(g, g.reach * (1 - 1e-9)); worst = Math.max(worst, Math.abs(end.from / g.reach - 1)); far = Math.max(far, g.reach);
  let was = 0, sum = 0, y0 = 0; const M = 4000;
  for (let i = 1; i <= M; i++) { const y = g.reach * i / M, m = gathered(g, .5 * (y + y0)); if (m.from < was) folds++; was = m.from; sum += m.dense * (y ** 3 - y0 ** 3); y0 = y; }
  worst = Math.max(worst, Math.abs(sum / g.reach ** 3 - 1));
}
console.log('clouds and clumps', n, 'largest error of the mass within the edge', worst.toExponential(1), 'folds', folds, 'largest reach pc', far.toFixed(0));
