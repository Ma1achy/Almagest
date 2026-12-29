import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { resolveWgslModule } from '../../src/photometric/gpu/wgsl-modules';
import {
  SKY_AND_LENSING_ENTRY,
  SKY_AND_LENSING_SOURCES,
  skyAndLensingShaderCode,
} from '../../src/photometric/sky-and-lensing-shader';

const shadersRoot = fileURLToPath(new URL('../../src/shaders/photometric/', import.meta.url));

function readDiskModule(rel: string): string {
  return fs.readFileSync(path.join(shadersRoot, rel), 'utf8');
}

describe('sky-and-lensing shader modules', () => {
  it('bundles every module on disk, byte for byte', () => {
    const onDisk = fs
      .readdirSync(path.join(shadersRoot, 'sky-and-lensing'))
      .filter((f) => f.endsWith('.wgsl'))
      .map((f) => `sky-and-lensing/${f}`);
    for (const rel of onDisk) expect(Object.keys(SKY_AND_LENSING_SOURCES)).toContain(rel);
    for (const [rel, src] of Object.entries(SKY_AND_LENSING_SOURCES)) expect(src).toBe(readDiskModule(rel));
  });

  it('resolves to the same source the WGSL validator assembles', () => {
    // tools/validate-wgsl.mjs: depth-first, relative to the importing file, include-once.
    const validatorResolve = (abs: string, seen: Set<string>): string => {
      if (seen.has(abs)) return '';
      seen.add(abs);
      return fs
        .readFileSync(abs, 'utf8')
        .replace(/^\/\/\s*#import\s+(.+)$/gm, (_m, rel: string) =>
          validatorResolve(path.resolve(path.dirname(abs), rel.trim()), seen),
        );
    };
    const expected = validatorResolve(path.join(shadersRoot, SKY_AND_LENSING_ENTRY), new Set());
    expect(skyAndLensingShaderCode()).toBe(expected);
  });

  it('declares each function and struct once and keeps the scene and detector entry points', () => {
    const code = skyAndLensingShaderCode();
    expect(code).not.toMatch(/#import/);
    const names = [...code.matchAll(/^(?:fn|struct)\s+([A-Za-z_][A-Za-z0-9_]*)/gm)].map((m) => m[1]);
    expect(new Set(names).size).toBe(names.length);
    expect(code).toMatch(/@vertex\s+fn vs_main\(/);
    expect(code).toMatch(/@fragment\s+fn fs_main\(/);
    const bindings = [...code.matchAll(/@group\(0\) @binding\((\d+)\)/g)].map((m) => Number(m[1]));
    // 30 is the first light behind everything (first_plane), one black point when no band shows it.
    expect(bindings).toEqual([0, 1, 2, 3, 4, 6, 7, 12, 14, 15, 27, 28, 29, 30, 19, 20, 16, 17, 18, 23, 24, 25, 26, 31]);
  });

  it('keeps the cirrus gate used when Milky Way stars were disabled', () => {
    const code = skyAndLensingShaderCode();
    expect(code).toMatch(
      /if \(cirrus_str > 1e-3 && \(mode_b_active \|\| cirrus_str > 0\.35\) && obs\.sky_cfg\.x > 0\.5\) \{[^{}]*i_total = scene_galactic_cirrus\(/,
    );
  });

  it('resolves each module on its own', () => {
    for (const rel of Object.keys(SKY_AND_LENSING_SOURCES)) {
      expect(() => resolveWgslModule(rel, SKY_AND_LENSING_SOURCES)).not.toThrow();
    }
  });

  it('fails loudly on a missing import', () => {
    expect(() => resolveWgslModule('a.wgsl', { 'a.wgsl': '// #import ./b.wgsl\n' })).toThrow(
      /WGSL import not found: b\.wgsl/,
    );
  });

  it('includes a file once across nested and parent-relative imports', () => {
    const sources = {
      'root.wgsl': '// #import ./sub/a.wgsl\n// #import ./common.wgsl\nroot',
      'sub/a.wgsl': '// #import ../common.wgsl\na',
      'common.wgsl': 'common',
    };
    expect(resolveWgslModule('root.wgsl', sources)).toBe('common\na\n\nroot');
  });
});
