// Density of the ionised gas as its light weighs it, region by region: ours.
import { region, scene, unpicked } from '../nebular/craft/region';
import { shellVolume } from '../../src/makers/galaxy/physics/nebular/front';
import { ALPHA_B, PC_CM } from '../../src/makers/galaxy/physics/gas/ionisation';
const s = scene() as any, n = Number(process.env.N ?? 32), list = unpicked(s, Number(process.env.COUNT ?? 24));
const q = (a: [number, number][], p: number) => { a.sort((x, y) => x[0] - y[0]); const t = a.reduce((k, x) => k + x[1], 0); let c = 0; for (const x of a) { c += x[1]; if (c >= p * t) return x[0]; } return a[a.length - 1]![0]; };
for (const c of list) {
  const own = (c as any).clump; if (own) console.log(' clump', own.mass.toFixed(0), 'Msun R', own.radius.toFixed(2), 'column', own.column.toFixed(0), 'reach', own.reach.toFixed(1), 'from', own.from.toFixed(1), 'middle', (Math.hypot(...own.at.map((x: number, a: number) => x - c.centre[a]!)) * s.pc).toFixed(2), 'pc off', 'A', own.pull.toFixed(1));
  const g = region(s, c, false, n), m = g.map, d: [number, number][] = [];
  for (let t = 0; t < n * n; t++) { const J = m.absorbed[t]! * m.qH / (4 * Math.PI * (m.R[t]! * PC_CM) ** 3 * Math.max(shellVolume(m.K[t]!, m.w[t]!), 1e-5)); d.push([Math.sqrt(J / ALPHA_B), m.solid[t]! * m.absorbed[t]!]); }
  const R = Array.from(m.R).map((r, t) => [r, m.solid[t]!] as [number, number]);
  console.log(c.id, 'Q49', (c.q / 1e49).toFixed(2), 'age', c.ageMyr.toFixed(1), 'R', m.meanR.toFixed(1), 'R 5/50/95 %', [.05, .5, .95].map(p => q(R, p).toFixed(1)).join(' '), 'closed', Array.from(m.closed).reduce((a, x, t) => a + x * m.solid[t]!, 0).toFixed(2), 'n by light 5/50/95/99 %', [.05, .5, .95, .99].map(p => q(d, p).toFixed(0)).join(' '), 'n rms x D', (m.nII * 2 * m.meanR).toFixed(0), 'gas at .1 .3 1 3 pc', [.1, .3, 1, 3].map(r => { let a = 0; for (let i = 0; i < 60; i++) { const z = 1 - (2 * i + 1) / 60, f = 2.4 * i, w = Math.sqrt(1 - z * z); a += g.cloud.density([w * Math.cos(f), w * Math.sin(f), z], r, .3 * r) / 60; } return a.toFixed(0); }).join(' '));
}
