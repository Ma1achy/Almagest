import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { resolveShaderImports } from '../../src/photometric/renderer';
import { MARCH_WGSL } from '../../src/photometric/volume/march-wgsl';

// The renderer assembles its shaders from a hand-kept map of files. A file that is missing from the map stops the renderer from
// starting, which neither the type check nor validate:wgsl (it reads the imports from disk) can see.
const text = readFileSync(new URL('../../src/photometric/renderer.ts', import.meta.url), 'utf8');
const paths = new Map([...text.matchAll(/^import (\w+) from '(\S+\.wgsl)\?raw';/gm)].map(m => [m[1]!, m[2]!]));
const entries = [...new Set([...text.matchAll(/resolveShaderImports\((\w+Wgsl|sceneTiles)\b/g)].map(m => m[1]!))];

it('has every import of the march in its map', () => {
  expect(resolveShaderImports(MARCH_WGSL.replace('// #import ./volume/vt-sample.wgsl', '// #import ./dust-field.wgsl'))).not.toMatch(/^\/\/\s*#import/m);
});
it('finds the shaders the renderer assembles', () => expect(entries.length).toBeGreaterThanOrEqual(10));
it.each(entries)('has every import of %s in its map', name => {
  const src = readFileSync(new URL(`../../src/photometric/${paths.get(name)}`, import.meta.url), 'utf8');
  expect(resolveShaderImports(src)).not.toMatch(/^\/\/\s*#import/m);
});
