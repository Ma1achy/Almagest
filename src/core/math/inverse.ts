import { broken } from '../result';

// source: Gauss and Jordan, with the largest of each column first
export function inverse(of: readonly (readonly number[])[]): number[][] {
  const n = of.length, rows = of.map((row, i) => [...row, ...row.map((_, j) => Number(i === j))]);
  for (let k = 0; k < n; k++) {
    const most = rows.findIndex((row, i) => i >= k && Math.abs(row[k]!) === Math.max(...rows.slice(k).map(r => Math.abs(r[k]!))));
    [rows[k], rows[most]] = [rows[most]!, rows[k]!];
    const by = rows[k]![k] || broken('This square has no inverse');
    rows[k] = rows[k]!.map(x => x / by);
    rows.forEach((row, i) => { if (i !== k) rows[i] = row.map((x, j) => x - row[k]! * rows[k]![j]!); });
  }
  return rows.map(row => row.slice(n));
}
