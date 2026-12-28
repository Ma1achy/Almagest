import { expect, it } from 'vitest';
import { readScene } from '../../../../../src/makers/built/made/core';
import { madeItems } from '../../../../../src/makers/built/made/things';
import { madeScene } from '../../../../../src/kinds/built/constructed-models/presets';
import { madeStage } from '../../../../../src/session/worlds/made-stage';
import { landIn } from '../../../../../src/makers/built/made/towns/land';
import { Store } from '../../../../../src/makers/built/made/relief/store';
import { workerFaults } from '../../../../../src/core/workers/spawn';

it('identifies a missing picture, view and land', () => {
  expect(madeScene('absent')).toEqual({ ok: false, error: { kind: 'picture', name: 'absent' } });
  expect(madeStage('absent', () => { throw Error('unexpected world'); })).toEqual({ ok: false, error: { kind: 'view', name: 'absent' } });
  expect(landIn('absent')).toMatchObject({ ok: false, error: { kind: 'land', name: 'absent' } });
});

it('keeps the failed request and the exact reason the maker refused it', () => {
  for (const [line, cause] of [
    ['no-such-scene', 'missing-input'],
    ['base unknown', 'unknown-design'],
    ['base station go=NaN', 'invalid-record'],
  ] as const) {
    const items = madeItems(line, { frame: 'f', offset: [0, 0, 0], turn: [0, 0, 0, 1] });
    expect(items).toEqual({ ok: false, error: { kind: 'scene', line, cause } });
  }
});

it('keeps the failed request and the original trap if WebAssembly traps', () => {
  const line = 'base station';
  const trap = new WebAssembly.RuntimeError('unreachable');
  const items = readScene(line, () => { throw trap; });
  expect(items).toMatchObject({ ok: false, error: { kind: 'scene', line, cause: expect.any(WebAssembly.RuntimeError) } });
  if (!items.ok) expect(items.error.cause).toBe(trap);
});

it('computes the requested relief and tells once when the file adapter refuses a lock', () => {
  const store = new Store('test', 'land');
  const fields = [Float32Array.of(1, 3, 2)];
  expect(store.once('globe', () => fields)).toBe(fields);
  expect(store.once('grid', () => fields)).toBe(fields);
  expect(workerFaults.filter(message => message.includes('lock the relief cache'))).toHaveLength(1);
});
