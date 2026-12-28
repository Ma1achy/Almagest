import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { openSwitches, programOf } from '../../tools/checks/code/switches.mjs';

function found(body: string) {
  const root = mkdtempSync(join(tmpdir(), 'switches-'));
  mkdirSync(join(root, 'src'));
  writeFileSync(join(root, 'tsconfig.json'), '{"compilerOptions":{"strict":true,"types":[],"lib":["ES2022"]}}');
  writeFileSync(join(root, 'src/a.ts'), `type Body = { kind: 'sun'; heat: number } | { kind: 'moon' } | { kind: 'dust' };
const unhandled = (left: never): never => { throw new Error(String(left)); };
export function look(body: Body, wide: string, level: 0 | 1, maybe?: 'near' | 'far') { ${body} return level + wide.length + (maybe ? 1 : 0); }`);
  const places = openSwitches(programOf(root), root).map(p => p.what);
  rmSync(root, { recursive: true });
  return places;
}

it.each([
  ["switch (body.kind) { case 'sun': return 1; case 'moon': return 2; }", 'switch (body.kind) leaves out "dust"'],
  ["switch (body.kind) { case 'sun': return 1; default: return 2; }", 'switch (body.kind) leaves out "dust", "moon"'],
  ['switch (level) { case 0: return 1; }', 'switch (level) leaves out 1'],
  ["switch (maybe) { case 'near': return 1; case 'far': return 2; }", 'switch (maybe) leaves out undefined'],
])('a kind left out: %s', (body, what) => { expect(found(body)).toEqual([what]); });

it.each([
  "switch (body.kind) { case 'sun': return 1; case 'moon': case 'dust': return 2; }",
  "switch (body.kind) { case 'sun': return 1; case 'moon': case 'dust': return 2; default: return unhandled(body); }",
  "switch (wide) { case 'a': return 1; }",
  "switch (true) { case wide === 'a': return 1; }",
])('is whole, or has no list of kinds: %s', body => { expect(found(body)).toEqual([]); });
