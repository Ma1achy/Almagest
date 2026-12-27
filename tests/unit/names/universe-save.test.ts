import { describe, expect, it, vi } from 'vitest';
import { STORE } from '../../../src/core/math/cube';
import { addedId, isAddedId } from '../../../src/names/change/address';
import { changeWork } from './change/work';
import { ChangeIndex } from '../../../src/names/change/index';
import { UniverseChanges } from '../../../src/names/change/updates';
import { readEntry, readSnapshot, writeEntry, writeSnapshot, type LogEntry } from '../../../src/names/change/log';
import { applySystem } from '../../../src/names/change/system';
import {
  DEFAULT_TILE_SCALE_M, makeGroundTile, packTileData, unpackTileData,
} from '../../../src/names/place/ground-tile';
import { fromLayers, layersOf, readPlace, WORLD, writePlace, type PlaceRecord } from '../../../src/names/place';
import { buildSave, openSave, packSave, readSaveHash, saveHash, saveToJson, unpackSave } from '../../../src/names/saving/write';
import type { GalaxyAt, StarAt } from '../../../src/names/place/where';
import { HOME } from '../../../src/session/universe';
import { fromFile, openUniverseFile, toFile } from '../../../src/ui/universe/list';
import { makeSystem } from '../../../src/universe/systems/make';
import { applyEdits, edited, isAddedBodyId, seedValue } from '../../../src/universe/systems/edit';
import { dwarf } from '../../../src/universe/systems/bodies';
import { bodyOf, periodOf, SUN_KG, SUN_M } from '../../../src/universe/systems/record';

const galaxyA: GalaxyAt = HOME;
const galaxyB: GalaxyAt = { level: 9, cell: [1, -2, 3], path: [0] };
const starA: StarAt = { seed: 101, at: [0.5, -0.25, 0.01], light: 1.2, age: 4.6, metals: 0, in: [2, 1, 2, 3, 4] };
const starB: StarAt = { seed: 202, at: [-0.8, 0.4, -0.02], light: 0.7, age: 6.1, metals: -0.2, in: [2, -1, 0, 5, 9] };

describe('causes-only system edits, added ids, and setting back', () => {
  it('setting a star mass recomputes unpinned radius, temperature, orbital periods, and planet warmth; pinned values stay pinned', () => {
    const base = makeSystem({ seed: 7, mass: 1, age: 4.6, metals: 0, stars: 1 });
    const star = bodyOf(base, 'A')!;
    const planet = base.bodies.find(b => b.kind === 'planet')!;
    const newMass = 2.0 * SUN_KG;

    const onlyMass = edited(base, { 'A.mass': newMass });
    const expectedStar = dwarf(2.0);
    expect(bodyOf(onlyMass, 'A')!.mass).toBe(newMass);
    expect(bodyOf(onlyMass, 'A')!.radius).toBeCloseTo(expectedStar.radius * SUN_M, -3);
    expect(bodyOf(onlyMass, 'A')!.temperature).toBeCloseTo(expectedStar.temperature, 4);
    expect(bodyOf(onlyMass, 'A')!.warmth).toBeCloseTo(expectedStar.temperature, 4);
    expect(bodyOf(onlyMass, planet.id)!.warmth).toBeGreaterThan(planet.warmth);
    expect(periodOf(onlyMass, planet.id)).toBeLessThan(periodOf(base, planet.id));

    // Only what the person set is pinned: pinning temperature too keeps temperature pinned while radius still follows mass.
    const massAndTemp = edited(base, { 'A.mass': newMass, 'A.temperature': 4200 });
    expect(bodyOf(massAndTemp, 'A')!.temperature).toBe(4200);
    expect(bodyOf(massAndTemp, 'A')!.radius).toBeCloseTo(expectedStar.radius * SUN_M, -3);

    // What the seed says, by which a value set back is known.
    expect(seedValue(base, 'A.mass')).toBe(star.mass);
    expect(seedValue(base, `${planet.id}.name`)).toBe(planet.name);
    expect(edited(base, {})).toBe(base);
  });

  it('allocates added body and thing ids that no procedural seed can generate', () => {
    const store = new UniverseChanges({ seed: 7 });
    const bodyId = store.allocateBodyId('A', 'planet');
    const moonId = store.allocateBodyId(bodyId, 'moon');
    const beltId = store.allocateBodyId('A', 'belt');
    const thingId = store.allocateThingId();
    expect(isAddedBodyId(bodyId)).toBe(true);
    expect(isAddedBodyId(moonId)).toBe(true);
    expect(isAddedBodyId(beltId)).toBe(true);
    expect(isAddedId(thingId)).toBe(true);
    expect(addedId(1)).toBe('#1');

    // Verify no seeded system ever produces an added id.
    for (let seed = 1; seed <= 30; seed++) {
      const sys = makeSystem({ seed, mass: 1, age: 4.6, metals: 0 });
      for (const b of sys.bodies) expect(isAddedBodyId(b.id)).toBe(false);
      for (const b of sys.belts) expect(isAddedBodyId(b.id)).toBe(false);
    }

    // Verify added body id works cleanly in applyEdits.
    const base = makeSystem({ seed: 11, mass: 1, age: 4.6, metals: 0, stars: 1 });
    const { system, unplaced } = applyEdits(base, { ['+' + bodyId]: 'planet', [`${bodyId}.name`]: 'New World' });
    expect(unplaced).toEqual([]);
    expect(bodyOf(system, bodyId)?.name).toBe('New World');
  });
});

