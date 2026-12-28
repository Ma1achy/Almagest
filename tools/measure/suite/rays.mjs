import { failed, succeeded } from '../../../src/core/result.ts';
import sites from '../../../tests/fixtures/land-makers/hanging.json' with { type: 'json' };

export function rockDistances(samples, count, complete) {
  const indices = samples.flatMap(sample => sample.indices);
  if (indices.some(i => !Number.isInteger(i) || i < 0 || i >= count) || new Set(indices).size !== indices.length || complete && indices.length !== count)
    return failed({ kind: 'rays', count, indices });
  const part = samples.reduce((sum, sample) => sum + sample.part, 0);
  if (!(part / count < 0.1)) return failed({ kind: 'different', part, count });
  if (indices.length !== count) return succeeded(undefined);
  const off = samples.flatMap(sample => sample.off).sort((a, b) => a - b);
  const medianM = off[off.length >> 1];
  if (!(medianM < 0.15)) return failed({ kind: 'distance', medianM, off });
  return succeeded({ count, hits: off.length, medianM, p90M: off[Math.floor(0.9 * off.length)], part });
}

export function checkDistances(records, complete) {
  for (const { id, rays } of sites) {
    const samples = records.flatMap(record => record.rockRays?.id === id ? [record.rockRays] : []);
    const result = rockDistances(samples, rays.length, complete);
    if (!result.ok) {
      console.error('Check every ray once, with median error below 0.15 m and fewer than 10% mismatches.', id, result.error);
      process.exitCode = 1;
    } else if (result.value) console.log(id, result.value);
  }
}
