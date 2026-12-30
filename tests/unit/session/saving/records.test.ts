import { expect, it } from 'vitest';
import { addressKey, galaxyAddrKey } from '../../../../src/names/change/address';
import { UniverseChanges } from '../../../../src/names/change/updates';
import { buildSave, packSave, readSaveHash, saveHash, saveToJson } from '../../../../src/names/saving/write';
import { designs } from '../../../../src/makers/shared/records/design/designs';
import { read as readRecipe } from '../../../../src/makers/shared/records/design/recipe';
import { vary } from '../../../../src/makers/shared/records/design/vary';
import { blend } from '../../../../src/makers/shared/records/design/blend';
import { lend } from '../../../../src/makers/shared/records/design/lend';
import { applyGroundEdit, groundEditAtDirection, groundHeightAt, groundTileStats } from '../../../../src/session/saving/ground-edit';
import { describeSight, saveSight, sightInFace, sightInStore } from '../../../../src/session/saving/sight';
import { journeyOrderOf, planSavedRoute, removeRoute, routesInFace, routesInStore, saveRoute, tripOrderOf } from '../../../../src/session/saving/routes';
import { designsInFace, designsInStore, removeDesign, saveDesign } from '../../../../src/session/saving/designs';
import { groupedChangeEntries, openSavedChanges, revertSavingKey, stepsFromItems } from '../../../../src/session/saving/history';
import { savingFor } from '../../../../src/session/saving/registry';
import saving from '../../../../src/session/saving/plug';
import { facesFor } from '../../../../src/session/plug/faces';
import planet from '../../../../src/kinds/land/planet/plug';
import { EARTH } from '../../../../src/makers/land/terrain/history/world';
import type { Crust } from '../../../../src/makers/land/planet-sites/living/gives';
import type { Minerals } from '../../../../src/makers/land/minerals/gives';
import type { Plug } from '../../../../src/session/plug/contract';
import { succeeded } from '../../../../src/core/result';
import { HOME } from '../../../../src/universe/address/home';
import { NONE } from '../../../../src/universe/common';
import { USUAL_SIGHT, type Sight } from '../../../../src/universe/time/sight';
import type { StarAt } from '../../../../src/names/place/where';

const star: StarAt = { seed: 101, at: [0.25, -0.15, 0.01], light: 1, age: 4.6, metals: 0, in: [2, 1, 2, 0, 4] };
const body = { galaxy: HOME, star, body: 'A1' };
const bodyKey = addressKey(body);
const galaxyKey = galaxyAddrKey(HOME);

function value<T>(result: { ok: true; value: T } | { ok: false; error: unknown }): T {
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.value;
}

