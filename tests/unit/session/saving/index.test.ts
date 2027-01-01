import { describe, expect, it } from 'vitest';
import { keepChanges } from '../../../../src/app/storage/changes';
import type { ChangeDb, Kept } from '../../../../src/names/change/keeper';
import { ChangeShelf } from '../../../../src/names/change/shelf';
import { buildSave, openSave, packSave, saveToJson, unpackSave } from '../../../../src/names/saving/write';
import { saysOfSave } from '../../../../src/names/saving/fault';
import { applySystem, editSystem } from '../../../../src/names/change/system';
import { makeGroundTile } from '../../../../src/names/place/ground-tile';
import { HOME } from '../../../../src/session/universe';
import { copySave, deleteSave, fileOfSave, newSave, renameSave, takeSave, type SaveDoors } from '../../../../src/ui/saving/saves';
import { universesVerb, type SavesFace } from '../../../../src/ui/universe/verb.dev';
import { MOST_SAVES, readFile, saveOfMade, Universes, type Made } from '../../../../src/ui/universe/list';
import { makeSystem } from '../../../../src/universe/systems/make';
import type { StarAt } from '../../../../src/names/place/where';

const star: StarAt = { seed: 101, at: [.5, -.25, .01], light: 1, age: 4.6, metals: 0 };
const body = { galaxy: HOME, star, body: 'A1' };

function storage(kept = new Map<string, string>()) {
  const state = { full: false, refused: false };
  return { kept, state, store: {
    getItem: (k: string) => { if (state.refused) throw new DOMException('no', 'SecurityError'); return kept.get(k) ?? null; },
    setItem: (k: string, v: string) => { if (state.full) throw new DOMException('full', 'QuotaExceededError'); kept.set(k, v); },
  } };
}
function database() {
  const state = { full: false, refused: false, forms: new Map<string, unknown>(), log: new Map<string, unknown[]>(), lanes: 0 };
  const kept = (u: string): Kept => structuredClone({ snapshot: state.forms.get(u), entries: state.log.get(u) ?? [] });
  const room = () => {
    if (state.refused) throw new DOMException('refused', 'SecurityError');
    if (state.full) throw new DOMException('full', 'QuotaExceededError');
  };
  const db: ChangeDb = {
    lane: async () => ++state.lanes,
    read: async u => kept(u),
    append: async (u, e) => { room(); state.log.set(u, [...state.log.get(u) ?? [], structuredClone(e)]); },
    compact: async (u, fold) => { const form = fold(kept(u)); if (form === undefined) return; room(); state.forms.set(u, structuredClone(form)); state.log.delete(u); },
    remove: async u => { if (state.refused) throw new DOMException('refused', 'SecurityError'); state.forms.delete(u); state.log.delete(u); },
  };
  return { db, state };
}
function page(disk = storage(), data = database()) {
  const said: string[] = [], changes = new ChangeShelf(), shelf = new Universes(disk.store);
  keepChanges(changes, w => said.push(w), () => {}, data.db);
  const doors: SaveDoors = { shelf, changeShelf: async () => changes };
  const store = async (m: Made) => { const s = changes.of(m.seed, undefined, m.id); await changes.read(s); return s; };
  const name = async (m: Made, to: string) => { const s = await store(m); s.set(body, 'name', to); return changes.settled(s); };
  const named = async (m: Made) => (await store(m)).systemEdits(HOME, star)?.['A1.name'];
  return { doors, shelf, changes, store, name, named, said, disk, data, again: () => page(disk, data) };
}
const value = <T>(r: { ok: true; value: T } | { ok: false; error: unknown }): T => { if (!r.ok) throw new Error(JSON.stringify(r.error)); return r.value; };
const make = async (p: ReturnType<typeof page>, name: string, seed = 7) => value(newSave(p.doors, { name, seed, start: 'spiral' }));

