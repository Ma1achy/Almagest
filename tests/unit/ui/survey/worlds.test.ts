import { expect, it } from 'vitest';
import { surveySystems } from '../../../../src/ui/survey/systems';
import { parse } from '../../../../src/ui/verbs.mjs';

it('surveys 500 generated worlds as both table and JSON and checks physical impossibilities', () => {
  const req = parse(['survey', 'worlds', '--n', '500', '--seeds', '1:5000']);
  const result = surveySystems(req) as {
    summary: { n: number; systems: number; kinds: number; impossible: number; waterAboveBoiling: number; airUncaptured: number; riversUphill: number; invalidRecord: number; checkedRivers: number };
    kinds: { make: string; count: number; share: number }[];
    table: string;
    impossible: { reason: string; detail: string }[];
  };

  expect(result.summary.n).toBe(500);
  expect(result.summary.systems).toBeGreaterThan(10);
  expect(result.kinds.length).toBeGreaterThanOrEqual(4);
  const shareSum = result.kinds.reduce((a, k) => a + k.share, 0);
  expect(shareSum).toBeCloseTo(1, 9);
  expect(result.summary.checkedRivers).toBeGreaterThan(0);

  // Table and JSON both valid and complete
  expect(result.table).toContain('Total 500 worlds');
  expect(result.table).toContain('waterAboveBoiling=');
  expect(result.table).toContain('airUncaptured=');
  expect(result.table).toContain('riversUphill=');
  expect(JSON.parse(JSON.stringify(result))).toEqual(result);

  // Log the summary table for inspection
  console.log('\n' + result.table);
  if (result.impossible.length) {
    console.log('Impossible sample:', result.impossible.slice(0, 10));
  }
  expect(result.summary.riversUphill).toBe(0);
  expect(result.summary.invalidRecord).toBe(0);
}, 60000);
