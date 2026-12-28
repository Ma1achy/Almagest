import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const delays = (source: string) => [...source.matchAll(/\bsetTimeout\s*\(\s*\w+\s*,\s*([1-9]\d*)\s*\)/g)].map(match => Number(match[1]));

it('lets the runner handle messages between generation checks without sleeping for a fixed time', () => {
  const delay = 400;
  expect(delays(`beforeEach(() => new Promise(resolve => { setTimeout(resolve, ${delay}); }))`)).toEqual([delay]);
  const existing = new Set([join('tests', 'unit', 'kinds', 'land', 'weather', 'desk.test.ts') + ' (50 ms)']);
  const found: string[] = [];
  for (const folder of ['makers', 'kinds', 'names']) {
    const root = join('tests', 'unit', folder);
    for (const path of readdirSync(root, { recursive: true, encoding: 'utf8' })) {
      if (!path.endsWith('.ts')) continue;
      const file = join(root, path);
      for (const ms of delays(readFileSync(file, 'utf8'))) {
        const delay = `${file} (${ms} ms)`;
        if (!existing.delete(delay)) found.push(delay);
      }
    }
  }
  expect(found, 'Use scheduler.yield() between calculations, or await the event under test').toEqual([]);
});
