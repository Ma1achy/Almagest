import { expect, it, vi } from 'vitest';
import { failed, succeeded } from '../../../../src/core/result';
import { defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import { addressKey } from '../../../../src/names/change/address';
import { UniverseChanges } from '../../../../src/names/change/updates';
import type { StarAt } from '../../../../src/names/place/where';
import { buildSave, openSave, packSave } from '../../../../src/names/saving/write';
import type { Plug } from '../../../../src/session/plug/contract';
import { facesFor } from '../../../../src/session/plug/faces';
import saving from '../../../../src/session/saving/plug';
import { savingFor } from '../../../../src/session/saving/registry';
import { HOME } from '../../../../src/universe/address/home';
import { NONE } from '../../../../src/universe/common';
import { applyEdits, values } from '../../../../src/universe/systems/edit';
import { makeSystem } from '../../../../src/universe/systems/make';

const seed = 7, moment = 10n;
const star: StarAt = { seed: 101, at: [0, 0, 0], light: 1, age: 4.6, metals: 0, in: [2, 1, 2, 0, 4] };
const sun = { galaxy: HOME, star, body: 'A' };
const key = '@stars.temperature';
const seeded = makeSystem({ seed: star.seed, mass: 1, age: star.age, metals: star.metals });
const temperature = values(seeded, sun.body).find(field => field.path === 'A.temperature')!;
const stars: Plug = {
  id: 'stars', name: 'Stars', ticket: 'stars', reads: ['changes'],
  changes: { temperature: { of: 'body', name: temperature.name, unit: temperature.unit, range: temperature.range } },
};

it('registers an edit on the save used by a face, persists one line and undoes its effect on the real system', async () => {
  const store = new UniverseChanges({ seed });
  const { plug, change, fields } = savingFor(store, [saving, stars]);
  const got = await facesFor([plug, stars], { seed, how: NONE })(stars)('changes');
  if (!got.ok) throw new Error(got.error.kind);
  const told = got.value, moved = vi.fn();
  told.moved?.(moved);
  const ask = () => told.of({ address: addressKey(sun), moment });
  const worlds = async () => {
    const answer = await ask();
    if (!answer.ok) throw new Error(answer.error.kind);
    const value = answer.value.value(key);
    return typeof value === 'number' ? applyEdits(seeded, { 'A.temperature': value }).system.bodies : seeded.bodies;
  };
  const before = await worlds(), hotterK = Number(temperature.value) + 1000;
  expect((await fields()).get(key)).toMatchObject({ unit: 'K', range: temperature.range });
  const verb = plug.verbs!.find(card => card.name === 'change')!, address = addressKey(sun);
  const askChange = { args: [key, String(hotterK)], flags: {}, seed, how: NONE, moment, address, take: facesFor([plug, stars], { seed, how: NONE })(plug) };
  const visit = {
    camera: () => defaultCamera(320, 240), look() {}, setMoment() {}, go: async () => succeeded(undefined),
    change: async (where: string, field: string, value: number | string | boolean) => where === address
      ? change(sun, field, value) : failed({ kind: 'nothing-there', address: where, what: 'star' }),
  };
  expect(await verb.answer(askChange)).toMatchObject({ ok: false, error: { kind: 'part-not-in-yet' } });
  expect(await verb.answer({ ...askChange, visit })).toEqual({ ok: true, value: { address, field: key, value: hotterK } });
  expect(moved).toHaveBeenCalledExactlyOnceWith([addressKey(sun)]);
  const after = await worlds();
  expect(after.find(body => body.kind === 'star')!.temperature).toBe(hotterK);
  expect(after.find(body => body.kind === 'planet')!.warmth).toBeGreaterThan(before.find(body => body.kind === 'planet')!.warmth);
  const saved = openSave(packSave(buildSave({ changes: store, moment })));
  expect(saved?.save.changes).toMatchObject([{ field: key, value: hotterK }]);
  expect(saved?.save.changes).toHaveLength(1);
  expect(store.systemEdits(HOME, star)).toBeUndefined();
  const otherSave = savingFor(new UniverseChanges({ seed }), [saving, stars]);
  const otherFace = await facesFor([otherSave.plug, stars], { seed, how: NONE })(stars)('changes');
  if (!otherFace.ok) throw new Error(otherFace.error.kind);
  expect(await otherFace.value.of({ address: addressKey(sun), moment })).toMatchObject({ ok: true, value: { records: [] } });
  expect(store.undo()).toBe(true);
  expect(await worlds()).toEqual(before);
});

it('rejects unregistered keys and data outside the owning declaration on write and read', async () => {
  const store = new UniverseChanges({ seed });
  const { plug, change } = savingFor(store, [saving, stars]);
  for (const attempted of await Promise.all([change(sun, '@life.temperature', 6000), change({ galaxy: HOME, star }, key, 6000),
    change(sun, key, 'hot'), change(sun, key, NaN), change(sun, key, temperature.range![1] + 1)])) expect(attempted.ok).toBe(false);
  expect(store.folded().changes).toEqual([]);
  expect(store.canUndo).toBe(false);

  const outOfRange = temperature.range![1] + 1;
  store.load([{ op: 'set', address: sun, field: key, value: outOfRange, since: String(moment), order: 1 }]);
  const got = await facesFor([plug, stars], { seed, how: NONE })(stars)('changes');
  if (!got.ok) throw new Error(got.error.kind);
  expect(await got.value.of({ address: addressKey(sun), moment })).toMatchObject({ ok: false, error: { kind: 'outside-law', law: key } });
});
