import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { expect, test } from 'vitest';
import { destination, targetFlags } from '../../../../tools/build/wasm.mjs';

test('each cdylib builds into the one file its caller loads', () => {
  const files = readdirSync('src', { recursive: true, withFileTypes: true }).map(f => resolve(f.parentPath, f.name));
  const outputs = [];
  for (const file of files.filter(f => f.endsWith('/Cargo.toml'))) {
    const manifest = readFileSync(file, 'utf8');
    if (!manifest.includes('"cdylib"')) continue;
    const name = /^name\s*=\s*"([^"]+)"/m.exec(manifest)[1];
    outputs.push(destination(dirname(file), name).wasm);
  }
  expect(outputs.sort()).toEqual(files.filter(f => f.endsWith('.wasm')).sort());
});

test('a crate with no matching loader cannot overwrite another maker', () => {
  expect(() => destination(resolve('src/makers/land/local-ground/rust'), 'missing')).toThrow(/Declare .*missing.wasm once with wasmCore/);
});

test('the engineer maker can use every shared deer body method in a release build', () => {
  const body = readFileSync('src/makers/life/fauna/cast/rust/body/src/body.rs', 'utf8');
  const engineer = readFileSync('src/makers/built/made/rust/src/green/figure.rs', 'utf8');
  for (const method of ['pose_text', 'skin']) {
    expect(engineer).toContain('.' + method + '(');
    const declaration = 'pub fn ' + method + '(';
    expect(body).toContain(declaration);
    expect(body.split(declaration)[0].trimEnd()).not.toMatch(/#\[cfg\(test\)\]$/);
  }
});

test('a maker linking an rlib without bindings has a separate build directory from its cdylib', () => {
  const folder = resolve('src/makers/life/fauna');
  const motion = destination(join(folder, 'motion/rust'), 'rosse-motion');
  const cast = destination(join(folder, 'cast/rust'), 'cast');
  const small = destination(join(folder, 'small/rust'), 'small-animals');
  expect(new Set([motion.directory, cast.directory, small.directory]).size).toBe(3);
});

test('builds four-lane segment projections with Wasm SIMD', () => {
  expect(targetFlags('cast')).toContain('-Ctarget-feature=+simd128');
  expect(targetFlags('fauna')).toContain('-Ctarget-feature=+simd128');
});
