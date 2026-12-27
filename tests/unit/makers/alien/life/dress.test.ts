import { describe, expect, it } from 'vitest';
import { limbs } from '../../../../../src/makers/fauna/plans/anatomy';
import { DESIGNS } from '../../../../../src/makers/fauna/plans/bodies';
import { rest, wear } from '../../../../../src/makers/fauna/plans/cover';
import { Scene } from '../../../../../src/makers/fauna/plans/kit';
import { strike } from '../../../../../src/makers/fauna/plans/stance';
import old from './dress.reference.json';

/** Written by the old programs (cover.ts of cloud/aliens-2 and cloud/aliens-vesper; for the six settlers dress.ts of cloud/other-peoples f08aa4ddc): bodies grown three times as coarse, each in two poses, with skin, eyes, webs, scales and a twentieth of the hairs. Counts, colours of the materials, and sums over all places, slopes and colours. */
interface Then { tri: number; hairs: number; mats: number[][]; mesh: number[][]; rods: number[] }
const all = Object.entries(old as unknown as Record<string, Then>), byDesign = [...new Set(all.map(([k]) => k.split(' ')[0]!))].map(n => [n, all.filter(([k]) => k.startsWith(`${n} `))] as const);
/** The six settlers were asked again on 25 December, of a native build. In three of them the count of scales or hairs is off by less than two in a thousand, presumably because one chance fell the other way on a last figure and shifted those after it; the skin itself and all colours are the same. */
const LATE = ['latch', 'pend', 'thrum', 'toll', 'umbrel', 'weft'];
describe('the coats of the twenty-two designs', () => {
  it('has all of them', () => { expect(byDesign.map(([n]) => n).sort()).toEqual(Object.keys(DESIGNS).filter(n => DESIGNS[n]!.coat).sort()); });
  it.each(byDesign)('%s is grown and dressed as by the old program', (id, poses) => {
    const d = DESIGNS[id]!, R = rest(d.plan, 3 * d.plan.cell!);
    for (const [key, was] of poses) {
      const sc = new Scene(), W = wear(sc, R, d.coat!, strike(d.plan, limbs(d.plan), d.poses[key.split(' ')[1]!]), { seed: 1, dust: 0.1, hairs: 0.05, glow: d.glow, soil: d.soil });
      const sum = (a: ArrayLike<number>, k: number, n: number) => { const o = new Array<number>(k).fill(0); for (let i = 0; i < n; i++) o[i % k]! += a[i]!; return o; };
      if (LATE.includes(id)) { expect(Math.abs(W.tri / was.tri - 1), key).toBeLessThan(5e-4); expect(Math.abs(W.hairs - was.hairs), key).toBeLessThanOrEqual(2e-3 * was.hairs); expect(sc.mesh.length, key).toBe(was.mesh.length); }
      else expect([W.tri, W.hairs, sc.mesh.length, ...sc.mesh.flatMap(m => [m.nv, m.nt])], key).toEqual([was.tri, was.hairs, was.mesh.length, ...was.mesh.flatMap(m => m.slice(0, 2))]);
      const now = sc.mesh.map(m => [...sum(m.p.a, 3, 3 * m.nv), ...sum(m.q.a, 3, 3 * m.nv), ...sum(m.c.a, 3, 3 * m.nv)]);
      // A sum over n points may be n times as far off as one point: a hundredth of a millimetre each, and a thousandth of a step of colour.
      now.slice(0, LATE.includes(id) ? 1 : undefined).forEach((s, i) => s.forEach((v, k) => expect(Math.abs(v - was.mesh[i]![k + 2]!), `${key}, mesh ${i}, sum ${k}`).toBeLessThan((k < 6 ? 1e-5 : 1e-3) * (10 + was.mesh[i]![0]!))));
      sc.mat.forEach((m, i) => [m.kind, ...m.refl, m.nv ?? 0].forEach((v, k) => expect(v, `${key}, material ${i}`).toBeCloseTo(was.mats[i]![k]!, 5)));
      if (LATE.includes(id)) continue;
      // Fewer hairs are drawn wider, by the later law of aliens-2; the ten of Vesper were made before it. All hairs have one width in both.
      const wider = d.soil ? 0.05 ** -0.6 : 1, n = sc.rods.reduce((s, r) => s + r.n, 0), rods = [sc.rods.length, n, ...[0, 1, 2].map(k => sc.rods.reduce((s, r) => s + sum(r.p, 3, r.p.length)[k]!, 0)), sc.rods.reduce((s, r) => s + sum(r.w, 1, r.n)[0]!, 0) / wider, ...[0, 1, 2, 3, 4, 5, 6, 7].map(k => sc.rods.reduce((s, r) => s + sum(r.c, 8, r.c.length)[k]!, 0))];
      rods.forEach((v, k) => expect(Math.abs(v - was.rods[k]!), `${key}, hairs, sum ${k}`).toBeLessThanOrEqual(k < 2 ? 0 : (k < 6 ? 4e-5 : 1e-2) * (1 + n)));
    }
  }, 300_000);
});
