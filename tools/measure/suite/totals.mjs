import { failed, succeeded } from '../../../src/core/result.ts';

export function totals(records, complete) {
  const indices = [], thin = [];
  for (const { worlds } of records) if (worlds) {
    for (let i = worlds.first; i <= worlds.last; i++) indices.push(i);
    thin.push(...worlds.thin);
  }
  const seen = new Set(indices);
  if (seen.size !== indices.length || indices.some(i => i < 1 || i > 100) || complete && seen.size !== 100)
    return failed({ kind: 'worlds', indices });
  if (thin.length > 18) return failed({ kind: 'thin', thin });
  return succeeded({ worlds: seen.size, thin: thin.length });
}

export function checkTotals(records, complete) {
  const result = totals(records, complete);
  if (!result.ok) {
    console.error('Check each of the hundred worlds once. At most 18 may be thin (lands-fit).', result.error);
    process.exitCode = 1;
  } else if (result.value.worlds) console.log('Worlds grown', result.value);
}