it('applies ground height edits through the real ground face, merges and cancels deltas, and undoes cleanly', async () => {
  const store = new UniverseChanges({ seed: 7 });
  store.clock = () => 50n;
  const radiusM = 1737e3;
  const land = { seed: 543, gravity: 1.6, oldestGyr: 3.5 };
  const crustPlug: Plug = {
    id: 'test-crust', name: 'Test crust', ticket: 'test',
    gives: { crust: { open: async () => ({ of: async () => succeeded({
      at: () => succeeded({ heatWm2: 0.02, plateAgeGyr: 3.5, plateKind: 'craton', crustThicknessKm: 30 }),
      surface: { land, radiusM, weathering: EARTH },
    } as unknown as Crust) }) } },
  };
  const mineralsPlug: Plug = {
    id: 'test-minerals', name: 'Test minerals', ticket: 'test',
    gives: { minerals: { open: async () => ({ of: async () => succeeded({
      at: () => succeeded({ rockId: 'basalt', minerals: { augite: 1 }, formation: { crustAgeGyr: 2 }, matter: { coatShare: 0.1 } }),
    } as unknown as Minerals) }) } },
  };
  const reader: Plug = { id: 'test-reader', name: 'Reader', ticket: 'test', reads: ['ground', 'changes'] };
  const { plug } = savingFor(store, [saving, planet, crustPlug, mineralsPlug, reader]);
  const take = facesFor([plug, planet, crustPlug, mineralsPlug, reader], { seed: 7, how: NONE })(reader);

  const edit1 = value(groundEditAtDirection(store, body, [1, 0, 0], 12.5, 1));
  expect(edit1.tile).toBeDefined();
  expect(groundTileStats(edit1.tile!)).toEqual({ editedPoints: 1, minDeltaM: 12.5, maxDeltaM: 12.5, scaleM: 0.001 });

  const before = value(await groundHeightAt(take, bodyKey, 40n, edit1.direction, 500));
  const after1 = value(await groundHeightAt(take, bodyKey, 50n, edit1.direction, 500));
  expect(after1 - before).toBeCloseTo(12.5, 3);

  const edit2 = value(applyGroundEdit(store, edit1.tile!.address, [{ x: edit1.x, y: edit1.y, deltaM: -4.25 }]));
  expect(groundTileStats(edit2!)).toMatchObject({ editedPoints: 1, minDeltaM: 8.25, maxDeltaM: 8.25 });
  const after2 = value(await groundHeightAt(take, bodyKey, 50n, edit1.direction, 500));
  expect(after2 - before).toBeCloseTo(8.25, 3);

  expect(store.undo()).toBe(true);
  expect(value(await groundHeightAt(take, bodyKey, 50n, edit1.direction, 500)) - before).toBeCloseTo(12.5, 3);
  expect(store.undo()).toBe(true);
  expect(value(await groundHeightAt(take, bodyKey, 50n, edit1.direction, 500))).toBeCloseTo(before, 6);

  value(applyGroundEdit(store, edit1.tile!.address, [{ x: edit1.x, y: edit1.y, deltaM: 3 }]));
  expect(value(applyGroundEdit(store, edit1.tile!.address, [{ x: edit1.x, y: edit1.y, deltaM: -3 }]))).toBeUndefined();
  expect(store.folded().tiles).toEqual([]);

  const summed = value(applyGroundEdit(store, edit1.tile!.address, [{ x: 2, y: 2, deltaM: 1.5 }, { x: 2, y: 2, deltaM: 2.25 }]));
  expect(groundTileStats(summed!)).toMatchObject({ editedPoints: 1, minDeltaM: 3.75, maxDeltaM: 3.75 });
  const overflow = applyGroundEdit(store, edit1.tile!.address, [{ x: 2, y: 2, deltaM: 3e6 }], { scaleM: 0.001 });
  expect(overflow).toMatchObject({ ok: false, error: { kind: 'outside-law', law: 'ground.tile' } });
});

it('keeps way of seeing time and stopped eye across link and file, with step-by-step undo and redo', async () => {
  const store = new UniverseChanges({ seed: 11 });
  store.clock = () => 100n;
  expect(value(sightInStore(store, HOME))).toEqual(USUAL_SIGHT);

  value(saveSight(store, HOME, { mode: 'light-running' }));
  expect(value(sightInStore(store, HOME))).toEqual({ mode: 'light-running' });

  const stopped: Sight = { mode: 'light-stopped', stoppedAt: { moment: 987654321n, place: { cell: [12, -4, 7], offset: [125.5, -42.25, 0.5] } } };
  value(saveSight(store, HOME, stopped));
  expect(value(sightInStore(store, HOME))).toEqual(stopped);
  expect(describeSight(stopped)).toContain('987654321');
  expect(groupedChangeEntries(store)).toHaveLength(1);

  const link = saveHash(buildSave({ changes: store, moment: 100n }));
  const openedLink = value(openSavedChanges(readSaveHash(link)!));
  expect(value(sightInStore(openedLink.changes, HOME))).toEqual(stopped);

  const { plug } = savingFor(openedLink.changes, [saving]);
  const reader: Plug = { id: 'reader', name: 'Reader', ticket: 'test', reads: ['changes'] };
  const take = facesFor([plug, reader], { seed: 11, how: NONE })(reader);
  expect(value(await sightInFace(take, galaxyKey, 100n))).toEqual(stopped);
  expect(value(await sightInFace(take, galaxyKey, 99n))).toEqual(USUAL_SIGHT);

  expect(openedLink.changes.undo()).toBe(true);
  expect(value(sightInStore(openedLink.changes, HOME))).toEqual(USUAL_SIGHT);
  expect(openedLink.changes.redo()).toBe(true);
  expect(value(sightInStore(openedLink.changes, HOME))).toEqual(stopped);

  expect(store.undo()).toBe(true);
  expect(value(sightInStore(store, HOME))).toEqual({ mode: 'light-running' });
  expect(store.undo()).toBe(true);
  expect(value(sightInStore(store, HOME))).toEqual(USUAL_SIGHT);
  expect(store.folded().changes).toEqual([]);
});

