import { describe, expect, it } from 'vitest';
import { limbs } from '../../../../../../src/makers/life/fauna/plans/anatomy';
import { DESIGNS } from '../../../../../../src/makers/life/fauna/plans/bodies';
import { rest, wear } from '../../../../../../src/makers/life/fauna/plans/cover';
import { Scene } from '../../../../../../src/makers/life/fauna/plans/kit';
import { strike } from '../../../../../../src/makers/life/fauna/plans/stance';
import old from './dress.reference.json';

// source: cloud/aliens-2, cloud/aliens-vesper cover.ts; cloud/other-peoples f08aa4ddc dress.ts
const all = Object.entries(old), byDesign = [...new Set(all.map(([k]) => k.split(' ')[0]!))].map(n => [n, all.filter(([k]) => k.startsWith(`${n} `))] as const);
const LATE = ['latch', 'pend', 'thrum', 'toll', 'umbrel', 'weft'];

function sum(values: ArrayLike<number>, channels: number, length: number): number[] {
  const totals = new Array<number>(channels).fill(0);
  for (let i = 0; i < length; i++) totals[i % channels]! += values[i]!;
  return totals;
}

function hairSums(scene: Scene, wider: number): number[] {
  let count = 0, width = 0;
  const positions = [0, 0, 0], colours = new Array<number>(8).fill(0);
  for (const rod of scene.rods) {
    count += rod.n;
    width += sum(rod.w, 1, rod.n)[0]!;
    sum(rod.p, positions.length, rod.p.length).forEach((v, k) => positions[k]! += v);
    sum(rod.c, colours.length, rod.c.length).forEach((v, k) => colours[k]! += v);
  }
  return [scene.rods.length, count, ...positions, width / wider, ...colours];
}

export function checkCoats(first: number, last: number): void {
  describe('the coats of the twenty-two designs', () => {
    if (first === 1) it('has all of them', () => { expect(byDesign.map(([n]) => n).sort()).toEqual(Object.keys(DESIGNS).filter(n => DESIGNS[n]!.coat).sort()); });
    it.each(byDesign.slice(first - 1, last))('%s is grown and dressed as by the old program', (id, poses) => {
      const d = DESIGNS[id]!, R = rest(d.plan, 3 * d.plan.cell!), bones = limbs(d.plan);
      for (const [key, was] of poses) {
        const sc = new Scene(), W = wear(sc, R, d.coat!, strike(d.plan, bones, d.poses[key.split(' ')[1]!]), { seed: 1, dust: 0.1, hairs: 0.05, glow: d.glow, soil: d.soil });
        if (LATE.includes(id)) { expect(Math.abs(W.tri / was.tri - 1), key).toBeLessThan(5e-4); expect(Math.abs(W.hairs - was.hairs), key).toBeLessThanOrEqual(2e-3 * was.hairs); expect(sc.mesh.length, key).toBe(was.mesh.length); }
        else expect([W.tri, W.hairs, sc.mesh.length, ...sc.mesh.flatMap(m => [m.nv, m.nt])], key).toEqual([was.tri, was.hairs, was.mesh.length, ...was.mesh.flatMap(m => m.slice(0, 2))]);
        const now = sc.mesh.map(m => [...sum(m.p.a, 3, 3 * m.nv), ...sum(m.q.a, 3, 3 * m.nv), ...sum(m.c.a, 3, 3 * m.nv)]);
        now.slice(0, LATE.includes(id) ? 1 : undefined).forEach((s, i) => s.forEach((v, k) => expect(Math.abs(v - was.mesh[i]![k + 2]!), `${key}, mesh ${i}, sum ${k}`).toBeLessThan((k < 6 ? 1e-5 : 1e-3) * (10 + was.mesh[i]![0]!))));
        sc.mat.forEach((m, i) => [m.kind, ...m.refl, m.nv ?? 0].forEach((v, k) => expect(v, `${key}, material ${i}`).toBeCloseTo(was.mats[i]![k]!, 5)));
        if (LATE.includes(id)) continue;
        const rods = hairSums(sc, d.soil ? 0.05 ** -0.6 : 1), n = rods[1]!;
        rods.forEach((v, k) => expect(Math.abs(v - was.rods[k]!), `${key}, hairs, sum ${k}`).toBeLessThanOrEqual(k < 2 ? 0 : (k < 6 ? 4e-5 : 1e-2) * (1 + n)));
      }
    }, 300_000);
  });
}
