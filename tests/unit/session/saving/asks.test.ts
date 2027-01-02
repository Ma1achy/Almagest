import { expect, it } from 'vitest';
import { keepChanges } from '../../../../src/app/storage/changes';
import type { ChangeDb } from '../../../../src/names/change/keeper';
import { BareChanges } from '../../../../src/session/saving/kept-changes';
import type { BareSession } from '../../../../src/session/index';
import { editSystem } from '../../../../src/names/change/system';
import { addressKey } from '../../../../src/names/change/address';
import { UniverseChanges } from '../../../../src/names/change/updates';
import { makeGroundTile } from '../../../../src/names/place/ground-tile';
import { HOME } from '../../../../src/session/universe';
import { visitFaces } from '../../../../src/session/plug/visit-faces';
import { NONE } from '../../../../src/universe/common';
import { askBare } from '../../../../src/ui/agent/serve.dev';
import { savesOf } from '../../../../src/ui/saving/door';
import { changeVerb } from '../../../../src/ui/saving/changes-verbs.dev';
import { Universes } from '../../../../src/ui/universe/list';
import { makeSystem } from '../../../../src/universe/systems/make';

const star = { seed: 101, at: [.5, -.25, .01] as [number, number, number], light: 1, age: 4.6, metals: 0 };

it('reports the exact ground tile and its metre unit from the saved change list', async () => {
  const changes = new UniverseChanges(), ground = { face: 0, level: 4, i: 1, j: 2 };
  const tile = makeGroundTile({ galaxy: HOME, star, body: 'A1', ground }, [{ x: 1, y: 1, deltaM: 5 }]);
  changes.setGroundTile(tile);
  const reply = await changeVerb({ changes, moved() {}, undo: () => changes.undo(), redo: () => changes.redo() }, 'changes', []);
  expect(reply).toMatchObject({ changes: [{ address: addressKey(tile.address), field: 'ground.tile', ground, scaleM: tile.scaleM }] });
});

it('change, undo, redo, changes and universes answer on the bare page, and only once written', async () => {
  const seeded = makeSystem({ seed: 101, mass: 1, age: 4.6, metals: 0 }), world = seeded.bodies.find(b => b.kind === 'planet')!.id;
  const appended: unknown[] = [];
  let release = () => {};
  const db: ChangeDb = { lane: async () => 1, read: async () => ({ entries: [] }), append: async (_, e) => { await new Promise<void>(done => { release = done; setTimeout(done, 20); }); appended.push(e); }, compact: async () => {}, remove: async () => {} };
  const openFaces = visitFaces();
  const session = {
    camera: { width: 1, height: 1 }, obs: { universeSeed: 1, shaderDebugMode: 0 }, clock: { now: 40n }, debug: {}, gpu: { faults: {} }, saveOf: () => 0,
    travel: undefined as unknown, changesMoved() {}, markDirty() {}, keeping: async () => kept,
    faces: async () => openFaces({ seed: 1, how: NONE }, kept.store),
    flat: { answer: { reading: { late: [], eye: { address: null } } }, numbers: { late: 0 }, waiting: false, host: { stats: {} } }, wantsFrame: () => false, uncapped: false,
  };
  const kept = new BareChanges(session as never as BareSession, 1);
  keepChanges(kept.shelf, () => {}, () => {}, db);
  session.travel = { place: () => ({ at: [0, 0, 0] }), target: '', targets: [], stars: { focus: {}, system: seeded, address: null, saved: null, edit: (c: Record<string, number | string>) => { editSystem(kept.store, HOME, star, c, seeded); } } };
  const ask = async (...words: string[]) => (await askBare(session as never as BareSession, words, undefined, { turn: async () => {} })).value as never;

  await ask('change', world + '.name', 'Home');
  expect(appended).toHaveLength(1);
  expect(await ask('changes')).toMatchObject({ changes: [{ body: world, value: 'Home', since: '40' }] });
  expect(await ask('undo')).toMatchObject({ changes: [] });
  expect(await ask('redo')).toMatchObject({ changes: [{ value: 'Home' }] });
  expect(appended).toHaveLength(3);
  db.append = async () => { throw Error('refused'); };
  expect(await ask('change', world + '.name', 'Haven')).toMatchObject({ notSaved: expect.stringContaining('only as long as the page') });
  await expect(ask('change', world + '.mass', '1e99')).rejects.toThrow('Use ');

  await expect(ask('universes')).rejects.toThrow('not loaded yet');
  const shelf = new Universes();
  savesOf.set(session as never as BareSession, { shelf, changeShelf: async () => kept.shelf, stand() {}, madeHere: () => undefined, keep: () => shelf.write(), enter: () => ({ ok: true, value: { reloads: false } }) });
  expect(await ask('universes')).toMatchObject({ universes: [{ id: 0, name: 'First' }] });
  release();
});
