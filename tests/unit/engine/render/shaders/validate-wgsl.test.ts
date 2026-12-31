import { spawnSync } from 'node:child_process';
import { readFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const validator = fileURLToPath(new URL('../../../../../tools/checks/wgsl/validate.mjs', import.meta.url));

function validate(source: string) {
  const dir = mkdtempSync(join(tmpdir(), 'validate-wgsl-'));
  const shader = join(dir, 'test.wgsl');
  try {
    writeFileSync(shader, source);
    return spawnSync(process.execPath, [validator, shader], { encoding: 'utf8' });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

it('keeps WebKit-incompatible compare-and-swap out of all shader modules', () => {
  const shaders = import.meta.glob<string>('../../../../../src/**/*.wgsl', {
    query: '?raw',
    import: 'default',
    eager: true,
  });
  for (const root of ['engine', 'kinds', 'makers'])
    expect(Object.keys(shaders).some((path) => path.includes('/' + root + '/'))).toBe(true);
  for (const [path, source] of Object.entries(shaders))
    expect(source, path).not.toContain('atomicCompareExchangeWeak');
});

it('finds no reserved word in the shaders written inside code files', () => {
  const files = import.meta.glob<string>('../../../../../src/**/*.ts', { query: '?raw', import: 'default', eager: true });
  const texts = Object.entries(files).flatMap(([path, text]) => [...text.matchAll(/\/\* wgsl \*\/\s*`([^`]*)`/g)].map(m => [path, m[1]!.replace(/\$\{[^}]*\}/g, '0')] as const));
  expect(texts.length).toBeGreaterThan(0);
  for (const [path, text] of texts) expect(validate(text).stderr, path).not.toContain('Reserved WGSL identifier');
});

it('refuses mixed signs without parentheses, as browsers do', () => {
  const law = (value: string) => `fn law(a: u32, b: u32) -> u32 { return ${value}; }`;
  expect(validate(law('a >> b & 1u')).stderr).toContain('needs parentheses');
  expect(validate(law('(a >> b) & 1u')).stderr).toBe('');
  expect(validate(law('select(a, b, a > 1u || b > 1u && a > b)')).stderr).toContain('needs parentheses');
  expect(validate(law('select(a, b, a > 1u || (b > 1u && a > b))')).stderr).toBe('');
});

describe('offline WGSL identifier validation', () => {
  it.each([
    ['meta', 'struct S { meta: u32, }'],
    ['meta', 'fn main() { var s: S; s.meta = 1u; }'],
    ['NULL', 'const NULL = 0u;'],
    ['yield', 'fn yield() {}'],
    ['out', 'fn main() { var out = 0u; }'],
    ['fn', 'struct S { fn: u32, }'],
    ['while', 'fn main(while: u32) {}'],
    ['override', 'fn main() { var<function> override = 1u; }'],
    ['fn', '@diagnostic(off, fn) fn main() {}'],
    ['private', 'struct S { private: u32, }'],
    ['ptr', 'fn main(ptr: u32) {}'],
  ])('rejects %s in %s', (word, source) => {
    const result = validate(source);
    expect(result.status).toBe(1);
    expect(result.stderr).toContain(`test.wgsl:1: Reserved WGSL identifier '${word}'`);
  });

  it('accepts comments, longer identifiers and WGSL syntax', () => {
    const result = validate(`
      // meta fn
      /* meta /* active */ yield */
      struct S { meta_word: u32, }
      var<private> value: u32;
      @diagnostic(off, derivative_uniformity)
      fn sample(p: ptr<function, S>) -> u32 {
        let selector = (*p).meta_word;
        switch selector {
          case 0u: { return 1u; }
          default: { return value; }
        }
      }
    `);
    expect(result.status, result.stderr).toBe(0);
  });
});

describe('portable tile pipeline', () => {
  const shader = (name: string) => readFileSync(new URL(
    "../../../../../src/" + name + '.wgsl', import.meta.url), 'utf8')
    .replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, '');

  it('parses the shipping ground cone through the offline validator', () => {
    const source = fileURLToPath(new URL('../../../../../src/engine/render/ground/cone.wgsl', import.meta.url));
    const result = spawnSync(process.execPath, [validator, source], { encoding: 'utf8' });
    expect(result.status, result.stderr).toBe(0);
  });

  it('keeps the baseline free of optional subgroup and read-write texture operations', () => {
    for (const stage of ['engine/render/debug-picture/pass', 'engine/render/camera/telescope/pass']) {
      expect(shader(stage),stage).not.toMatch(/\bsubgroup\w*\b|texture_storage_\w+\s*<[^>]*\bread_write\b/);
    }
  });
});