describe('each save has its own changes', () => {
  it('two of one seed share nothing', async () => {
    const p = page(), a = await make(p, 'a'), b = await make(p, 'b');
    await p.name(a, 'Mine');
    expect([await p.named(a), await p.named(b)]).toEqual(['Mine', undefined]);
  });

  it('a copy takes the changes along and then goes its own way, also after the page is closed', async () => {
    const p = page(), a = await make(p, 'a');
    await p.name(a, 'Shared');
    const b = value(await copySave(p.doors, a, 'a 2'));
    await p.name(b, 'Copy');
    expect([await p.named(a), await p.named(b)]).toEqual(['Shared', 'Copy']);
    const q = p.again(), [copy, first] = q.shelf.list as [Made, Made];
    expect([copy.name, await q.named(copy), first.name, await q.named(first)]).toEqual(['a 2', 'Copy', 'a', 'Shared']);
    const s = await q.store(copy);
    s.undo(); s.undo(); await q.changes.settled(s);
    expect([await q.named(copy), await q.named(first)]).toEqual([undefined, 'Shared']);
  });

  it('a copy of a save made before the page was opened has what is kept of it', async () => {
    const p = page(), a = await make(p, 'a');
    await p.name(a, 'Kept');
    const q = p.again(), b = value(await copySave(q.doors, q.shelf.list[0]!, 'b'));
    expect(await q.again().named(b)).toBe('Kept');
  });

  it('a deleted save takes its own changes and no other\'s; its number is not given again', async () => {
    const p = page(), a = await make(p, 'a');
    await p.name(a, 'One');
    const b = value(await copySave(p.doors, a, 'b'));
    value(await deleteSave(p.doors, a.id));
    expect([...p.data.state.forms.keys(), ...p.data.state.log.keys()]).toEqual(['save:' + b.id]);
    const c = await make(p, 'c');
    expect(c.id).not.toBe(a.id);
    const q = p.again();
    expect(q.shelf.list.map(m => m.name)).toEqual(['c', 'b']);
    expect([await q.named(b), await q.named(c), await q.named(a)]).toEqual(['One', undefined, undefined]);
  });
});

it('a save written to a file and read back is the same, field by field, and the same world stands', async () => {
  const p = page(), a = await make(p, 'Home'), s = await p.store(a);
  a.last = { hash: 'seed=7&time=5', universe: 7, moment: '5', name: 'x', when: 9 };
  renameSave(p.shelf, a.id, 'Home');
  const seeded = makeSystem({ seed: 101, mass: 1, age: 4.6, metals: 0 });
  s.clock = () => 1234n;
  const world = seeded.bodies.find(x => x.kind === 'planet')!.id;
  editSystem(s, HOME, star, { [world + '.name']: 'Kept', [world + '.mass']: seeded.bodies.find(x => x.id === world)!.mass * 1.5 }, seeded);
  const planet = applySystem(s, HOME, star, seeded).system;
  const file = value(await fileOfSave(p.doors, a));
  const q = page(), read = value(readFile(file)), b = value(await takeSave(q.doors, read)), t = await q.store(b);
  const { id: _a, last: was, ...kept } = a, { id: _b, last, ...back } = b;
  void _a; void _b;
  expect(back).toEqual(kept);
  expect(last).toEqual({ hash: 'time=5', moment: was!.moment, when: 0, name: '' });
  expect(t.folded()).toEqual(s.folded());
  expect(t.folded().changes.map(c => c.since)).toEqual(['1234', '1234']);
  expect(applySystem(t, HOME, star, seeded).system).toEqual(planet);
  expect(unpackSave(packSave(buildSave({ changes: t, moment: 5n })))!.changes).toEqual(t.folded().changes);
  value(await takeSave(q.doors, value(readFile(file))));
  expect(q.shelf.list).toHaveLength(2);
});

