import { expect, it, vi } from 'vitest';
import { BareWorld } from '../../../../src/app/world';
import { ChangeShelf } from '../../../../src/names/change/shelf';
import { makeGroundTile, packTileData, serializeGroundTile } from '../../../../src/names/place/ground-tile';
import { buildSave, openSave, packSave, saveToJson, unpackSave } from '../../../../src/names/saving/write';
import { MOST_CHANGES, MOST_JSON } from '../../../../src/names/saving/check';
import { UniverseChanges } from '../../../../src/names/change/updates';
import type { BareSession } from '../../../../src/session/index';
import { HOME } from '../../../../src/session/universe';
import { Digicam } from '../../../../src/ui/camera/digicam';
import { MenuPage } from '../../../../src/ui/page/menu';
import { UniversePage } from '../../../../src/ui/universe/page';
import { fromFile, saveRow, toFile } from '../../../../src/ui/universe/list';

const star = { seed: 101, at: [.5, -.25, .01] as [number, number, number], light: 1, age: 4.6, metals: 0 };
const stamp = (x: unknown) => x && typeof x === 'object' ? { since: '0', order: 1, ...x } : x;
const file = (changes: unknown[], more: object = {}) => JSON.stringify({ almagest: 'universe', version: 1, seed: 1, changes: changes.map(stamp), ...more });

it('each value is held against what its field takes, and what is left out is listed with its reason', () => {
  const g = { galaxy: HOME }, a = { galaxy: HOME, star, body: 'A1' };
  const opened = openSave(file([
    { op: 'set', address: g, field: 'nStellar', value: 1e15 },
    { op: 'set', address: g, field: 'companions', value: 'x' },
    { op: 'set', address: g, field: 'dust', value: 99 },
    { op: 'set', address: a, field: 'mass', value: -1 },
    { op: 'set', address: a, field: 'make', value: 'cheese' },
    { op: 'set', address: g, field: 'x', value: 'y'.repeat(121) },
    { op: 'add', address: a, field: '', value: 'planet' },
    { op: 'set', address: g, field: 'dust', value: 1.2 },
  ]))!;
  expect(opened.changes.folded().changes.map(c => c.value)).toEqual([1.2]);
  expect(opened.refused.map(r => r.why)).toEqual(['not a change that can be read', 'no such value', 'not a number', 'out of its range', 'out of its range', 'not something a world is made of', 'a body that is added needs a number of its own']);
});

it('a file that says no version is of an unknown one, not of today\'s', () => {
  const opened = openSave(file([]))!;
  expect(opened.save.world).toBeUndefined();
  expect(opened.worldMismatch).toEqual({ saved: 'unknown', current: expect.any(Number) });
  expect(openSave(packSave(opened.save))!.worldMismatch!.saved).toBe('unknown');
  expect(JSON.parse(toFile(fromFile(JSON.stringify({ almagest: 'universe', version: 1, seed: 1, name: 'old', start: 'spiral' }))!)).world).toBeUndefined();
});

it('a picture cannot be made to stand nowhere', () => {
  const opened = openSave(file([], { view: { scene: 1, camera: { offset: ['a', {}, null] } } }))!;
  expect(opened.save.view).toBeUndefined();
  expect(opened.refused.map(r => r.what)).toEqual(['view']);
});

it('size, counts and what tiles would unpack to are limited before anything is made', () => {
  const tile = makeGroundTile({ galaxy: HOME, star, body: 'A1', ground: { face: 0, level: 0, i: 0, j: 0 } }, [], 128);
  const bytes = packSave({ format: 1, seed: 1, moment: 0n, changes: [], tiles: Array.from({ length: 2000 }, () => tile) });
  const before = process.memoryUsage().arrayBuffers;
  expect(unpackSave(bytes)).toBeNull();
  expect(process.memoryUsage().arrayBuffers - before).toBeLessThan(40e6);
  const many = openSave(file([], { tiles: Array.from({ length: 2000 }, () => ({ ...serializeGroundTile(tile) })) }))!;
  expect(many.save.tiles).toEqual([]);
  expect(many.refused.map(r => r.why)).toContain('more ground than a file may carry');
  expect(packTileData(128, .001, new Int32Array(16384)).length).toBeLessThan(20);
  expect(openSave(file(Array.from({ length: MOST_CHANGES + 1 }, () => 0)))).toBeNull();
  expect(openSave(' '.repeat(MOST_JSON) + file([]))).toBeNull();
});

