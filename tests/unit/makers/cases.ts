import { basename } from 'node:path';
import { scheduler } from 'node:timers/promises';
import { afterEach } from 'vitest';
import { broken } from '../../../src/core/result';

afterEach(() => scheduler.yield());

const firstCase = (file: string) => basename(file, '.test.ts');

export function casesInPart<T extends string>(names: readonly T[], files: Record<string, unknown>, url: string): T[] {
  const starts = Object.keys(files).map(firstCase);
  const first = firstCase(url);
  const boundaries = new Set(starts);
  if (boundaries.size !== starts.length || !boundaries.has(first) || !boundaries.has(names[0]!))
    broken(`Start a single part at ${names[0]} and give each part a distinct case name, including ${first}`);
  const available = new Set<string>(names);
  for (const name of starts) if (!available.has(name)) broken(`Name the ${name} part after an existing case`);
  const start = names.findIndex(name => name === first);
  const end = names.findIndex((name, i) => i > start && boundaries.has(name));
  return names.slice(start, end < 0 ? names.length : end);
}
