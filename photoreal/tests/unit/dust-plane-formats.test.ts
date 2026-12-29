import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { PLANE_FORMATS } from '../../src/photometric/volume/closure';

const src = (f: string) => readFileSync(new URL(`../../src/${f}`, import.meta.url), 'utf8');

// The march, its tent, the pages and the shells hand these planes on by whole-texture copies, which lose the device when formats differ.
describe('dust planes', () => {
  for (const file of ['dust-volume-march', 'dust-volume-spatial', 'dust-closure-read', 'dust-shells']) {
    it(`${file}.wgsl writes the shared formats`, () => {
      const code = src(`shaders/photometric/${file}.wgsl`);
      expect(['out_a', 'out_b', 'out_t'].map(n => new RegExp(`var ${n}\\s*:\\s*texture_storage_2d<(\\w+)`).exec(code)?.[1])).toEqual([...PLANE_FORMATS]);
    });
  }
  it('every set of planes is made from the shared list', () => {
    for (const file of ['dust-volume', 'volume/closure', 'volume/shells']) {
      const code = src(`photometric/${file}.ts`);
      expect(code, file).toContain('PLANE_FORMATS.map(');
    }
  });
});
