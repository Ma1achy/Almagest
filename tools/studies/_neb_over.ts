const T0 = performance.now();
import { scene } from '../nebular/craft/region';
import { gathered, drawnGas } from '../../src/makers/galaxy/physics/gas/gather';
import { sceneDust, sceneField } from '../../src/makers/galaxy/physics/gas/birthplace';
const s = scene() as any; console.log('scene s', ((performance.now() - T0) / 1000).toFixed(1)); const all: any[] = [];
for (const c of s.clusters) for (const g of [c.clump, c.gather]) if (g?.pull > 0) all.push(g);
const F = sceneField(sceneDust(s.ctx)), hist: Record<string, number> = {}; let own = 0, n = 0; const ln: number[][] = [[], [], []];
const med = (a: number[]) => [.16, .5, .84].map(p => [...a].sort((x, y) => x - y)[Math.floor(p * a.length)]!.toFixed(2)).join(' ');
for (const c of s.clusters) {
  if (c.ageMyr > 5) continue; n++;
  const at = all.map(g => ({ g, d: Math.hypot(...g.at.map((x: number, a: number) => x - c.centre[a])) * s.pc })), meet = at.filter(x => x.d < x.g.reach).map(x => ({ ...x, f: Math.abs(Math.log(Math.max(1e-6, gathered(x.g, Math.max(1, x.d)).dense))), shift: gathered(x.g, x.d).from - x.d }));
  const big = meet.filter(x => x.f > .05 || x.shift > 1); hist[big.length] = (hist[big.length] ?? 0) + 1;
  if (!c.clump || (c.gathers ?? []).includes(c.clump)) own++;
  const val = (l: any[]) => { const o = drawnGas(l, c.centre, s.pc); return Math.log10(Math.max(1e-6, o.dense * F(o.from as any, 1.5 / s.pc, o.drawn) * s.mean(o.from))); };
  const home = all.filter(g => !g.edge && Math.hypot(...g.at.map((x: number, a: number) => x - c.cloudAt[a])) * s.pc < 1);
  ln[0]!.push(val(home)); ln[1]!.push(val((c.gathers ?? []).filter((g: any) => !g.edge))); ln[2]!.push(val(meet.map(x => x.g).sort((a, b) => (b.edge ? 1 : 0) - (a.edge ? 1 : 0)).filter((g: any) => !g.edge)));
}
console.log('clusters', n, 'keep own clump', own, 'clouds and clumps that matter at the cluster', JSON.stringify(hist));
console.log('log10 n at the cluster (16/50/84): own cloud alone', med(ln[0]!), '| the eight kept', med(ln[1]!), '| every cloud', med(ln[2]!));
