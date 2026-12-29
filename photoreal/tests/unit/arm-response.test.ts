import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { armResponse, responseTable } from '../../src/photometric/physics/gas/arm-response';

it('registers the HLL kernel and conserves the periodic column', () => {
  const t = responseTable();
  expect(t.sha256).toBe(createHash('sha256').update(readFileSync('tools/gas/roberts-table.ts'))
    .update(readFileSync('tools/gas/hll.cpp')).digest('hex'));
  expect(t.rows.length).toBe(24 * 12 * 3 * 3 * 6);
  expect(t.massError).toBeLessThan(1e-10);
  expect(t.unconverged).toBe(0);
  const { profile } = armResponse(3, .12, 1, .28, 14, 2);
  expect(profile.reduce((s, v) => s + v, 0)).toBeCloseTo(64, 10);
  expect(t.rows.every(r => r.length === 69 && r.slice(5).every(x => x >= 0))).toBe(true);
});

it('recovers the weak-forcing linear solution away from resonance', () => {
  const { axes, rows } = responseTable();
  const w = axes[4]![0]!, mach = 8;
  const force = .02 * 2 * (w / Math.PI) ** 2;
  const expected = Math.abs(force / (1 - mach ** 2 + 2 * (w / (2 * Math.PI)) ** 2));
  const row = rows[23 * 12 * 54 + 18 + 12]!;
  const values = row.slice(5);
  const amplitude = (Math.max(...values) - Math.min(...values)) / 2;
  expect(Math.abs(amplitude / expected - 1)).toBeLessThan(.05);
});

it.fails('audits forcing continuation and monotonicity without sorting measured contrasts', () => {
  const t = responseTable();
  let decreases = 0;
  for (const [i, row] of t.rows.entries())
    if (Math.floor(i / 54) % 12 && row[3]! < t.rows[i - 54]![3]!) decreases++;
  console.log({ decreases, limited: t.limited, unstable: t.unconverged });
  expect(decreases).toBe(0);
});
