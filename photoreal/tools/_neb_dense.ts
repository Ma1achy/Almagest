// Density of the ionised gas as its light weighs it, region by region: ours, and with a bound clump of its own round each cluster.
import { region, scene, unpicked } from './nebular/craft/region';
import { gather, drawnGas } from '../src/photometric/physics/gas/gather';
import { ALPHA_B, PC_CM, shellVolume } from '../src/photometric/physics/nebular/front';
const s = scene() as any, n = Number(process.env.N ?? 32), list = unpicked(s, Number(process.env.COUNT ?? 24)), CLUMP = Number(process.env.CLUMP ?? 0);
const q = (a: [number, number][], p: number) => { a.sort((x, y) => x[0] - y[0]); const t = a.reduce((k, x) => k + x[1], 0); let c = 0; for (const x of a) { c += x[1]; if (c >= p * t) return x[0]; } return a[a.length - 1]![0]; };
for (const c of list) {
  if (CLUMP) {
    const own = c.gathers ?? [], M = c.massMsun / 0.3, R = (M / CLUMP) ** (1 / 1.67);   // M = CLUMP R^1.67
    const S = M / (Math.PI * R * R), k = 32 / 1e2;                                       // boundColumn = .32 sqrt(P/k)
    const mean = (p: readonly number[], w: number) => { const o = drawnGas(own, p as any, s.pc); return o.dense * s.field(o.from[0], o.from[1], o.from[2], w, undefined, w, o.drawn) * s.mean(o.from); };
    c.gathers = [gather(c.centre as any, M, (S / k) ** 2, s.pc, mean), ...own];
    const g = c.gathers[0]!; console.log(' clump', M.toFixed(0), 'Msun R', g.radius.toFixed(2), 'column', g.column.toFixed(0), 'reach', g.reach.toFixed(1), 'from', g.from.toFixed(1));
  }
  const g = region(s, c, false, n), m = g.map, d: [number, number][] = [];
  for (let t = 0; t < n * n; t++) { const J = m.absorbed[t]! * m.qH / (4 * Math.PI * (m.R[t]! * PC_CM) ** 3 * Math.max(shellVolume(m.K[t]!, m.w[t]!), 1e-5)); d.push([Math.sqrt(J / ALPHA_B), m.solid[t]! * m.absorbed[t]!]); }
  const R = Array.from(m.R).map((r, t) => [r, m.solid[t]!] as [number, number]);
  console.log(c.id, 'Q49', (c.q / 1e49).toFixed(2), 'age', c.ageMyr.toFixed(1), 'R', m.meanR.toFixed(1), 'R 5/50/95 %', [.05, .5, .95].map(p => q(R, p).toFixed(1)).join(' '), 'closed', Array.from(m.closed).reduce((a, x, t) => a + x * m.solid[t]!, 0).toFixed(2), 'n by light 5/50/95/99 %', [.05, .5, .95, .99].map(p => q(d, p).toFixed(0)).join(' '), 'gas at .1 .3 1 3 pc', [.1, .3, 1, 3].map(r => { let a = 0; for (let i = 0; i < 60; i++) { const z = 1 - (2 * i + 1) / 60, f = 2.4 * i, w = Math.sqrt(1 - z * z); a += g.cloud.density([w * Math.cos(f), w * Math.sin(f), z], r, .3 * r) / 60; } return a.toFixed(0); }).join(' '));
}