describe('what goes wrong has a name and is said', () => {
  it('each kind of file', () => {
    const save = (more: object) => JSON.stringify({ almagest: 'universe', version: 1, seed: 1, name: 'n', ...more });
    const kind = (text: string) => { const r = readFile(text); return r.ok ? 'read' : r.error.kind; };
    expect([kind('hello'), kind('{"a":1}'), kind(save({}).slice(0, -5)), kind(save({ seed: 'x' })), kind(save({ version: 2 })), kind(' '.repeat(2 ** 25 + 1)), kind(save({}))])
      .toEqual(['foreign file', 'foreign file', 'damaged file', 'damaged file', 'newer format', 'file too large', 'read']);
    expect(value(readFile(save({ world: 254 }))).newerWorld).toBe(true);
    for (const k of ['foreign file', 'damaged file', 'newer format'] as const) expect(saysOfSave({ kind: k })).toMatch(/^[A-Z]/);
  });

  it('full or refused storage', async () => {
    const p = page(), a = await make(p, 'a'), heard: string[] = [];
    p.shelf.hear = f => heard.push(f.kind);
    p.disk.state.full = true;
    expect(newSave(p.doors, { name: 'b', seed: 1, start: 'spiral' })).toEqual({ ok: false, error: { kind: 'storage full' } });
    p.disk.state.full = false;
    p.disk.state.refused = true;
    expect(renameSave(p.shelf, a.id, 'z')).toEqual({ ok: false, error: { kind: 'storage refused' } });
    expect(heard).toEqual(['storage full', 'storage refused']);
    p.disk.state.refused = false;
    await p.name(a, 'Stays');
    p.disk.state.full = true;
    expect((await deleteSave(p.doors, a.id)).ok).toBe(false);
    p.disk.state.full = false;
    expect(await p.again().named(a)).toBe('Stays');
  });

  it('a full database: the change, the copy and the file from elsewhere each say so', async () => {
    const p = page(), a = await make(p, 'a');
    await p.name(a, 'One');
    p.data.state.full = true;
    expect(await p.name(a, 'Two')).toEqual({ ok: false, error: { kind: 'storage full' } });
    expect(p.said).toContain(saysOfSave({ kind: 'storage full' }));
    expect(await copySave(p.doors, a, 'b')).toEqual({ ok: false, error: { kind: 'storage full' } });
    expect((await fileOfSave(p.doors, a)).ok).toBe(false);
    p.data.state.full = false;
    expect((await p.changes.settled(await p.store(a))).ok).toBe(true);
    expect(await p.again().named(a)).toBe('Two');
  });

  it('a damaged list of saves is set aside before anything is written where it was', () => {
    const disk = storage(new Map([['almagest.universes', '[{"name":"cut']])), shelf = new Universes(disk.store);
    expect(shelf.fault).toEqual({ kind: 'damaged list' });
    disk.state.full = true;
    const draft = { name: 'n', seed: 2, start: 'spiral' } as const;
    expect(shelf.add(draft)).toEqual({ ok: false, error: { kind: 'storage full' } });
    expect(disk.kept.get('almagest.universes')).toBe('[{"name":"cut');
    expect(shelf.list).toEqual([]);
    disk.state.full = false;
    expect(shelf.add(draft).ok).toBe(true);
    expect(disk.kept.get('almagest.universes.damaged.1')).toBe('[{"name":"cut');
    expect(new Universes(disk.store).list.map(m => m.name)).toEqual(['n']);
  });

  it('entries of a newer page and unreadable ones are written back as they were', () => {
    const newer = { id: 5, format: 2, name: 'new', seed: 3, start: 'spiral', more: 1 }, disk = storage(new Map([['almagest.universes', JSON.stringify([newer, { odd: true }])]]));
    const shelf = new Universes(disk.store);
    expect(shelf.list).toEqual([]);
    value(shelf.add({ name: 'n', seed: 2, start: 'spiral' }));
    expect(JSON.parse(disk.kept.get('almagest.universes')!).slice(1)).toEqual([newer, { odd: true }]);
  });

  it('a full list takes no more, and drops none', async () => {
    const p = page();
    for (let i = 0; i < MOST_SAVES; i++) value(p.shelf.add({ name: 'n' + i, seed: 2, start: 'spiral' }));
    expect(newSave(p.doors, { name: 'x', seed: 1, start: 'spiral' })).toEqual({ ok: false, error: { kind: 'too many saves' } });
    expect(new Universes(p.disk.store).list).toHaveLength(MOST_SAVES);
  });

  it('a newer format in the database is neither read nor written beside', async () => {
    const data = database(), form = { v: 2, world: 1, items: ['?'] };
    data.state.forms.set('1', form);
    const p = page(storage(), data), s = p.changes.of(1);
    await p.changes.read(s);
    s.set(body, 'name', 'x');
    expect(await p.changes.settled(s)).toEqual({ ok: false, error: { kind: 'newer format' } });
    expect([data.state.forms.get('1'), data.state.log.get('1')]).toEqual([form, undefined]);
  });
});