it('a universe file carries what was changed in it into a save of its own, and says what it could not read', async () => {
  const made = new UniverseChanges({ seed: 9 });
  made.set({ galaxy: HOME, star, body: 'A1' }, 'name', 'Theirs');
  const json = toFile({ id: 1, name: 'n', seed: 9, start: 'spiral', changes: [...made.folded().changes, { op: 'set', address: { galaxy: HOME }, field: 'nonsense', value: 1, since: '0', order: 2 }] });
  const kept = new Map<string, string>(), store = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); } };
  const changeShelf = new ChangeShelf(), changes = changeShelf.of(1);
  const session = { obs: { universeSeed: 1 }, camera: { mode: 'orbit', azDeg: 10, inclDeg: 60, zoom: 1 }, clock: { now: 0n }, changes, keeping: async () => ({ shelf: changeShelf }), markDirty() {} } as unknown as BareSession;
  const world = new BareWorld(session, new URLSearchParams(), store, () => {});
  const m = new Digicam(world, { store, sound() {}, download() {}, openFile() {} }, () => 0);
  m.menu = new MenuPage(m); const page = m.universe = new UniversePage(m);
  expect(page.take(json)).toBe(true);
  const id = world.shelf.list[0]!.id, savedStore = changeShelf.of(9, undefined, id);
  await vi.waitFor(() => expect(m.console.latest()?.text).toBe('Universe added. 1 change could not be read'));
  expect(savedStore.systemEdits(HOME, star)).toEqual({ 'A1.name': 'Theirs' });
  expect([changes.size, changeShelf.of(9).size]).toEqual([0, 0]);
  expect(saveToJson(buildSave({ changes: savedStore, moment: 0n }))).toContain('Theirs');
});

it('a row of the save list says name, when, where and how much was changed', () => {
  const store = new UniverseChanges({ seed: 9 }), made = { id: 3, name: 'Home', seed: 9, start: 'spiral' as const, last: { hash: '#state=x', moment: '0', name: 'M', when: 17 } };
  const empty = saveRow(made, store);
  expect(empty).toMatchObject({ id: 3, name: 'Home', when: 17, changes: 0 });
  expect(empty.where).toBe(made.last);
  store.set({ galaxy: HOME, star, body: 'A1' }, 'name', 'x');
  const one = saveRow(made, store);
  expect(one.changes).toBe(1);
  expect(one.bytes).toBeGreaterThan(empty.bytes);
});

it('keeps the new universe draft when storage refuses and opens it after a successful retry', async () => {
  const disk = new Map<string, string>();
  let refused = true;
  const store = {
    getItem: (key: string) => disk.get(key) ?? null,
    setItem(key: string, value: string) {
      if (refused) throw new DOMException('Refused in test', 'SecurityError');
      disk.set(key, value);
    },
  };
  const go = vi.fn(), tell = vi.fn();
  const world = new BareWorld({} as BareSession, new URLSearchParams(), store, go);
  const page = new UniversePage({ world, page: { id: 'universe' }, outside: true, sound: vi.fn(), tell, touch: vi.fn() } as unknown as Digicam);
  const draft = page.draft = { name: 'Try again', seed: 7, start: 'spiral', words: '', planets: 0 };
  const create = page.rows().find(row => row.id === 'create')!.run!;
  create();
  await Promise.resolve();
  expect(go).not.toHaveBeenCalled();
  expect(tell).toHaveBeenCalledWith(expect.stringContaining('does not let this page save'), 'amber', 8000);
  expect(page.draft).toBe(draft);
  expect(world.shelf.list).toEqual([]);
  expect(world.entered).toBe(0);

  refused = false;
  create();
  await vi.waitFor(() => expect(go).toHaveBeenCalledOnce());
  const id = Number(new URLSearchParams(go.mock.calls[0]?.[0]).get('save'));
  expect(new BareWorld({} as BareSession, new URLSearchParams(), store, go).shelf.of(id)).toMatchObject({
    name: draft.name, seed: draft.seed, planets: 0,
  });
  expect(page.draft).toBeNull();
});
