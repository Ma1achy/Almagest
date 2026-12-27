import { afterEach, expect, it } from 'vitest';
import type { V3 } from '../../../src/core/matter-types';
import { livingPlace } from '../../../src/makers/flora/sites/all';
import { farWood, patchesAt } from '../../../src/kinds/far-wood/index';
import { handOverM, tree, treeOf } from '../../../src/kinds/tree/index';
import { posed, type Corner } from './pose';

afterEach(() => new Promise(r => setTimeout(r, 0)));
const leaf = (c: readonly Corner[]) => { let A = 0; for (let i = 0; i + 2 < c.length; i += 3) { if (!c[i]!.part) continue; const [a, b, d] = [c[i]!.p, c[i + 1]!.p, c[i + 2]!.p], u = b.map((x, k) => x - a[k]!), v = d.map((x, k) => x - a[k]!); A += Math.hypot(u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!) / 2; } return A; };
const stem = [...livingPlace('autumn wood').trees(-60, -60, 60, 60)].map(t => t.stem).find(s => s.S.name === 'oak' && !s.snag && s.age > 0.9 && s.age < 1.1)!, at0 = { frame: 'f', offset: [0, 0, 0] as [number, number, number], turn: [0, 0, 0, 1] as [number, number, number, number] };
it('hands a tree over blade by blade: what the one loses the other gains', () => {
  const near = treeOf(0, at0, stem), [far] = patchesAt(0, at0, [{ stem, at: [0, 0, 0] }]), D = near.data.seenM, crown = { ...near, pieces: near.pieces!.slice(-1), groups: undefined }, said: string[] = []; expect(D).toBeCloseTo(handOverM(far!.data.tallM), 6);
  const sums = [0.7, 0.75, 0.82, 0.88, 0.94, 1, 1.2].map(k => { const from: V3 = [0, 0, -k * D], a = leaf(posed(tree, crown, 1, 1, 1e9, 2, 0n, from)[0]!), b = leaf(posed(farWood, { ...far!, groups: undefined }, 2, 1, 1e9, 0, 0n, from)[0]!); said.push(`${k}: ${a.toFixed(0)} + ${b.toFixed(0)}`); return { k, a, b }; });
  const whole = sums[0]!.a; expect(sums[0]!.b).toBe(0); expect(sums[5]!.a).toBe(0); for (const s of sums) expect(Math.abs((s.a + s.b) / whole - 1), said.join('; ')).toBeLessThan(0.08);
}, 200000);
it('does not change with the level: a tree is as large in the finer one as in the coarser', () => {
  const [far] = patchesAt(0, at0, [{ stem, at: [0, 0, 0] }]), one = { ...far!, groups: undefined }, area = (k: number, l: number) => leaf(posed(farWood, one, l, 1, 1e9, 0, 0n, [0, 0, -k * far!.data.tallM])[0]!), all = area(11, 3);
  for (const [k, l] of [[14, 2], [20, 2], [24, 1], [30, 1], [45, 1]] as const) { const a = area(k, l); expect(Math.abs(a / area(k, l + 1) - 1), `${k} heights, level ${l}`).toBeLessThan(0.02); expect(a / all).toBeGreaterThan(0.6); expect(a / all).toBeLessThan(1.05); }
}, 200000);
it('covers as much of the sky as the near crown, also with the first few of its blades', () => {
  const near = treeOf(0, at0, stem), [far] = patchesAt(0, at0, [{ stem, at: [0, 0, 0] }]), D = near.data.seenM, wide = 1.2 * near.data.reachM, N = 120;
  const share = (c: readonly Corner[]) => { const g = new Uint8Array(N * N); for (let i = 0; i + 2 < c.length; i += 3) { if (!c[i]!.part) continue; const q = [0, 1, 2].map(k => [(c[i + k]!.p[0] / wide + 0.5) * N, (c[i + k]!.p[2] / wide) * N] as const), A = (q[1]![0] - q[0]![0]) * (q[2]![1] - q[0]![1]) - (q[2]![0] - q[0]![0]) * (q[1]![1] - q[0]![1]); if (!A) continue; const x0 = Math.max(0, Math.floor(Math.min(...q.map(p => p[0])))), x1 = Math.min(N - 1, Math.ceil(Math.max(...q.map(p => p[0])))), y0 = Math.max(0, Math.floor(Math.min(...q.map(p => p[1])))), y1 = Math.min(N - 1, Math.ceil(Math.max(...q.map(p => p[1])))); for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const e = (i: number, j: number) => ((q[j]![0] - q[i]![0]) * (y + 0.5 - q[i]![1]) - (q[j]![1] - q[i]![1]) * (x + 0.5 - q[i]![0])) / A; if (e(0, 1) >= 0 && e(1, 2) >= 0 && e(2, 0) >= 0) g[y * N + x] = 1; } } return g.reduce((a, x) => a + x, 0) / N / N; };
  const at = (k: number, l: number) => share(posed(farWood, { ...far!, groups: undefined }, l, 1, 1e9, 0, 0n, [0, 0, -k * far!.data.tallM])[0]!), a = share(posed(tree, { ...near, pieces: near.pieces!.slice(-1), groups: undefined }, 1, 1, 1e9, 2, 0n, [0, 0, -0.7 * D])[0]!);
  for (const [k, l] of [[10.5, 3], [10.5, 2], [16, 2], [24, 1], [32, 1], [45, 1], [80, 1]] as const) { const b = at(k, l); expect(Math.abs(b / a - 1), `${k} heights, level ${l}: ${b} for ${a}`).toBeLessThan(0.16); }
}, 200000);
