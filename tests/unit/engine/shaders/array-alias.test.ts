import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

const files = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(e => e.isDirectory() ? files(join(dir, e.name)) : /\.(wgsl|ts)$/.test(e.name) ? [join(dir, e.name)] : []);

// Safari 27.0.1 refuses: alias Quad = array<vec2f,4>; ... Quad(a, b, c, d). The whole pass is then lost.
it('builds no array value through an alias', () => {
  const texts = files('src').map(f => [f, readFileSync(f, 'utf8').replace(/\/\/.*$/gm, '')] as const);
  const names = new Set(texts.flatMap(([, t]) => [...t.matchAll(/\balias\s+(\w+)\s*=\s*array\b/g)].map(m => m[1]!)));
  const bad = texts.filter(([, t]) => /\balias\s+\w+\s*=\s*array\b/.test(t)).flatMap(([f, t]) => [...names].filter(n => new RegExp(`\\b${n}\\s*\\(`).test(t)).map(n => `${f}: ${n}(...)`));
  expect(names.size).toBeGreaterThan(0);
  expect(bad).toEqual([]);
});
