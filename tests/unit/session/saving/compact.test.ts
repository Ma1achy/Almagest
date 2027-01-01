import { describe, expect, it } from 'vitest';
import { worldDestination, worldQuery } from '../../../../src/app/destination';
import { BareWorld } from '../../../../src/app/world';
import { failed, succeeded } from '../../../../src/core/result';
import { defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import { PRESETS } from '../../../../src/makers/cosmos/galaxy/presets/galaxies';
import { readSnapshot, writeSnapshot } from '../../../../src/names/change/log';
import { UniverseChanges } from '../../../../src/names/change/updates';
import { namedPlacesOf } from '../../../../src/names/own';
import { Finder } from '../../../../src/search/find/match';
import { makeGroundTile } from '../../../../src/names/place/ground-tile';
import type { StarAt } from '../../../../src/names/place/where';
import { buildSave, openSave, packSave, saveToJson, unpackSave } from '../../../../src/names/saving/write';
import { BareSession } from '../../../../src/session/index';
import { BareChanges } from '../../../../src/session/saving/kept-changes';
import saving from '../../../../src/session/saving/plug';
import { savingFor } from '../../../../src/session/saving/registry';
import { eyeIn, savedView } from '../../../../src/session/saving/view';
import waters from '../../../../src/session/waters/plug';
import { savedWorldViewOf, viewOfSavedWorld } from '../../../../src/ui/saving/view';
import { readEye } from '../../../../src/session/flight/eye';
import { madeFromSave } from '../../../../src/ui/universe/list';
import { HOME } from '../../../../src/universe/address/home';
import { keyOf } from '../../../../src/universe/catalogue/index';
import { commonIn } from '../../../../src/universe/common';
import { inventory } from '../../../../src/universe/elements';
import { BORN } from '../../../../src/universe/systems/stars/remnant';
import { flightFrames } from '../../../../src/universe/time/scene-frames';
import { recording } from '../../engine/render/gpu/recording';
import { valueOf } from '../../names/value';

const catalogueStar: StarAt = {
  seed: 101,
  at: [0.5, -0.25, 0.01],
  light: 1.2,
  age: 4.6,
  metals: -0.1,
  crowd: 3,
  dead: BORN[42]!,
  in: [2, 1, 2, 3, 4],
};

const handmadeStar: StarAt = {
  seed: 202,
  at: [-0.4, 0.3, 0.02],
  light: 0.9,
  age: 5.1,
  metals: 0.1,
};

describe('saves omit regenerable data and default values', () => {
  it('omits StarAt fields beside star.in in JSON, packed saves and snapshots while keeping non-catalogue StarAt', async () => {
    const store = new UniverseChanges({ seed: 42 });
    store.set({ galaxy: HOME, star: catalogueStar, body: 'A1' }, 'name', 'Compact World');
    store.set({ galaxy: HOME, star: handmadeStar, body: 'A1' }, 'name', 'Custom World');
    store.setGroundTile(makeGroundTile(
      { galaxy: HOME, star: catalogueStar, body: 'A1', ground: { face: 0, level: 1, i: 0, j: 0 } },
      [{ x: 2, y: 3, deltaM: 2.5 }],
      8,
    ));

    const save = buildSave({ changes: store, moment: 100n });
    const raw = JSON.parse(saveToJson(save)) as {
      changes: Array<{ address: { star?: Record<string, unknown> }; value?: unknown }>;
      tiles: Array<{ address: { star: Record<string, unknown> } }>;
    };
    const catChange = raw.changes.find(c => c.value === 'Compact World')!;
    const handChange = raw.changes.find(c => c.value === 'Custom World')!;
    expect(catChange.address.star).toEqual({ in: [2, 1, 2, 3, 4] });
    expect(raw.tiles[0]!.address.star).toEqual({ in: [2, 1, 2, 3, 4] });
    expect(handChange.address.star).toMatchObject({ seed: 202, at: [-0.4, 0.3, 0.02], age: 5.1, metals: 0.1 });

    const packed = packSave(save);
    const unpacked = unpackSave(packed)!;
    expect(unpacked.changes.find(c => c.value === 'Compact World')!.address.star).toEqual({ in: [2, 1, 2, 3, 4] });
    expect(unpacked.tiles[0]!.address.star).toEqual({ in: [2, 1, 2, 3, 4] });
    expect(unpacked.changes.find(c => c.value === 'Custom World')!.address.star).toMatchObject({ seed: 202 });

    const opened = openSave(packed)!;
    expect(opened.changes.systemEdits(HOME, catalogueStar)).toEqual({ 'A1.name': 'Compact World' });
    expect(opened.changes.systemEdits(HOME, handmadeStar)).toEqual({ 'A1.name': 'Custom World' });
    expect(opened.changes.groundTile(HOME, catalogueStar, 'A1', 0, 1, 0, 0)).toBeDefined();

    const snapRaw = writeSnapshot(store.snapshot()) as { items: Array<{ address: { star?: Record<string, unknown> } }> };
    const snapCatStars = snapRaw.items.map(i => i.address.star).filter(s => s && 'in' in s);
    expect(snapCatStars.length).toBeGreaterThan(0);
    for (const s of snapCatStars) expect(s).toEqual({ in: [2, 1, 2, 3, 4] });
    expect(readSnapshot(snapRaw)).toBeDefined();

    expect(namedPlacesOf(opened.changes).find(p => p.name === 'Compact World')?.where.star).toEqual({ in: [2, 1, 2, 3, 4] });
    opened.changes.set({ galaxy: HOME, star: { in: [2, 1, 2, 3, 4] }, body: 'A' }, 'name', 'Compact Sun');
    const sky = {
      hosts: () => succeeded({ count: 1, slot: new Uint32Array([0]), lattice: new Int32Array(HOME.cell) }),
      around: () => ({ count: 0, gpu: new ArrayBuffer(0), offset: new Float32Array(0), address: new Int32Array(0) }),
      recordNow: () => failed({ kind: 'catalogue', message: 'unused' }),
    } as never;
    const finder = new Finder(sky, 42, undefined, undefined, opened.changes);
    finder.move({ galaxy: HOME, at: [0, 0, 0], unitPc: 1000, stars: [catalogueStar] });
    const found: unknown[] = [];
    for await (const hit of finder.ask('Compact Sun')) found.push(hit);
    expect(found).toContainEqual(expect.objectContaining({ name: 'Compact Sun' }));
  });

  it('writes SavedSystem only once in a SaveView without regenerable elements or duplicate sight, and restores it cleanly', () => {
    const canvas = recording<HTMLCanvasElement>({ addEventListener() {}, removeEventListener() {} });
    const session = new BareSession(canvas, { seed: 42, at: keyOf(HOME) }, () => {}, {
      store: null, tab: null, unixMs: () => 0, nowMs: () => 0,
    });
    session.orbitIn({ params: PRESETS.spiral, frame: { ...flightFrames(1).scene, id: keyOf(HOME) } }, false);
    Object.assign(session.camera, defaultCamera(1280, 720));
    session.kept = new BareChanges(session, 42);
    const savedSystem = {
      seed: 101, mass: 1, age: 4.6, metals: 0, light: 1.2, at: [0.5, -0.25, 0.01] as [number, number, number],
      star: true, in: [2, 1, 2, 3, 4] as const,
      elements: inventory(e => e === 'H' ? 0.71 : e === 'He' ? 0.27 : e === 'Fe' ? 0.02 : 0),
    };
    session.travel = {
      target: 'A1',
      stars: { focus: { design: undefined }, saved: savedSystem, refresh() {} },
      place: () => ({ at: [1e9, 2e9, 3e9], rows: [1, 0, 0, 0, 1, 0, 0, 0, 1] }),
    } as never;
    expect(session.kept.setSight({ mode: 'light-running' }).ok).toBe(true);

    const view = savedView(session)!;
    expect(view.system).toBeDefined();
    expect(typeof view.system === 'object' && 'elements' in view.system).toBe(false);
    const parsedState = JSON.parse(view.state!) as { star?: { system?: unknown; body?: string }; sight?: unknown };
    expect(parsedState.star?.body).toBe('A1');
    expect(parsedState.star?.system).toBeUndefined();
    expect(parsedState.sight).toBeUndefined();

    const restoredEye = eyeIn(view);
    expect(restoredEye.star?.system).toEqual(view.system);
    expect(restoredEye.star?.body).toBe('A1');
    const worldView = savedWorldViewOf({ format: 1, seed: 42, moment: 0n, view, changes: [], tiles: [] })!;
    expect(readEye(new URLSearchParams(worldView.hash).get('eye'))?.star?.system).toEqual(view.system);

    const fromLast = viewOfSavedWorld({
      hash: new URLSearchParams({
        at: keyOf(HOME),
        time: '50',
        eye: JSON.stringify({
          camera: { mode: 'orbit', fovYDeg: 40 },
          star: { system: savedSystem, body: 'A1', at: [1e9, 2e9, 3e9], rows: [1, 0, 0, 0, 1, 0, 0, 0, 1] },
        }),
      }).toString(),
      moment: '50',
      name: keyOf(HOME),
      when: 1,
    });
    expect(fromLast.view?.system).toBeDefined();
    expect(typeof fromLast.view?.system === 'object' && 'elements' in fromLast.view.system).toBe(false);
    expect(JSON.parse(fromLast.view!.state!).star?.system).toBeUndefined();
  });

  it('does not repeat seed, start, how or save id inside Made.last while still opening the same universe and view', () => {
    const how = commonIn({ planets: 1.5 });
    const canvas = recording<HTMLCanvasElement>({ addEventListener() {}, removeEventListener() {} });
    const session = new BareSession(canvas, { seed: 42, at: keyOf(HOME), start: 'barred', how }, () => {}, {
      store: null, tab: null, unixMs: () => 0, nowMs: () => 0,
    });
    session.orbitIn({ params: PRESETS.spiral, frame: { ...flightFrames(1).scene, id: keyOf(HOME) } }, false);
    Object.assign(session.camera, { ...defaultCamera(1280, 720), azDeg: 33 });
    session.clock.now = 777n;

    const kept = new Map<string, string>();
    const store = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); } };
    const world = new BareWorld(session, new URLSearchParams('seed=42&start=barred&how=planets=1.5'), store, () => {});
    const made = valueOf(world.shelf.add({ name: 'Compact', seed: 42, start: 'barred', planets: 1.5 }));
    world.entered = made.id;
    expect(world.keep().ok).toBe(true);

    const savedMade = world.shelf.of(made.id)!;
    const lastParams = new URLSearchParams(savedMade.last!.hash);
    expect(savedMade.last!.universe).toBeUndefined();
    expect(lastParams.has('seed')).toBe(false);
    expect(lastParams.has('start')).toBe(false);
    expect(lastParams.has('how')).toBe(false);
    expect(lastParams.has('save')).toBe(false);
    expect(lastParams.get('at')).toBe(keyOf(HOME));
    expect(lastParams.get('time')).toBe('777');

    const q = worldQuery(`?save=${made.id}`, world.shelf);
    expect(q.get('at')).toBe(keyOf(HOME));
    expect(q.get('time')).toBe('777');
    expect(valueOf(worldDestination(q, world.shelf))).toMatchObject({ seed: 42, start: 'barred', how });

    const fromSave = madeFromSave({
      format: 1,
      seed: 42,
      start: 'barred',
      planets: 1.5,
      name: 'Compact',
      moment: 777n,
      view: { scene: { galaxy: HOME }, camera: { offset: [1, 2, 3], turn: [0, 0, 0, 1], fov: 40, mode: 'fly' } },
      changes: [],
      tiles: [],
    });
    const fromSaveParams = new URLSearchParams(fromSave.last!.hash);
    expect(fromSave.last!.universe).toBeUndefined();
    expect(fromSaveParams.has('seed')).toBe(false);
    expect(fromSaveParams.has('start')).toBe(false);
    expect(fromSaveParams.has('how')).toBe(false);
  });

  it('unsets registered changes instead of saving default values', async () => {
    const store = new UniverseChanges({ seed: 42 });
    const { change } = savingFor(store, [saving, waters]);
    const groundAddr = { galaxy: HOME, star: catalogueStar, body: 'A1', ground: { face: 0, level: 1, i: 0, j: 0 } };

    expect((await change({ galaxy: HOME }, '@saving.sight', 'light-running')).ok).toBe(true);
    expect(store.size).toBe(1);
    expect((await change({ galaxy: HOME }, '@saving.sight', 'everywhere')).ok).toBe(true);
    expect(store.size).toBe(0);

    expect((await change(groundAddr, '@waters.withdrawalM3Yr', 500)).ok).toBe(true);
    expect(store.size).toBe(1);
    expect((await change(groundAddr, '@waters.withdrawalM3Yr', 0)).ok).toBe(true);
    expect(store.size).toBe(0);
  });
});
