import { results } from './results.mjs';
import { pathToFileURL } from 'node:url';
import { failed, succeeded } from '../../../src/core/result.ts';

export function measured(files) {
  const seconds = new Map();
  for (const { name, startTime, endTime, status } of files) {
    const file = name.replaceAll('\\', '/').match(/(?:^|\/)(tests\/unit\/.*|tools\/.*)$/)?.[1];
    if (!file || status !== 'passed' || !Number.isFinite(startTime) || !Number.isFinite(endTime) || endTime < startTime)
      return failed({ kind: 'measurement', name, status, startTime, endTime });
    if (seconds.has(file)) return failed({ kind: 'duplicate', file });
    seconds.set(file, Math.round(endTime - startTime) / 1000);
  }
  if (!seconds.size) return failed({ kind: 'empty' });
  return succeeded(Object.fromEntries([...seconds].sort(([a], [b]) => a < b ? -1 : 1)));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const reports = results(process.argv.slice(2));
  const result = reports.ok ? measured(reports.value) : reports;
  if (result.ok) console.log(JSON.stringify(result.value, null, 2));
  else {
    console.error('Supply passing, disjoint Vitest JSON reports to measure.mjs', result.error);
    process.exitCode = 1;
  }
}
