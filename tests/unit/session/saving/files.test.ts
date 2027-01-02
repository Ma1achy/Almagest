import { expect, it, vi } from 'vitest';
import { BareWorld } from '../../../../src/app/world';
import { ChangeShelf } from '../../../../src/names/change/shelf';
import { makeGroundTile, packTileData, serializeGroundTile } from '../../../../src/names/place/ground-tile';
import { buildSave, openSave, packSave, saveHash, saveToJson, unpackSave } from '../../../../src/names/saving/write';
import { MOST_CHANGES, MOST_JSON } from '../../../../src/names/saving/check';
import { WORLD } from '../../../../src/names/place/description/text';
import { galaxyKey } from '../../../../src/names/place/where';
import { UniverseChanges } from '../../../../src/names/change/updates';
import { readEye } from '../../../../src/session/flight/eye';
import type { BareSession } from '../../../../src/session/index';
import { HOME } from '../../../../src/session/universe';
import { Digicam } from '../../../../src/ui/camera/digicam';
import { MenuPage } from '../../../../src/ui/page/menu';
import { openDroppedFile } from '../../../../src/ui/picture/door-drop';
import { fileOfSave, newSave, takeSave, type SaveDoors } from '../../../../src/ui/saving/saves';
import { UniversePage } from '../../../../src/ui/universe/page';
import { readFile, saveOfMade, saveRow, Universes } from '../../../../src/ui/universe/list';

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
  const unknownWorld = readFile(JSON.stringify({ almagest: 'universe', version: 1, seed: 1, name: 'old', start: 'spiral' }));
  expect(unknownWorld.ok).toBe(true);
  if (unknownWorld.ok) expect(JSON.parse(saveToJson(saveOfMade(unknownWorld.value.made))).world).toBeUndefined();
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
  const json = saveToJson(saveOfMade({ id: 1, name: 'n', seed: 9, start: 'spiral', changes: [...made.folded().changes, { op: 'set', address: { galaxy: HOME }, field: 'nonsense', value: 1, since: '0', order: 2 }] }));
  const kept = new Map<string, string>(), store = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); } };
  const changeShelf = new ChangeShelf(), changes = changeShelf.of(1);
  const session = { obs: { universeSeed: 1 }, camera: { mode: 'orbit', azDeg: 10, inclDeg: 60, zoom: 1 }, clock: { now: 0n }, changes, keeping: async () => ({ shelf: changeShelf }), markDirty() {} } as unknown as BareSession;
  const world = new BareWorld(session, new URLSearchParams(), store, () => {});
  const m = new Digicam(world, { store, sound() {}, download() {}, openFile() {} }, () => 0);
  m.menu = new MenuPage(m); const page = m.universe = new UniversePage(m);
  expect(page.take(json)).toBe(true);
  await vi.waitFor(() => expect(m.console.latest()?.text).toBe('Universe added. 1 change could not be read'));
  const id = world.shelf.list[0]!.id, savedStore = changeShelf.of(9, undefined, id);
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

it('one file format: changes file opens in Universes/drop and universes file opens in openSave/changes with full view, time and world', async () => {
  const at = galaxyKey(HOME);
  const eye = {
    camera: { mode: 'orbit' as const, azDeg: 42, inclDeg: 35, paDeg: 0, orbitDistance: 12, zoom: 1.5, panGal: [1, -2, 3] as [number, number, number], flyPos: [4, 5, 6] as [number, number, number], flyQuat: [0, 0, 0, 1] as [number, number, number, number], fovYDeg: 44, flySpeed: 2, instrument: 'portra400' },
  };
  const changes = new UniverseChanges({ seed: 17, recipe: { imagined: 0.3 } });
  changes.set({ galaxy: HOME, star, body: 'A1' }, 'name', 'Roundtrip');
  const changesJson = saveToJson(buildSave({
    changes,
    moment: 12345n,
    start: 'barred',
    view: {
      scene: { galaxy: HOME },
      camera: { offset: [4, 5, 6], turn: [0, 0, 0, 1], fov: 44, mode: 'orbit', pivot: [1, -2, 3] },
      state: JSON.stringify(eye),
    },
  }));

  const readFromChanges = readFile(changesJson);
  expect(readFromChanges.ok).toBe(true);
  if (!readFromChanges.ok) return;
  expect(readFromChanges.value.made).toMatchObject({ seed: 17, start: 'barred', world: WORLD, imagined: 0.3 });
  expect(readFromChanges.value.made.name).toBe('Universe 17');
  expect(readFromChanges.value.made.last?.moment).toBe('12345');
  const fromChangesQuery = new URLSearchParams(readFromChanges.value.made.last?.hash);
  expect(fromChangesQuery.get('at')).toBe(at);
  expect(readEye(fromChangesQuery.get('eye'))?.camera).toMatchObject({ azDeg: 42, instrument: 'portra400' });

  const dropped = await openDroppedFile({ name: 'changes.json', bytes: async () => new TextEncoder().encode(changesJson), text: async () => changesJson });
  expect(dropped.ok && dropped.value.kind === 'save').toBe(true);

  const disk = new Map<string, string>(), store = { getItem: (k: string) => disk.get(k) ?? null, setItem: (k: string, v: string) => { disk.set(k, v); } };
  const shelf = new Universes(store), changeShelf = new ChangeShelf();
  const doors: SaveDoors = { shelf, changeShelf: async () => changeShelf };
  const created = newSave(doors, { name: 'My Sky', seed: 17, start: 'elliptical', imagined: 0.3 });
  expect(created.ok).toBe(true);
  if (!created.ok) return;
  const made = created.value;
  made.last = {
    hash: new URLSearchParams({ seed: '17', at, time: '98765', eye: JSON.stringify(eye), start: 'elliptical', how: 'imagined=0.3' }).toString(),
    universe: 17,
    moment: '98765',
    name: at,
    when: 500,
  };
  shelf.write();
  const savedStore = changeShelf.of(17, { imagined: 0.3, peoples: 0 }, made.id);
  savedStore.set({ galaxy: HOME, star, body: 'A1' }, 'name', 'Kept Here');

  const universeJson = await fileOfSave(doors, made);
  expect(universeJson.ok).toBe(true);
  if (!universeJson.ok) return;
  const raw = JSON.parse(universeJson.value) as Record<string, unknown>;
  expect(raw).not.toHaveProperty('last');
  expect(raw.moment).toBe('98765');
  expect(raw.world).toBe(WORLD);
  expect(raw.view).toBeDefined();

  const opened = openSave(universeJson.value);
  expect(opened).not.toBeNull();
  expect(opened!.worldMismatch).toBeNull();
  expect(opened!.save.moment).toBe(98765n);
  expect(opened!.save.name).toBe('My Sky');
  expect(opened!.save.start).toBe('elliptical');
  expect(opened!.save.view?.scene).toEqual({ galaxy: HOME });
  expect(readEye(opened!.save.view?.state ?? null)?.camera).toMatchObject({ azDeg: 42, instrument: 'portra400' });
  expect(opened!.changes.systemEdits(HOME, star)).toEqual({ 'A1.name': 'Kept Here' });

  const linkRead = readFile(saveHash(opened!.save));
  expect(linkRead.ok).toBe(true);
  if (linkRead.ok) {
    expect(linkRead.value.made.name).toBe('My Sky');
    expect(linkRead.value.made.last?.moment).toBe('98765');
    const taken = await takeSave(doors, linkRead.value);
    expect(taken.ok).toBe(true);
  }
});
