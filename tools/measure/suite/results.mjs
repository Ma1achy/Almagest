import { readFileSync } from 'node:fs';
import { attempt, failed, succeeded } from '../../../src/core/result.ts';

export function results(paths) {
  const files = [];
  for (const path of paths) {
    const read = attempt(() => JSON.parse(readFileSync(path, 'utf8')).testResults, cause => ({ kind: 'report', path, cause }));
    if (!read.ok) return read;
    if (!Array.isArray(read.value)) return failed({ kind: 'report', path });
    files.push(...read.value);
  }
  return succeeded(files);
}
