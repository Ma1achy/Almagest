import { expect, it } from 'vitest';
import { UniverseChanges } from '../../../../src/names/change/updates';
import { addressKey } from '../../../../src/names/change/address';
import { filterSavingChanges, openSavedChanges } from '../../../../src/session/saving/history';
import { parseSavingField, savingGroupKey, SIGHT_FIELD, validateSavingField } from '../../../../src/session/saving/schema';
import { savingFor } from '../../../../src/session/saving/registry';
import { seededChangesFace } from '../../../../src/session/saving/face';
import saving from '../../../../src/session/saving/plug';
import { HOME } from '../../../../src/universe/address/home';
import { NONE } from '../../../../src/universe/common';

const galaxy = { galaxy: HOME };
const star = { seed: 101, at: [0, 0, 0] as [number, number, number], light: 1, age: 4.6, metals: 0, in: [2, 1, 2, 0, 4] as [number, number, number, number, number] };
const body = { galaxy: HOME, star, body: 'A1' };

it('parses and validates saving fields for sight, routes, and designs', () => {
  expect(parseSavingField(SIGHT_FIELD)).toEqual({ kind: 'sight', part: 'sight' });
  expect(parseSavingField('@saving.route.r1.pushMps2')).toEqual({ kind: 'route', id: 'r1', part: 'pushMps2' });
  expect(parseSavingField('@saving.design.d1.num.0')).toEqual({ kind: 'design', id: 'd1', part: 'num', index: 0 });
  expect(parseSavingField('@saving.unknown.part')).toBeNull();
  expect(parseSavingField('@saving.route.bad id.mode')).toBeNull();

  expect(validateSavingField({ op: 'set', address: galaxy, field: SIGHT_FIELD, value: 'light-stopped@10@1,2,3@0,0,0', since: '0', order: 1 })).toEqual({ ok: true, value: undefined });
  expect(validateSavingField({ op: 'set', address: body, field: SIGHT_FIELD, value: 'light-running', since: '0', order: 1 })).toMatchObject({ ok: false, error: { kind: 'outside-law' } });
  expect(validateSavingField({ op: 'set', address: galaxy, field: SIGHT_FIELD, value: 'backwards', since: '0', order: 1 })).toMatchObject({ ok: false, error: { kind: 'outside-law' } });
  expect(validateSavingField({ op: 'set', address: body, field: '@saving.route.r1.pushMps2', value: -1, since: '0', order: 1 })).toMatchObject({ ok: false, error: { kind: 'outside-law' } });
  expect(validateSavingField({ op: 'set', address: body, field: '@saving.design.d1.blendShare', value: 1.5, since: '0', order: 1 })).toMatchObject({ ok: false, error: { kind: 'outside-law' } });
  expect(validateSavingField({ op: 'set', address: body, field: '@saving.design.d1.num.0', value: JSON.stringify(['wall colour', [0.3, 0.4, 0.5]]), since: '0', order: 1 })).toEqual({ ok: true, value: undefined });
  expect(savingGroupKey(addressKey(body), '@saving.route.r1.to')).toBe(addressKey(body) + '\x1f' + '@saving.route.r1');
});

it('rejects malformed saving records when read through savingFor and refuses them on openSavedChanges', async () => {
  const store = new UniverseChanges({ seed: 7 });
  const { plug, change } = savingFor(store, [saving]);
  expect((await change(galaxy, SIGHT_FIELD, 'light-running')).ok).toBe(true);
  expect((await change(galaxy, SIGHT_FIELD, 'nope')).ok).toBe(false);

  const face = await plug.gives!.changes!.open(
    async () => ({ ok: false, error: { kind: 'not-in-yet', face: 'changes', asker: 'saving' } }),
    { seed: 7, how: NONE },
  );
  const okRead = await face.of({ address: addressKey(galaxy), moment: 0n });
  expect(okRead.ok && okRead.value.value(SIGHT_FIELD)).toBe('light-running');

  store.load([{ op: 'set', address: galaxy, field: SIGHT_FIELD, value: 'bad-mode', since: '0', order: 1 }]);
  expect(await face.of({ address: addressKey(galaxy), moment: 0n })).toMatchObject({ ok: false, error: { kind: 'outside-law', law: SIGHT_FIELD } });

  const filtered = filterSavingChanges([
    { op: 'set', address: galaxy, field: SIGHT_FIELD, value: 'light-running', since: '0', order: 1 },
    { op: 'set', address: galaxy, field: SIGHT_FIELD, value: 'bogus', since: '0', order: 2 },
    { op: 'set', address: body, field: '@saving.route.incomplete.mode', value: 'burn', since: '0', order: 3 },
  ]);
  expect(filtered.valid).toHaveLength(1);
  expect(filtered.refused).toHaveLength(2);

  const opened = openSavedChanges(JSON.stringify({
    almagest: 'universe', version: 1, seed: 7, moment: '0',
    changes: [
      { op: 'set', address: galaxy, field: SIGHT_FIELD, value: 'light-running', since: '0', order: 1 },
      { op: 'set', address: body, field: '@saving.route.broken.mode', value: 'burn', since: '0', order: 2 },
    ],
  }));
  expect(opened.ok).toBe(true);
  if (opened.ok) {
    expect(opened.value.save.changes).toHaveLength(1);
    expect(opened.value.refused).toHaveLength(1);
  }

  const seeded = await seededChangesFace({ seed: 7, how: NONE });
  expect(await seeded.of({ address: addressKey(galaxy), moment: 0n })).toMatchObject({ ok: true, value: { records: [] } });
});