it('two tabs keep each other\'s saves, names and deletions', () => {
  const disk = storage(), a = new Universes(disk.store), first = value(a.add({ name: 'first', seed: 2, start: 'spiral' }));
  const b = new Universes(disk.store), second = value(b.add({ name: 'second', seed: 3, start: 'spiral' }));
  renameSave(b, first.id, 'renamed');
  const third = value(a.add({ name: 'third', seed: 4, start: 'spiral' }));
  expect(new Universes(disk.store).list.map(m => m.name).sort()).toEqual(['renamed', 'second', 'third']);
  b.drop(second.id);
  a.write();
  expect(a.list.map(m => m.id).sort()).toEqual([first.id, third.id].sort());
  expect(new Universes(disk.store).list).toHaveLength(2);
});

it('an undo takes a change away wholly, date and all', async () => {
  const p = page(), a = await make(p, 'a'), s = await p.store(a);
  p.changes.clock = () => 77n;
  s.set(body, 'name', 'x');
  expect(s.folded().changes[0]).toMatchObject({ since: '77', order: expect.any(Number) });
  s.set({ ...body, body: 'A2' }, 'name', 'y');
  const [one, two] = s.folded().changes;
  expect(two!.order).toBeGreaterThan(one!.order);
  s.undo(); s.undo();
  await p.changes.settled(s);
  expect((await p.again().store(a)).folded()).toEqual({ changes: [], tiles: [] });
});

it('the verb does each action and answers once it is written', async () => {
  const p = page();
  let here: number | undefined;
  const world: SavesFace = { ...p.doors, madeHere: () => p.shelf.list.find(m => m.id === here), keep: () => p.shelf.write(), enter: id => { here = id; return { ok: true, value: { reloads: false } }; } };
  const ask = (...args: string[]) => universesVerb(world, args) as Promise<Record<string, never>>;
  const { id } = await ask('new', '7', 'My', 'home') as unknown as { id: number };
  await ask('open', String(id));
  await p.name(p.shelf.list[0]!, 'Kept');
  const copy = await ask('copy', String(id), 'Twin') as unknown as { id: number };
  await ask('rename', String(copy.id), 'Other');
  const listed = await ask() as unknown as { universes: { name: string; changes: number; here: boolean }[] };
  expect(listed.universes.map(u => [u.name, u.changes, u.here])).toEqual([['Other', 1, false], ['My home', 1, true], ['First', 0, false]]);
  const { file } = await ask('file', String(copy.id)) as unknown as { file: string };
  expect(value(readFile(file)).made).toMatchObject({ name: 'Other', changes: [{ value: 'Kept' }] });
  expect(openSave(file)?.save).toMatchObject({ name: 'Other', changes: [{ value: 'Kept' }] });
  const taken = await ask('take', file) as unknown as { id: number };
  await ask('delete', String(copy.id));
  expect(p.again().shelf.list.map(m => m.id)).toEqual([taken.id, id]);
  expect(await ask('keep')).toEqual({ kept: id });
  await expect(ask('delete', '0')).rejects.toThrow('stays as it is');
  await expect(ask('open', '12345')).rejects.toThrow('no such universe');
  await expect(ask('take', 'nonsense')).rejects.toThrow('not an Almagest universe');
});

