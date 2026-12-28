import { broken, failed, succeeded } from '../../../src/core/result.ts';

export function coverage(files, parts) {
  const remaining = new Set(files);
  const extra = [];
  for (const part of parts) for (const file of part.files) {
    if (!remaining.delete(file)) extra.push(file);
  }
  return remaining.size || extra.length
    ? failed({ kind: 'coverage', missing: [...remaining], extra })
    : succeeded(undefined);
}

export function deal(files, seconds, count) {
  const known = Object.values(seconds).sort((a, b) => a - b);
  if (!known.length || known.some(s => !Number.isFinite(s) || s < 0)) {
    return broken('Regenerate the suite weights from a complete Vitest JSON report');
  }
  const middle = Math.floor(known.length / 2);
  const median = (known[middle] + known[Math.floor((known.length - 1) / 2)]) / 2;
  const weight = file => seconds[file] ?? median;
  const parts = Array.from({ length: count }, () => ({ files: [], seconds: 0 }));
  for (const file of [...files].sort().sort((a, b) => weight(b) - weight(a))) {
    const part = parts.reduce((a, b) => b.seconds < a.seconds || b.seconds === a.seconds && b.files.length < a.files.length ? b : a);
    part.files.push(file);
    part.seconds += weight(file);
  }
  const checked = coverage(files, parts);
  if (!checked.ok) return broken(`Assign every test file once. Missing ${checked.error.missing}, extra ${checked.error.extra}`);
  return parts;
}
