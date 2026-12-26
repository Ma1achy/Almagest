// Gas round each cluster as the maps see it: disc alone, cloud, clump and cloud.
import { scene, unpicked } from '../nebular/craft/region';
import { drawnGas } from '../../src/makers/galaxy/physics/gas/gather';
const s = scene() as any, seen = unpicked(s, Number(process.env.COUNT ?? 6)) as any[];
for (const c of seen) {
  const all = c.gathers ?? [], own = c.clump, clouds = all.filter((g: any) => !g.edge);
  const n = (list: any[], r: number, at = c.centre) => { let a = 0; const N = 200, u = 1 / s.pc; for (let i = 0; i < N; i++) { const z = 1 - (2 * i + 1) / N, f = 2.4 * i, w = Math.sqrt(1 - z * z), p = [at[0] + r * u * w * Math.cos(f), at[1] + r * u * w * Math.sin(f), at[2] + r * u * z], o = drawnGas(list, p as any, s.pc); a += o.dense * s.field(o.from[0], o.from[1], o.from[2], .3 * r * u, undefined, .3 * r * u, o.drawn) * s.mean(o.from) / N; } return a; };
  console.log(c.id, 'age', c.ageMyr.toFixed(1), 'gathers', all.length, 'has own', all.includes(own), 'clump', own ? `${own.pull.toFixed(0)} R ${own.radius.toFixed(1)} from ${own.from.toFixed(0)} reach ${own.reach.toFixed(0)}` : 'none', 'Msun', c.massMsun.toFixed(0), 'mean', s.mean(c.centre).toFixed(1), 'site', (Math.hypot(...c.cloudAt.map((x: number, a: number) => x - c.centre[a])) * s.pc).toFixed(0), 'cloud pull', c.gather?.pull?.toFixed(0), 'dist to cloud pc', clouds.map((g: any) => (Math.hypot(...g.at.map((x: number, a: number) => x - c.centre[a])) * s.pc).toFixed(0) + '/' + g.radius.toFixed(0) + '/' + g.reach.toFixed(0)).join(' '));
  for (const [k, l] of [['disc', []], ['cloud', clouds], ['both', all]] as any) console.log('   ', k, [.3, 1, 3, 6, 10, 20, 40].map(r => n(l, r).toFixed(1)).join(' '));
}