describe('universe save: bit-for-bit round-trip, order independence, set-back, journal & crash recovery', () => {
  it('save, open in a new engine (JSON and packed binary), same world bit for bit', () => {
    const store = new UniverseChanges({ seed: 42, recipe: { imagined: 0.4, planets: 1.5 } });
    store.set({ galaxy: galaxyA }, 'dust', 1.35);
    store.set({ galaxy: galaxyA, star: starA, body: 'A' }, 'mass', 1.8 * SUN_KG);
    store.set({ galaxy: galaxyB, star: starB, body: 'A1' }, 'name', 'Far Haven');
    const addedBody = store.allocateBodyId('A', 'planet');
    store.add({ galaxy: galaxyA, star: starA, body: addedBody }, 'planet');
    store.set({ galaxy: galaxyA, star: starA, body: addedBody }, 'name', 'Kepler Added');
    const addedThing = store.add({ galaxy: galaxyA, star: starA, body: 'A1', ground: { face: 0, level: 2, i: 1, j: 3 } }, 'marker');
    store.set(addedThing, 'heightM', 12.5);
    const testTile = makeGroundTile(
      { galaxy: galaxyA, star: starA, body: 'A1', ground: { face: 0, level: 0, i: 0, j: 0 } },
      [{ x: 10, y: 12, deltaM: -4.25 }, { x: 11, y: 12, deltaM: 3.5 }],
    );
    store.setGroundTile(testTile);

    const save = buildSave({
      changes: store,
      moment: 9876543210987654321n,
      start: 'barred',
      name: 'Saved Universe',
      view: {
        scene: { galaxy: galaxyA },
        camera: { offset: [1.5, -2.5, 0.25], turn: [0, 0, 0, 1], fov: 45, mode: 'fly' },
      },
    });

    // JSON text form round-trip
    const json = saveToJson(save);
    expect(json).not.toMatch(/\/Users\/|\/Volumes\/|"when"/);
    const fromJson = openSave(json)!;
    expect(fromJson.worldMismatch).toBeNull();
    expect(fromJson.save).toEqual(save);

    // Packed binary form + link hash round-trip
    const packed = packSave(save);
    expect(packed.byteLength).toBeLessThan(json.length);
    const fromPacked = openSave(packed)!;
    expect(fromPacked.worldMismatch).toBeNull();
    expect(fromPacked.save).toEqual(save);
    expect(readSaveHash(`check ${saveHash(save)} here`)).toEqual(save);

    // Flipping any bit in packed save is rejected by CRC-32.
    const corrupt = packed.slice();
    corrupt[corrupt.length >> 1]! ^= 1;
    expect(unpackSave(corrupt)).toBeNull();

    // Rebuilding systems in a brand-new engine from original store vs reopened store yields bit-for-bit identical worlds.
    const baseA = makeSystem({ seed: starA.seed, mass: 1, age: starA.age, metals: starA.metals, stars: 1 });
    const baseB = makeSystem({ seed: starB.seed, mass: 1, age: starB.age, metals: starB.metals, stars: 1 });
    expect(applySystem(fromPacked.changes, galaxyA, starA, baseA).system).toEqual(applySystem(store, galaxyA, starA, baseA).system);
    expect(applySystem(fromPacked.changes, galaxyB, starB, baseB).system).toEqual(applySystem(store, galaxyB, starB, baseB).system);
    expect(fromJson.changes.groundTile(galaxyA, starA, 'A1', 0, 0, 0, 0)).toEqual({ ...testTile, since: '0', order: expect.any(Number) });

    // Next allocated id after opening never collides with previously added ids.
    const nextId = fromPacked.changes.allocateThingId();
    expect(nextId).not.toBe(addedThing.thing);
  });

  it('order of visits does not matter: A then B produces the exact same folded save as B then A', () => {
    const first = new UniverseChanges({ seed: 9 });
    first.set({ galaxy: galaxyA }, 'dust', 0.8);
    first.set({ galaxy: galaxyA, star: starA, body: 'A1' }, 'name', 'Alpha');
    first.set({ galaxy: galaxyB }, 'bar', 0.5);
    first.set({ galaxy: galaxyB, star: starB, body: 'A1' }, 'name', 'Beta');

    const second = new UniverseChanges({ seed: 9 });
    second.set({ galaxy: galaxyB, star: starB, body: 'A1' }, 'name', 'Beta');
    second.set({ galaxy: galaxyB }, 'bar', 0.5);
    second.set({ galaxy: galaxyA, star: starA, body: 'A1' }, 'name', 'Alpha');
    second.set({ galaxy: galaxyA }, 'dust', 0.8);

    const save1 = buildSave({ changes: first, moment: 100n });
    const save2 = buildSave({ changes: second, moment: 100n });
    // Each change keeps its place in the order of making, and in nothing else does the order show.
    const unordered = <T extends typeof save1>(s: T) => ({ ...s, changes: s.changes.map(c => ({ ...c, order: 0 })) });
    expect(saveToJson(unordered(save1))).toBe(saveToJson(unordered(save2)));
    expect(packSave(unordered(save1))).toEqual(packSave(unordered(save2)));
    expect(save1.changes.map(c => c.order)).not.toEqual(save2.changes.map(c => c.order));
  });

  it('a change set back leaves no trace (fields, added-then-removed things, and zeroed ground tiles)', () => {
    const store = new UniverseChanges({ seed: 13 });
    store.set({ galaxy: galaxyA }, 'dust', 1.4, 0.5);
    expect(store.size).toBe(1);
    store.set({ galaxy: galaxyA }, 'dust', 0.5, 0.5);
    expect(store.size).toBe(0);

    const added = store.add({ galaxy: galaxyA, star: starA, body: 'A1', ground: { face: 1, level: 3, i: 2, j: 1 } }, 'rock');
    store.set(added, 'scale', 2.5);
    expect(store.size).toBe(2);
    store.drop(added);
    expect(store.size).toBe(0);

    const tileAddr = { galaxy: galaxyA, star: starA, body: 'A1', ground: { face: 0, level: 0, i: 0, j: 0 } };
    store.setGroundTile(makeGroundTile(tileAddr, [{ x: 5, y: 5, deltaM: 2.0 }]));
    expect(store.size).toBe(1);
    store.setGroundTile(makeGroundTile(tileAddr, [{ x: 5, y: 5, deltaM: 0 }]));
    expect(store.size).toBe(0);

    const folded = store.folded();
    expect(folded.changes).toEqual([]);
    expect(folded.tiles).toEqual([]);
  });

  it('appends as made: undo, redo, and a start from the compact form and what followed it lose nothing', () => {
    const entries: unknown[] = [], store = new UniverseChanges({ seed: 77, log: { append: (e: LogEntry) => entries.push(structuredClone(writeEntry(e))) } });
    store.set({ galaxy: galaxyA, star: starA, body: 'A1' }, 'name', 'First');
    const compact = structuredClone(writeSnapshot(store.snapshot())), from = entries.length;
    store.set({ galaxy: galaxyA, star: starA, body: 'A1' }, 'name', 'Second');
    store.set({ galaxy: galaxyB, star: starB, body: 'A1' }, 'name', 'Other');
    expect(store.undo()).toBe(true);
    expect(store.systemEdits(galaxyB, starB)).toBeUndefined();
    expect(store.systemEdits(galaxyA, starA)).toEqual({ 'A1.name': 'Second' });

    const recovered = new UniverseChanges({ seed: 77 });
    recovered.hydrate(readSnapshot(compact)!.snapshot, entries.slice(from).map(e => readEntry(e)!));
    expect(recovered.systemEdits(galaxyA, starA)).toEqual({ 'A1.name': 'Second' });
    expect(recovered.systemEdits(galaxyB, starB)).toBeUndefined();
    expect(recovered.redo()).toBe(true);
    expect(recovered.systemEdits(galaxyB, starB)).toEqual({ 'A1.name': 'Other' });
    expect(recovered.undo()).toBe(true);
    expect(recovered.undo()).toBe(true);
    expect(recovered.systemEdits(galaxyA, starA)).toEqual({ 'A1.name': 'First' });
  });
});

