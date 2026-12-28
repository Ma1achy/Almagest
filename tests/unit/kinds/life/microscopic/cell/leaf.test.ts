import { describe, expect, it } from 'vitest';
import { MOLECULE, againstLight, frozen, membrane, metal, molecule, plastid, leafEpidermis } from '../../../../../../src/kinds/life/microscopic/tissues/leaf';
import { nucleus, ink } from '../../../../../../src/kinds/life/microscopic/cell/dense';
import { chlorophyll } from '../../../../../../src/kinds/life/microscopic/matter';
import type { Picture, Window } from '../../../../../../src/kinds/life/microscopic/view/scope';
import gold from './leaf.json';

/** leaf.json: the twelve pictures of the old ladder (cloud/inner-zoom, leaf.py, stages) at 160 x 120, run on 25 December 2026: 40 pixels of each, mean and spread. */
const { w, h } = gold, win = (field: number, cx = 0, cy = 0): Window => ({ field, w, h, cx, cy });
const MADE: (() => Picture)[] = [() => againstLight(win(115000)), () => againstLight(win(11500)), () => leafEpidermis(win(900), 'dic'), () => leafEpidermis(win(150), 'dic'), () => leafEpidermis(win(34), 'glow'), () => plastid(win(6.4)), () => plastid(win(1)), () => frozen(win(150)), () => membrane(win(85)),
  () => { const m = MOLECULE(); return molecule(win(m.field, m.x, m.y)); }, () => metal(win(6.6)), () => ({ w, h, a: ink(nucleus('Mg', 17, w, h)) })];

describe('the leaf by the old maker', () => {
  it('has the same molecule', () => {
    const m = chlorophyll(); expect(m.P.length).toBe(137);
    [0, 5, 30, 60, 100, 136].forEach((i, k) => gold.atoms[k]!.forEach((x, j) => expect(Math.abs(x - m.P[i]![j]!)).toBeLessThan(1e-6)));
    expect(Math.abs(m.bondError - gold.bond)).toBeLessThan(1e-6);
    expect(Math.abs(MOLECULE().field * 1e-10 / gold.stages[9]!.field - 1)).toBeLessThan(1e-7);
  });
  it.each(gold.stages.map((s, i) => [`${s.field.toExponential(2)} m, ${s.tool}`, i] as const))('%s', (_, i) => {
    const p = MADE[i]!(), g = gold.stages[i]!; let worst = 0, off = 0;
    g.pixels.forEach((q, k) => q.forEach((x, b) => { const d = Math.abs(p.a[3 * ((k * 37 % h) * w + k * 53 % w) + b]! - x); worst = Math.max(worst, d); if (d > 2e-5) off++; }));
    for (let b = 0; b < 3; b++) { let s = 0; for (let j = b; j < p.a.length; j += 3) s += p.a[j]!; expect(Math.abs(s / (w * h) - g.mean[b]!)).toBeLessThan(2e-5); }
    expect({ worst: worst < 2e-5, off }).toEqual({ worst: true, off: 0 });
  });
});
