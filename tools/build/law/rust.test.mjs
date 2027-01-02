import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { rustStream } from './rust.mjs';

it('carries a changed law of the noise of the land to Rust and rejects an operation it was not taught', () => {
  const source = readFileSync('src/makers/land/terrain/gradient.ts', 'utf8');
  const emit = text => rustStream(text, ['fade', 'projection', 'gradientNoise3D']);
  expect(emit(source)).toContain('15f64');
  expect(emit(source.replace('x * 6 - 15', 'x * 6 - 16'))).toContain('16f64');
  expect(() => emit(source.replace('x * x * x * (', 'Math.trunc(x) * ('))).toThrow(/Teach the Rust law writer/);
});

it('carries changes inside a crater terrace into the generated profile', async () => {
  const { hillsTwins } = await import('./hills.mjs');
  const { common, from, emit, functions } = hillsTwins['src/makers/land/terrain/hills/rust/laws.twin.rs'];
  const source = [...common, from].map(path => readFileSync(path, 'utf8')).join('\n');
  const changed = emit(source.replace('0.97 * smooth(0.3', '0.91 * smooth(0.3'), functions);
  expect(changed).not.toEqual(emit(source, functions));
  expect(changed).toContain('0.91f64');
});

it('preserves the distinction between impacts before and after flooding', () => {
  expect(rustStream('function differs(a: number, b: number): boolean { return a !== b; }', ['differs'])).toContain('a != b');
});

it('includes all shared sources of the crater profile in the checked twin', async () => {
  const { TWINS, write } = await import('../twin.mjs');
  const file = 'src/makers/land/terrain/hills/rust/laws.twin.rs';
  expect(TWINS[file].common).toContain('src/core/math/vec.ts');
  expect(TWINS[file].common).toContain('src/makers/land/terrain/gradient.ts');
  expect(write('.', file)).toEqual(readFileSync(file, 'utf8'));
});

it('carries both contributions to hidden variance into scalar and wide hills', async () => {
  const { hillsTwins } = await import('./hills.mjs');
  for (const { from, common, emit, functions } of Object.values(hillsTwins)) {
    const source = [common, from].flat().map(path => readFileSync(path, 'utf8')).join('\n');
    const changed = emit(source.replace('NOISE_VARIANCE = 1.005', 'NOISE_VARIANCE = 1.234'), functions);
    expect(changed.match(/broad\.varianceM2 \+= .*1\.234f64/g)).toHaveLength(2);
  }
});
