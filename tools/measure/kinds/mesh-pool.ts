import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { AnyKind } from '../../../src/engine/run/things/kind';
import { meshFile, meshKey, packLevel, unpackLevel } from '../../../src/engine/run/surface/prebuilt';

export interface Link { bytesPerMs: number; latencyMs: number }
export function preparePool(records: readonly (readonly [AnyKind, object])[], link: Link, out: string) {
  if (!(link.bytesPerMs > 0 && link.latencyMs >= 0)) throw new Error('Give the measured transfer rate and latency');
  const seen = new Set<string>(), files = new Map<string, string>();
  for (const [kind, record] of records) {
    const jobs = Object.entries(kind.jobs!);
    const near = kind.levels.at(-1)!;
    const first = new Set([near, ...near.more ?? []].map(m => m.needs?.job));
    jobs.sort(([a], [b]) => Number(first.has(b)) - Number(first.has(a)));
    for (const [name, job] of jobs) {
      const input = job.of?.(record) ?? record, key = meshKey(kind, name, input);
      if (seen.has(key)) continue;
      seen.add(key);
      const start = performance.now(), made = job.run(input), makeMs = performance.now() - start;
      const bytes = packLevel(key, made), before = performance.now();
      if (!unpackLevel(key, bytes)) throw new Error('Check the packed mesh for ' + key);
      const loadMs = performance.now() - before + link.latencyMs + bytes.byteLength / link.bytesPerMs;
      if (loadMs >= makeMs) continue;
      const file = meshFile(key);
      if (files.has(file)) throw new Error('Give these meshes distinct file names');
      files.set(file, key);
      writeFileSync(join(out, file), new Uint8Array(bytes));
    }
  }
  return files;
}