it('imports and persists all validated ground tiles from a universe file', async () => {
  const p = page();
  const tiles = Array.from({ length: 65 }, (_, i) => makeGroundTile({
    ...body, ground: { face: 0, level: 4, i: i % 16, j: Math.floor(i / 16) },
  }, [{ x: 0, y: 0, deltaM: i + 1 }], 2));
  const read = value(readFile(saveToJson(saveOfMade({ id: 1, name: 'Ground', seed: 7, start: 'spiral', tiles }))));
  expect(read.refused).toBe(0);
  const imported = value(await takeSave(p.doors, read));
  const kept = (await p.again().store(imported)).folded().tiles;
  expect(kept).toHaveLength(tiles.length);
  expect(kept.map(tile => tile.deltas[0]).sort((a, b) => a! - b!)).toEqual(tiles.map(tile => tile.deltas[0]));
});

it('returns a storage refusal without leaving a save in the shelf', () => {
  const disk = storage(), shelf = new Universes(disk.store);
  disk.state.refused = true;
  expect(shelf.add({ name: 'Denied', seed: 2, start: 'spiral' })).toEqual({ ok: false, error: { kind: 'storage refused' } });
  expect(shelf.list).toEqual([]);
});

describe('nothing half done across localStorage and IndexedDB', () => {
  const dbKeys = (p: ReturnType<typeof page>) => new Set([...p.data.state.forms.keys(), ...p.data.state.log.keys()]);

  it('copySave leaves both stores unchanged when IndexedDB or localStorage fails', async () => {
    const p = page(), a = await make(p, 'a');
    await p.name(a, 'Kept');
    const keysBefore = dbKeys(p);

    p.data.state.full = true;
    expect(await copySave(p.doors, a, 'HalfCopy')).toEqual({ ok: false, error: { kind: 'storage full' } });
    expect(p.shelf.list.map(m => m.id)).toEqual([a.id]);
    expect(p.again().shelf.list.map(m => m.id)).toEqual([a.id]);
    expect(dbKeys(p)).toEqual(keysBefore);

    p.data.state.full = false;
    p.disk.state.full = true;
    expect(await copySave(p.doors, a, 'NoShelfCopy')).toEqual({ ok: false, error: { kind: 'storage full' } });
    expect(p.shelf.list.map(m => m.id)).toEqual([a.id]);
    expect(dbKeys(p)).toEqual(keysBefore);
    p.disk.state.full = false;
    expect(await p.again().named(a)).toBe('Kept');
  });

  it('takeSave leaves both stores unchanged when IndexedDB or localStorage fails', async () => {
    const source = page(), orig = await make(source, 'Source');
    await source.name(orig, 'Brought');
    const file = value(await fileOfSave(source.doors, orig));

    const p = page();
    p.data.state.full = true;
    expect(await takeSave(p.doors, value(readFile(file)))).toEqual({ ok: false, error: { kind: 'storage full' } });
    expect(p.shelf.list).toEqual([]);
    expect(p.again().shelf.list).toEqual([]);
    expect([...dbKeys(p)]).toEqual([]);

    p.data.state.full = false;
    p.disk.state.full = true;
    expect(await takeSave(p.doors, value(readFile(file)))).toEqual({ ok: false, error: { kind: 'storage full' } });
    expect(p.shelf.list).toEqual([]);
    expect([...dbKeys(p)]).toEqual([]);
  });

  it('deleteSave leaves both stores unchanged when IndexedDB or localStorage fails', async () => {
    const p = page(), a = await make(p, 'a');
    await p.name(a, 'Stays');

    p.data.state.refused = true;
    expect(await deleteSave(p.doors, a.id)).toEqual({ ok: false, error: { kind: 'storage refused' } });
    expect(p.shelf.list.map(m => m.id)).toEqual([a.id]);
    expect(p.again().shelf.list.map(m => m.id)).toEqual([a.id]);
    p.data.state.refused = false;
    expect(await p.again().named(a)).toBe('Stays');

    p.disk.state.full = true;
    expect(await deleteSave(p.doors, a.id)).toEqual({ ok: false, error: { kind: 'storage full' } });
    expect(p.shelf.list.map(m => m.id)).toEqual([a.id]);
    p.disk.state.full = false;
    expect(await p.again().named(a)).toBe('Stays');
  });
});