it('keeps routes of one\'s own across link and file, updates cleanly, and undoes atomically', async () => {
  const store = new UniverseChanges({ seed: 19 });
  const destination = addressKey({ galaxy: HOME, star, body: 'A2' });
  const burn = value(saveRoute(store, {
    id: 'home-run',
    name: 'Home run',
    from: body,
    fromSpot: { latRad: 0.25, lonRad: -0.5 },
    to: destination,
    toSpot: { latRad: -0.1, lonRad: 1.0 },
    pad: { latRad: 0.2, lonRad: -0.45 },
    mode: 'burn',
    departMoment: 500n,
    pushMps2: 9.81,
  }));
  expect(journeyOrderOf(burn)).toEqual({ to: destination, mode: 'burn', accelerationMps2: 9.81 });
  expect(tripOrderOf(burn)).toMatchObject({ from: { address: bodyKey }, to: { address: destination }, pushMps2: 9.81, departMoment: 500n });
  expect(groupedChangeEntries(store)).toHaveLength(1);

  const json = saveToJson(buildSave({ changes: store, moment: 500n }));
  const openedJson = value(openSavedChanges(json));
  expect(value(routesInStore(openedJson.changes))).toEqual([burn]);

  const { plug } = savingFor(openedJson.changes, [saving]);
  const reader: Plug = { id: 'reader', name: 'Reader', ticket: 'test', reads: ['changes'] };
  const take = facesFor([plug, reader], { seed: 19, how: NONE })(reader);
  expect(value(await routesInFace(take, bodyKey, 500n))).toEqual([burn]);

  const warped = value(saveRoute(store, { id: 'home-run', from: body, to: destination, mode: 'warp', departMoment: 600n, durationS: 120 }));
  expect(value(routesInStore(store, bodyKey))).toEqual([warped]);
  expect(store.undo()).toBe(true);
  expect(value(routesInStore(store, bodyKey))).toEqual([burn]);
  expect(removeRoute(store, body, 'home-run')).toBe(true);
  expect(value(routesInStore(store, bodyKey))).toEqual([]);
  expect(store.undo()).toBe(true);
  expect(value(routesInStore(store, bodyKey))).toEqual([burn]);
  expect(revertSavingKey(store, groupedChangeEntries(store)[0]!.key)).toBe(true);
  expect(value(routesInStore(store, bodyKey))).toEqual([]);
});

