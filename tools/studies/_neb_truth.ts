// The gas density at which stars form if they form as n^1.5 everywhere in a cloud: brute sampling, against the places the clusters got.
import { scene } from '../nebular/craft/region';
import { drawnGas } from '../../src/makers/galaxy/physics/gas/gather';
const s = scene() as any, seen = new Set(), out: number[][] = [[], [], []], W = Number(process.env.WIDTH ?? 1);
const all = s.clusters.flatMap((c: any) => c.gather?.pull > 0 ? [c.gather] : []);
const clouds = all.filter((_: any, i: number) => i % Math.ceil(all.length / 25) === 0);
const med = (a: number[]) => [.16, .5, .84].map(p => [...a].sort((x, y) => x - y)[Math.floor(p * a.length)]!.toFixed(2)).join(' ');
let r = 1; const rnd = () => (r = r * 16807 % 2147483647) / 2147483647;
for (const g of clouds) {
  const near = all.filter((o: any) => Math.hypot(...o.at.map((x: number, a: number) => x - g.at[a])) * s.pc < o.reach + g.radius + 200);
  const val = (p: any) => { const o = drawnGas(near, p, s.pc); return o.dense * s.field(o.from[0], o.from[1], o.from[2], W / s.pc, undefined, W / s.pc, o.drawn) * s.mean(o.from); };
  const v: number[] = [];
  for (let i = 0; i < 12000; i++) { const z = 2 * rnd() - 1, f = 6.2832 * rnd(), q = Math.sqrt(1 - z * z), R = g.radius * Math.cbrt(rnd()) / s.pc; v.push(val([g.at[0] + R * q * Math.cos(f), g.at[1] + R * q * Math.sin(f), g.at[2] + R * z])); }
  v.sort((a, b) => a - b); const w = v.map(x => x ** 1.5), tot = w.reduce((a, b) => a + b, 0); let c = 0, m = v[0]!; for (let i = 0; i < v.length; i++) { c += w[i]!; if (c > tot / 2) { m = v[i]!; break; } }
  let cm = 0, mm = v[0]!; const tm = v.reduce((a, b) => a + b, 0); for (const x of v) { cm += x; if (cm > tm / 2) { mm = x; break; } }
  const own = s.clusters.filter((k: any) => Math.hypot(...k.cloudAt.map((x: number, a: number) => x - g.at[a])) * s.pc < 1).map((k: any) => Math.log10(Math.max(1e-6, val(k.centre))));
  out[0]!.push(Math.log10(m)); out[1]!.push(Math.log10(mm)); out[2]!.push(...own);
  console.log('R', g.radius.toFixed(0), 'mean n', (tm / v.length).toFixed(1), 'half the mass above', mm.toFixed(0), 'half the stars (n^1.5) above', m.toFixed(0), 'clusters', own.length, own.length ? 'median ' + (10 ** own.sort((a: number, b: number) => a - b)[own.length >> 1]!).toFixed(1) : '');
}
console.log('log n where stars form', med(out[0]!), '| half mass', med(out[1]!), '| clusters', med(out[2]!));
