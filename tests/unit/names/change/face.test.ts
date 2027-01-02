import { expect, it, vi } from 'vitest';
import { addressKey } from '../../../../src/names/change/address';
import { changesFace } from '../../../../src/names/change/face';
import { UniverseChanges } from '../../../../src/names/change/updates';
import { makeGroundTile } from '../../../../src/names/place/ground-tile';
import { buildSave, openSave, packSave } from '../../../../src/names/saving/write';
import { HOME } from '../../../../src/universe/address/home';
import type { StarAt } from '../../../../src/names/place/where';

const star: StarAt = { seed: 101, at: [0, 0, 0], light: 1, age: 4.6, metals: 0, in: [2, 1, 2, 0, 4] };
const sun = { galaxy: HOME, star, body: 'A' };
const planet = { ...sun, body: 'A1' };
const ground = { face: 0, level: 4, i: 2, j: 3 };
const tile = makeGroundTile({ ...planet, ground }, [{ x: 0, y: 0, deltaM: 2 }]);
const temperature = '@stars.temperature';

async function at(face: ReturnType<typeof changesFace>, address: Parameters<typeof addressKey>[0]) {
  const answer = await face.of({ address: addressKey(address), moment: 10n });
  expect(answer.ok).toBe(true);
  if (!answer.ok) throw new Error(answer.error.kind);
  return answer.value;
}

it('reports each changed address once per transaction, after the answers and undo history are ready', async () => {
  const store = new UniverseChanges(), face = changesFace(store), nothing = await at(face, sun);
  const heard = vi.fn((addresses: readonly string[]) => ({ addresses, canUndo: store.canUndo }));
  const off = face.moved(heard);
  store.transaction(() => {
    store.set(sun, temperature, 6000);
    store.set(sun, '@stars.name', 'Home');
    expect(heard).not.toHaveBeenCalled();
  });
  expect(heard.mock.results[0]?.value).toEqual({ addresses: [addressKey(sun)], canUndo: true });
  expect((await at(face, sun)).value(temperature)).toBe(6000);
  expect(nothing.value(temperature)).toBeUndefined();
  expect((await at(face, planet)).records).toEqual([]);
  expect(openSave(packSave(buildSave({ changes: store, moment: 10n })))?.changes.folded().changes).toEqual(store.folded().changes);
  store.set(sun, temperature, 6000);
  expect(heard).toHaveBeenCalledTimes(1);
  expect(store.undo()).toBe(true);
  expect(heard).toHaveBeenNthCalledWith(2, [addressKey(sun)]);
  expect((await at(face, sun)).value(temperature)).toBeUndefined();
  off();
  expect(store.redo()).toBe(true);
  expect(heard).toHaveBeenCalledTimes(2);
  expect((await at(face, sun)).value(temperature)).toBe(6000);
});

it('hands a saved tile to its body and tile address and reports when either answer changes', async () => {
  const original = new UniverseChanges();
  original.setGroundTile(tile);
  const loaded = openSave(packSave(buildSave({ changes: original, moment: 10n })))?.changes;
  expect(loaded).toBeDefined();
  const face = changesFace(loaded!), heard = vi.fn();
  face.moved(heard);
  const readTile = async (address: Parameters<typeof addressKey>[0]) => (await at(face, address)).tile(ground.face, ground.level, ground.i, ground.j);
  expect(await readTile(planet)).toEqual(original.folded().tiles[0]);
  expect((await at(face, planet)).tileDates).toEqual([0n]);
  expect((await at(face, sun)).tileDates).toEqual([]);
  const detached = await readTile(tile.address);
  expect(detached?.deltas[0]).toBe(tile.deltas[0]);
  detached!.deltas[0] = 0;
  expect((await readTile(tile.address))?.deltas[0]).toBe(tile.deltas[0]);
  expect(await readTile(sun)).toBeUndefined();
  loaded!.setGroundTile({ ...tile, deltas: new Int32Array(tile.deltas.length) });
  expect(heard).toHaveBeenCalledExactlyOnceWith([addressKey(planet), addressKey(tile.address)]);
  expect(await readTile(planet)).toBeUndefined();
  expect(loaded!.undo()).toBe(true);
  expect((await readTile(planet))?.deltas[0]).toBe(tile.deltas[0]);
});

it('invalidates a preview displaced by an identical own value, and reports external additions and removals together', async () => {
  const store = new UniverseChanges(), face = changesFace(store), heard = vi.fn();
  store.set(sun, temperature, 6000);
  store.look('Link', [{ ...store.folded().changes[0]!, value: 7000 }]);
  expect((await at(face, sun)).value(temperature)).toBe(7000);
  face.moved(heard);
  const version = store.version;
  store.set(sun, temperature, 6000);
  expect(store.version).toBeGreaterThan(version);
  expect(heard).toHaveBeenNthCalledWith(1, [addressKey(sun)]);
  expect((await at(face, sun)).value(temperature)).toBe(6000);
  const remote = new UniverseChanges();
  remote.set(planet, '@life.name', 'Forest');
  store.rebase(remote.snapshot(), []);
  expect(heard).toHaveBeenNthCalledWith(2, [addressKey(sun), addressKey(planet)]);
  expect((await at(face, sun)).value(temperature)).toBeUndefined();
  expect((await at(face, planet)).value('@life.name')).toBe('Forest');
});

it('names the edits that bear on a place: those of its star, of its ground and of its galaxy, and none of another star', async () => {
  const store = new UniverseChanges(), face = changesFace(store), other = { ...sun, star: { ...star, seed: 202, in: [2, 1, 2, 0, 5] as StarAt['in'] } }, here = async () => (await at(face, planet)).stateHere;
  expect(await here()).toBe('as made');
  store.set(other, temperature, 6000);
  expect(await here()).toBe('as made');
  expect((await at(face, planet)).state).not.toBe('as made');
  store.set(sun, temperature, 6000);
  const hot = await here();
  store.setGroundTile(tile);
  const dug = await here();
  expect(new Set(['as made', hot, dug]).size).toBe(3);
  store.undo();
  expect(await here()).toBe(hot);
  const again = new UniverseChanges();
  again.set(sun, temperature, 6000);
  expect((await at(changesFace(again), planet)).stateHere).not.toBe('as made');
});
