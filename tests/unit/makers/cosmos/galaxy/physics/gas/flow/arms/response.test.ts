import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { armResponse, responseTable } from '../../../../../../../../../src/makers/cosmos/galaxy/physics/gas/flow/arms/response';
import { pack } from '../../../../../../../../../src/makers/cosmos/galaxy/physics/gas/flow/arms/table';

const whole = JSON.parse(readFileSync('tools/build/gas-table/roberts-table.json', 'utf8')) as {
  axes: number[][]; rows: number[][]; sha256: string; massError: number; unconverged: number; limited: number
};

it('carries the whole table in single precision, and small', () => {
  const t = responseTable(), text = readFileSync('src/makers/cosmos/galaxy/physics/gas/data/roberts-table.txt', 'utf8');
  expect(text).toBe(pack(whole.axes, whole.rows) + '\n');
  expect(text.length).toBeLessThan(5.5e6);
  expect(t.axes).toEqual(whole.axes);
  let worst = 0;
  whole.rows.forEach((row, i) => { if (t.peaks[i] !== row[2]) worst = Infinity; for (let j = 0; j < 64; j++) worst = Math.max(worst, Math.abs(t.profiles[64 * i + j]! / row[5 + j]! - 1)); });
  console.log({ worst });
  expect(worst).toBeLessThan(6.1e-8);
});

it('registers the HLL kernel and conserves the periodic column', () => {
  const t = whole;
  expect(t.sha256).toBe(createHash('sha256').update(readFileSync('tools/build/gas-table/roberts-table.ts', 'utf8').replace(/^(?:import |\s*\/\/).*\n/gm, ''))
    .update(readFileSync('tools/build/gas-table/hll.cpp')).digest('hex'));
  expect(t.rows.length).toBe(24 * 12 * 3 * 3 * 6);
  expect(t.massError).toBeLessThan(1e-10);
  expect(t.unconverged).toBe(0);
  const { profile } = armResponse(3, .12, 1, .28, 14, 2);
  expect(profile.reduce((s, v) => s + v, 0)).toBeCloseTo(64, 10);
  expect(t.rows.every(r => r.length === 69 && r.slice(5).every(x => x >= 0))).toBe(true);
});

it('recovers the weak-forcing linear solution away from resonance', () => {
  const { axes, rows } = whole;
  const w = axes[4]![0]!, mach = 8;
  const force = .02 * 2 * (w / Math.PI) ** 2;
  const expected = Math.abs(force / (1 - mach ** 2 + 2 * (w / (2 * Math.PI)) ** 2));
  const row = rows[23 * 12 * 54 + 18 + 12]!;
  const values = row.slice(5);
  const amplitude = (Math.max(...values) - Math.min(...values)) / 2;
  expect(Math.abs(amplitude / expected - 1)).toBeLessThan(.05);
});

it.fails('audits forcing continuation and monotonicity without sorting measured contrasts', () => {
  const t = whole;
  let decreases = 0;
  for (const [i, row] of t.rows.entries())
    if (Math.floor(i / 54) % 12 && row[3]! < t.rows[i - 54]![3]!) decreases++;
  console.log({ decreases, limited: t.limited, unstable: t.unconverged });
  expect(decreases).toBe(0);
});
