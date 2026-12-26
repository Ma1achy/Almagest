// The gas the chip read round a region (capture job {gas: true}) against the processor's, at the same points. argv: files
import { readFileSync } from 'node:fs';
import { scene } from '../nebular/craft/region';
import { birthGas } from '../../src/makers/galaxy/scene/hii-clusters';
import { sceneDust, sceneField } from '../../src/makers/galaxy/physics/gas/birthplace';
const s = scene() as any, exact = sceneField(sceneDust(s.ctx)), N = 32, S = 48;
const dir = (x: number, y: number) => { const a = 2 * x - 1, b = 2 * y - 1, z = 1 - Math.abs(a) - Math.abs(b), q = z >= 0 ? [a, b, z] : [(1 - Math.abs(b)) * (a >= 0 ? 1 : -1), (1 - Math.abs(a)) * (b >= 0 ? 1 : -1), z], l = Math.hypot(...q); return { d: q.map(v => v / l) as [number, number, number], solid: l ** -3 }; };
for (const file of process.argv.slice(2)) {
  const { job, gas, state } = JSON.parse(readFileSync(file, 'utf8')), at = job.slice(0, 3), c = s.clusters.reduce((a: any, b: any) => Math.hypot(...b.centre.map((x: number, i: number) => x - at[i])) < Math.hypot(...a.centre.map((x: number, i: number) => x - at[i])) ? b : a);
  const off = Math.hypot(...c.centre.map((x: number, i: number) => x - at[i])) * s.pc, own = birthGas(c, s.pc, exact as any, s.mean, s.kept).density, rMax = job[10], edge = (k: number) => .05 * Math.exp(k / S * Math.log(rMax / .05));
  const rows: { out: boolean; e: number; n: number }[] = [];
  for (let t = 0; t < N * N; t += 7) {
    const { d, solid } = dir((t % N + .5) / N, (Math.floor(t / N) + .5) / N), wide = Math.sqrt(4 * Math.PI * solid / (Math.PI * N * N));
    for (let k = 20; k < S; k++) {
      const r = Math.sqrt(edge(k) * edge(k + 1)), mean = state[0], w = Math.max(wide * r, Math.max(mean - r, 0) * Math.min(1, 1 / 3 + 2 * job[26] / Math.max(mean, 1e-6)));
      rows.push({ out: r > 1.3 * mean, e: Math.log(gas[t * S + k] / own(d, r, w)), n: gas[t * S + k] });
    }
  }
  for (const out of [true, false]) { const v = rows.filter(r => r.out === out).map(r => Math.abs(r.e)).sort((a, b) => a - b), q = (p: number) => (100 * v[Math.floor(p * (v.length - 1))]!).toFixed(1); console.log(file.split('/').pop(), c.id, 'off pc', off.toFixed(3), out ? 'past the front (same widths)' : 'inside (width from the final mean front)', 'points', v.length, 'difference %, 50/90/99/100', q(.5), q(.9), q(.99), q(1)); }
}
