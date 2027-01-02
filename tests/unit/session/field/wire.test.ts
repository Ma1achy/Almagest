import { expect, it, vi } from 'vitest';
import { DEBUG } from '../../../../src/engine/run/config/debug-overlay';
import { UniverseChanges } from '../../../../src/names/change/updates';
import { fieldWire, type FieldDebug } from '../../../../src/session/field/wire';
import { HOME } from '../../../../src/universe/address/home';
import { NONE } from '../../../../src/universe/common';

it('attaches a change revision to the map request once, including edits that replace a value', () => {
  const debug: FieldDebug = { ...DEBUG }, wire = fieldWire(debug), store = new UniverseChanges(), folded = vi.spyOn(store, 'visible');
  const worker = { numbers: { requests: 0 }, look: false };
  wire.prepare(worker, store, NONE);
  expect(folded).not.toHaveBeenCalled();
  debug.fields = { layout: 'side', list: [] };
  store.set({ galaxy: HOME }, 'name', 'First');
  wire.prepare(worker, store, NONE);
  wire.sent();
  expect(debug.fieldState?.edits.changes[0]?.value).toBe('First');
  expect(worker.look).toBe(true);
  worker.numbers.requests++;
  wire.sent();
  expect(debug.fieldState).toBeUndefined();
  wire.prepare(worker, store, NONE);
  expect(folded).toHaveBeenCalledTimes(1);
  store.set({ galaxy: HOME }, 'name', 'Second');
  wire.prepare(worker, store, NONE);
  expect(debug.fieldState).toMatchObject({ revision: store.version, edits: { changes: [{ value: 'Second' }] } });
});