it('keeps designs of one\'s own with numbers, tints, choices, loans and blends, leaving originals unchanged', async () => {
  const bases = designs();
  const original = value(bases.original('building:alpine-loft'));
  const second = bases.ofKind('building').find(record => record.id !== original.id)!;
  const varied = value(vary(original, 17, 0.5, bases));
  const blended = value(blend(original.id, second.id, 0.35, 29, bases));
  const slot = Object.keys(original.parts)[0]!;
  const lent = value(lend(blended, slot, second.id, slot, bases));

  const store = new UniverseChanges({ seed: 23 });
  const savedVaried = value(saveDesign(store, { id: 'loft-var', name: 'Timber Loft', address: body, recipe: varied.recipe }));
  const savedBlended = value(saveDesign(store, { id: 'loft-mix', name: 'Stone Loft', address: { galaxy: HOME }, recipe: lent.recipe }));
  expect(groupedChangeEntries(store)).toHaveLength(2);

  const packed = packSave(buildSave({ changes: store, moment: 0n }));
  const opened = value(openSavedChanges(packed));
  const readBack = value(designsInStore(opened.changes));
  expect(readBack).toHaveLength(2);

  const backVaried = readBack.find(design => design.id === 'loft-var')!;
  const backBlended = readBack.find(design => design.id === 'loft-mix')!;
  expect(backVaried.name).toBe('Timber Loft');
  expect(backVaried.recipe).toEqual(savedVaried.recipe);
  expect(backBlended.recipe).toEqual(savedBlended.recipe);

  const rebuiltVaried = value(readRecipe(JSON.stringify(backVaried.recipe), bases));
  const rebuiltBlended = value(readRecipe(JSON.stringify(backBlended.recipe), bases));
  expect(rebuiltVaried.body).toEqual(varied.body);
  expect(rebuiltBlended.body).toEqual(lent.body);
  expect(value(bases.original('building:alpine-loft')).name).toBe(original.name);

  const { plug } = savingFor(opened.changes, [saving]);
  const reader: Plug = { id: 'reader', name: 'Reader', ticket: 'test', reads: ['changes'] };
  const take = facesFor([plug, reader], { seed: 23, how: NONE })(reader);
  expect(value(await designsInFace(take, bodyKey, 0n))).toEqual([backVaried]);

  expect(opened.changes.undo()).toBe(true);
  expect(value(designsInStore(opened.changes))).toHaveLength(1);
  expect(opened.changes.undo()).toBe(true);
  expect(value(designsInStore(opened.changes))).toEqual([]);
  expect(opened.changes.folded().changes).toEqual([]);

  expect(removeDesign(store, body, 'loft-var')).toBe(true);
  expect(value(designsInStore(store, bodyKey))).toEqual([]);
});

it('handles split-timestamp updates on routes and designs, orders steps by latest edit, and plans saved routes via journeys face', async () => {
  const store = new UniverseChanges({ seed: 31 });
  const destination = addressKey({ galaxy: HOME, star, body: 'A2' });
  store.clock = () => 10n;
  value(saveRoute(store, { id: 'r1', from: body, to: destination, mode: 'coast', departMoment: 10n }));
  store.set({ galaxy: HOME }, 'dust', 1.4);
  store.clock = () => 20n;
  const updated = value(saveRoute(store, { id: 'r1', from: body, to: destination, mode: 'burn', departMoment: 10n, pushMps2: 9.81 }));

  expect(value(routesInStore(store, bodyKey, 15n))).toEqual([]);
  expect(value(routesInStore(store, bodyKey, 20n))).toEqual([updated]);

  const steps = stepsFromItems(store.folded().changes);
  expect(steps).toHaveLength(2);
  expect(steps[1]!.ops.every(op => op.key.includes('@saving.route.r1.'))).toBe(true);

  const missingTake = facesFor([saving], { seed: 31, how: NONE })(saving);
  expect(await planSavedRoute(missingTake, updated)).toMatchObject({ ok: false, error: { kind: 'not-in-yet', face: 'journeys' } });

  const plannedJourney = { from: { address: bodyKey }, to: { address: destination }, reference: bodyKey, pieces: [] };
  const journeysPlug: Plug = {
    id: 'test-journeys', name: 'Test journeys', ticket: 'test',
    gives: { journeys: { open: async () => ({ of: async () => succeeded({
      now: [],
      plan: async order => {
        expect(order).toEqual({ to: destination, mode: 'burn', accelerationMps2: 9.81 });
        return succeeded(plannedJourney as never);
      },
      at: () => succeeded({} as never),
      arc: () => succeeded([]),
      arcM: () => [],
      transfer: async () => succeeded({} as never),
    }) }) } },
  };
  const readyTake = facesFor([saving, journeysPlug], { seed: 31, how: NONE })(saving);
  expect(value(await planSavedRoute(readyTake, updated))).toBe(plannedJourney);
});
