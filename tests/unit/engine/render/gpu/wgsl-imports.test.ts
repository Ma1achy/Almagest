import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { normaliseWgslPath, resolveWgslImports } from '../../../../../src/engine/render/gpu/wgsl-imports.mjs';
import { resolveWgslModule } from '../../../../../src/engine/render/gpu/wgsl-modules';
import { wgsl } from '../../../../../tools/measure/lens/run-wgsl.mjs';

it('normalises relative and absolute WGSL paths identically', () => {
  expect(normaliseWgslPath('./a/b/../c.wgsl')).toBe('a/c.wgsl');
  expect(normaliseWgslPath('/root/a/./b/../c.wgsl')).toBe('/root/a/c.wgsl');
  expect(normaliseWgslPath('/root/../a.wgsl')).toBe('/a.wgsl');
});

it('deduplicates diamond and alias imports in resolveWgslModule and resolveWgslImports', () => {
  const sources = {
    'common.wgsl': 'const C = 1.0;',
    'sub/helper.wgsl': '// #import ../common.wgsl\nconst H = 2.0;',
    'main.wgsl': '// #import ./common.wgsl\n// #import ./sub/helper.wgsl\nfn main() {}',
  };
  const out = resolveWgslModule('./main.wgsl', sources);
  expect(out.match(/const C = 1\.0;/g)).toHaveLength(1);
  expect(out).toContain('const H = 2.0;');
  expect(resolveWgslImports('./main.wgsl', (p) => sources[p as keyof typeof sources])).toBe(out);
});

it('deduplicates un-normalised relative paths in tools/measure/lens/run-wgsl.mjs', () => {
  const dir = mkdtempSync(join(tmpdir(), 'wgsl-imports-'));
  try {
    mkdirSync(join(dir, 'sub'));
    writeFileSync(join(dir, 'common.wgsl'), 'const C = 1.0;\n');
    writeFileSync(join(dir, 'sub', 'helper.wgsl'), '// #import ../common.wgsl\nconst H = 2.0;\n');
    writeFileSync(join(dir, 'main.wgsl'), '// #import ./common.wgsl\n// #import ./sub/helper.wgsl\nfn main() {}\n');
    const out = wgsl(join(dir, './sub/../main.wgsl'));
    expect(out.match(/const C = 1\.0;/g)).toHaveLength(1);
    expect(out).toContain('const H = 2.0;');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
