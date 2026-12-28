import { expect, it } from 'vitest';
import { madeItems } from '../../../../src/makers/made/things';
import { madeScene } from '../../../../src/kinds/made-thing/presets';
import { madeStage } from '../../../../src/session/worlds/made-stage';
import { landIn } from '../../../../src/makers/made/towns/land';
import { Store } from '../../../../src/makers/made/relief/store';
import { workerFaults } from '../../../../src/core/spawn';

it('identifies a missing picture, view and land', () => {
  expect(madeScene('absent')).toEqual({ ok: false, error: { kind: 'picture', name: 'absent' } });
  expect(madeStage('absent', () => { throw Error('unexpected world'); })).toEqual({ ok: false, error: { kind: 'view', name: 'absent' } });
  expect(landIn('absent')).toMatchObject({ ok: false, error: { kind: 'land', name: 'absent' } });
});

it('keeps the failed request and trap when a maker refuses a scene', () => {
  const line = 'no-such-scene';
  const items = madeItems(line, { frame: 'f', offset: [0, 0, 0], turn: [0, 0, 0, 1] });
  expect(items).toMatchObject({ ok: false, error: { kind: 'scene', line, cause: expect.any(WebAssembly.RuntimeError) } });
});

it('computes the requested relief and tells once when the file adapter refuses a lock', () => {
  const store = new Store('test', 'land');
  const fields = [Float32Array.of(1, 3, 2)];
  expect(store.once('globe', () => fields)).toBe(fields);
  expect(store.once('grid', () => fields)).toBe(fields);
  expect(workerFaults.filter(message => message.includes('lock the relief cache'))).toHaveLength(1);
});
