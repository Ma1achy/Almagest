import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { resolveShaderImports } from '../../src/engine/shader-imports';
import { VT_MARCH_WGSL } from '../../src/engine/volume/fill';
import { marchWith } from '../../src/engine/volume/march-wgsl';

// The renderer assembles its shaders from a hand-kept map of files. A file that is missing from the map stops the renderer from
// starting, which neither the type check nor validate:wgsl (it reads the imports from disk) can see.
const renderer = new URL('../../src/engine/renderer.ts', import.meta.url), text = readFileSync(renderer, 'utf8');
const files = new Map([...text.matchAll(/^import (\w+) from '(\S+\.wgsl)\?raw';/gm)].map(m => [m[1]!, new URL(m[2]!, renderer)]));
const entries = [...new Map([...text.matchAll(/resolveShaderImports\((\w+), '([^']+)'\)/g)].map(m => [m[1]!, m[2]!]))];

it('has every import of the march in its map', () => {
  expect(resolveShaderImports(marchWith(VT_MARCH_WGSL), 'engine/volume/shaders/dust-volume-march.wgsl')).not.toMatch(/^\/\/\s*#import/m);
});
it('finds the shaders the renderer assembles', () => expect(entries.length).toBeGreaterThanOrEqual(10));
it.each(entries)('has every import of %s in its map, under the name of its own file', (name, at) => {
  const file = files.get(name)!;
  expect(file.pathname.endsWith(`/${at}`)).toBe(true);
  expect(resolveShaderImports(readFileSync(file, 'utf8'), at)).not.toMatch(/^\/\/\s*#import/m);
});