describe('WORLD rise, unplaced changes, ground difference tiles, and PlaceRecord / Made extension', () => {
  it('opening a save from an older WORLD flags mismatch, lists unplaced changes, and drops nothing silently', () => {
    const base = makeSystem({ seed: starA.seed, mass: 1, age: starA.age, metals: starA.metals, stars: 1 });
    const existing = base.bodies.find(b => b.kind === 'planet')!;
    const store = new UniverseChanges({ seed: 5, world: WORLD - 1 });
    store.set({ galaxy: galaxyA, star: starA, body: existing.id }, 'name', 'Still Here');
    store.set({ galaxy: galaxyA, star: starA, body: 'A99' }, 'name', 'Gone World');
    store.set({ galaxy: galaxyB, star: starB, body: 'A1' }, 'name', 'Gone Star');
    const oldSave = buildSave({ changes: store, moment: 0n, world: WORLD - 1 });

    const opened = openSave(saveToJson(oldSave), {
      makeSystem: (_g, s) => s.seed === starA.seed ? base : null,
    })!;
    expect(opened.worldMismatch).toEqual({ saved: WORLD - 1, current: WORLD });
    expect(opened.unplaced.length).toBe(2);
    expect(opened.unplaced.some(u => u.change.address.body === 'A99' && /no longer/i.test(u.why))).toBe(true);
    expect(opened.unplaced.some(u => u.change.address.star?.seed === starB.seed && /no longer/i.test(u.why))).toBe(true);

    // Valid change still applies under the new rules.
    const { system } = applySystem(opened.changes, galaxyA, starA, base);
    expect(bodyOf(system, existing.id)!.name).toBe('Still Here');
    // Nothing was dropped silently from the store.
    expect(opened.changes.folded().changes).toHaveLength(3);
  });

  it('ground difference tile packs compactly and round-trips losslessly', () => {
    const addr = { galaxy: galaxyA, star: starA, body: 'A1', ground: { face: 0, level: 0, i: 0, j: 0 } };
    const edits = Array.from({ length: 40 }, (_, k) => ({ x: 20 + (k % 8), y: 20 + Math.floor(k / 8), deltaM: -12.5 + k * 0.25 }));
    const tile = makeGroundTile(addr, edits, STORE, DEFAULT_TILE_SCALE_M);
    const bytes = packTileData(tile.side, tile.scaleM, tile.deltas);
    // 40 edited samples out of 4,356 should pack into a tiny sparse block (< 250 bytes).
    expect(bytes.byteLength).toBeLessThan(250);
    const back = unpackTileData(bytes)!;
    expect(back.side).toBe(STORE);
    expect(back.scaleM).toBeCloseTo(DEFAULT_TILE_SCALE_M, 6);
    expect(back.deltas).toEqual(tile.deltas);
  });

  it('extends PlaceRecord and Made universe files with multi-place changes without breaking frozen bytes', () => {
    const store = new UniverseChanges({ seed: 99 });
    store.set({ galaxy: galaxyA, star: starA, body: 'A1' }, 'name', 'First');
    store.set({ galaxy: galaxyB, star: starB, body: 'A2' }, 'name', 'Second');
    const folded = store.folded();

    const rec: PlaceRecord = {
      world: WORLD,
      universe: 99,
      scene: { galaxy: galaxyA },
      moment: 42n,
      camera: { offset: [1, 2, 3], turn: [0, 0, 0, 1], fov: 40, mode: 'fly' },
      changes: folded.changes,
    };
    const readWhole = readPlace(writePlace(rec, 'whole'))!;
    expect(readWhole.missing).toEqual([]);
    expect(readWhole.record.changes).toEqual(folded.changes);
    expect(fromLayers(layersOf(rec))!.missing).toContain('settings');

    const json = toFile({ id: 1, name: 'Two Places', seed: 99, start: 'spiral', world: WORLD, changes: folded.changes });
    const back = fromFile(json)!;
    expect(back.changes).toEqual(folded.changes);
    expect(openUniverseFile(json)!.opened.worldMismatch).toBeNull();
  });

  it('10,000 changes across the universe: compact packed size, one index write per change, and O(1) lookup for untouched regions', () => {
    const store = new UniverseChanges({ seed: 12345 });
    const galaxies: GalaxyAt[] = Array.from({ length: 100 }, (_, i) => ({ level: 9, cell: [i, -i, i % 7], path: [0] }));
    const stars: StarAt[] = Array.from({ length: 500 }, (_, i) => ({
      seed: 1000 + i,
      at: [i * 0.001, -i * 0.001, 0.01],
      light: 1,
      age: 4.5,
      metals: 0,
      in: [3, i % 20, Math.floor(i / 20), 0, i % 100],
    }));

    for (let k = 0; k < 10_000; k++) {
      const g = galaxies[Math.floor(k / 100) % galaxies.length]!;
      const s = stars[k % stars.length]!;
      const body = `A${1 + (Math.floor(k / 500) % 10)}`;
      const field = k < 5000 ? 'mass' : 'orbit.a';
      store.set({ galaxy: g, star: s, body }, field, field === 'mass' ? 1e24 + k * 1e20 : 1e11 + k * 1e6);
    }
    expect(store.size).toBe(10_000);

    const save = buildSave({ changes: store, moment: 0n });
    const packed = packSave(save);
    const put = vi.spyOn(ChangeIndex.prototype, 'put');
    const opened = openSave(packed)!;
    const indexed = put.mock.calls.length;
    put.mockRestore();
    expect(opened.save.changes).toHaveLength(10_000);
    expect(packed.byteLength).toBeLessThan(350_000);
    expect(indexed).toBe(opened.save.changes.length);

    const untouchedStar: StarAt = { seed: 999_999, at: [9, 9, 9], light: 1, age: 4.5, metals: 0 };
    const indexes = changeWork(opened.changes);
    let hits = 0;
    for (let i = 0; i < 10_000; i++) if (opened.changes.systemEdits(galaxyA, untouchedStar) !== undefined) hits++;
    expect(hits).toBe(0);
    for (const index of indexes) expect(index).toEqual({ lookups: 10_000, reads: 0, writes: 0, scans: 0 });
    expect(opened.changes.systemEdits(galaxies[0]!, stars[0]!)).toBeDefined();
  });
});
