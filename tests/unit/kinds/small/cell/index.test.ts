import { expect, it } from 'vitest';
import { OLD, room, side, walk, type V } from '../../../../../src/kinds/small/cell';
import gold from './index.json';

// cell.json: the old program (cloud/inner-zoom, draw/crowd.cpp, F 130, seed 1) without fast arithmetic, run on 25 December 2026: every 397th seat, and 300 rays from the old eye.
it('seats the same crowd and its rays meet the same bodies', () => {
  const R = room(130, 1);
  expect([R.mols.length, R.segs.length]).toEqual([gold.mols, gold.segs]);
  gold.seats.forEach((s, i) => { const m = R.mols[397 * i]!; [m.id, ...m.c, m.r].forEach((x, k) => expect(Math.abs(x - s[k]!)).toBeLessThan(1e-7)); });
  let other = 0;
  for (const [x, y, z, who, t, ...n] of gold.rays as number[][]) {
    const hit = walk(R, OLD.eye, [x!, y!, z!], 0.048);
    if ((hit?.who ?? -1) !== who || hit && Math.abs(hit.t - t!) > 1e-3) { other++; continue; }
    if (hit) { const p = OLD.eye.map((e, i) => e + hit.t * [x!, y!, z!][i]!) as V, s = side(R, hit.who, p, 0.04); expect(s[0] * n[0]! + s[1] * n[1]! + s[2] * n[2]!).toBeGreaterThan(0.999); }
  }
  expect(other).toBe(0);
});
