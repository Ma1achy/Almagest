import { expect, it } from 'vitest';
import { keepChanges } from '../../../../src/app/storage/changes';
import type { ChangeDb, Kept } from '../../../../src/names/change/keeper';
import { ChangeShelf } from '../../../../src/names/change/shelf';
import { addressKey, galaxyAddrKey } from '../../../../src/names/change/address';
import { applySystem } from '../../../../src/names/change/system';
import { UniverseChanges } from '../../../../src/names/change/updates';
import { buildSave, readSaveHash, saveHash, saveToJson } from '../../../../src/names/saving/write';
import { designs } from '../../../../src/makers/shared/records/design/designs';
import { read as readRecipe } from '../../../../src/makers/shared/records/design/recipe';
import { vary } from '../../../../src/makers/shared/records/design/vary';
import { blend } from '../../../../src/makers/shared/records/design/blend';
import { lend } from '../../../../src/makers/shared/records/design/lend';
import { EARTH } from '../../../../src/makers/land/terrain/history/world';
import type { Crust } from '../../../../src/makers/land/planet-sites/living/gives';
import type { Minerals } from '../../../../src/makers/land/minerals/gives';
import planet from '../../../../src/kinds/land/planet/plug';
import substances from '../../../../src/session/substances/plug';
import saving from '../../../../src/session/saving/plug';
import { savingFor } from '../../../../src/session/saving/registry';
import { applyGroundEdit, groundEditAtDirection, groundHeightAt, groundSampleDirection } from '../../../../src/session/saving/ground-edit';
import { saveSight, sightInFace, sightInStore } from '../../../../src/session/saving/sight';
import { journeyOrderOf, routesInFace, routesInStore, saveRoute, tripOrderOf } from '../../../../src/session/saving/routes';
import { designsInFace, designsInStore, saveDesign } from '../../../../src/session/saving/designs';
import { groupedChangeEntries, openSavedChanges } from '../../../../src/session/saving/history';
import { facesFor } from '../../../../src/session/plug/faces';
import type { Plug } from '../../../../src/session/plug/contract';
import { fileOfSave, newSave, takeSave, type SaveDoors } from '../../../../src/ui/saving/saves';
import { readFile, Universes } from '../../../../src/ui/universe/list';
import { succeeded } from '../../../../src/core/result';
import { HOME } from '../../../../src/universe/address/home';
import { NONE } from '../../../../src/universe/common';
import { makeSystem } from '../../../../src/universe/systems/make';
import { bodyOf, SUN_KG } from '../../../../src/universe/systems/record';
import { USUAL_SIGHT, type Sight } from '../../../../src/universe/time/sight';
import type { GalaxyAt } from '../../../../src/universe/address/index';
import type { StarAt } from '../../../../src/names/place/where';

const SEED = 29;
const MOMENT = 1_000n;
const galaxyA: GalaxyAt = HOME;
const galaxyB: GalaxyAt = { level: 9, cell: [1, -2, 3], path: [0] };
const starA: StarAt = { seed: 101, at: [0.25, -0.15, 0.01], light: 1.0, age: 4.6, metals: 0, in: [2, 1, 2, 0, 4] };
const starB: StarAt = { seed: 202, at: [-0.3, 0.22, -0.02], light: 0.9, age: 5.1, metals: -0.1, in: [2, 2, 2, 0, 9] };

function value<T>(result: { ok: true; value: T } | { ok: false; error: unknown }): T {
  if (!result.ok) throw new Error(JSON.stringify(result.error));
  return result.value;
}

function memoryDb(): ChangeDb {
  const forms = new Map<string, unknown>(), log = new Map<string, unknown[]>();
  let lanes = 0;
  const kept = (u: string): Kept => structuredClone({ snapshot: forms.get(u), entries: log.get(u) ?? [] });
  return {
    lane: async () => ++lanes,
    read: async u => kept(u),
    append: async (u, e) => { log.set(u, [...log.get(u) ?? [], structuredClone(e)]); },
    compact: async (u, fold) => { const f = fold(kept(u)); if (f === undefined) return; forms.set(u, structuredClone(f)); log.delete(u); },
    remove: async u => { forms.delete(u); log.delete(u); },
  };
}

function memoryStorage() {
  const map = new Map<string, string>();
  return { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => { map.set(k, v); } };
}

function faceReader(store: UniverseChanges) {
  const radiusM = 1737e3;
  const land = { seed: 543, gravity: 1.6, oldestGyr: 3.5 };
  const crustPlug: Plug = {
    id: 'proof-crust', name: 'Proof crust', ticket: 'test',
    gives: { crust: { open: async () => ({ of: async () => succeeded({
      at: () => succeeded({ heatWm2: 0.02, plateAgeGyr: 3.5, plateKind: 'craton', crustThicknessKm: 30 }),
      surface: { land, radiusM, weathering: EARTH },
    } as unknown as Crust) }) } },
  };
  const mineralsPlug: Plug = {
    id: 'proof-minerals', name: 'Proof minerals', ticket: 'test',
    gives: { minerals: { open: async () => ({ of: async () => succeeded({
      at: () => succeeded({ rockId: 'basalt', minerals: { augite: 1 }, formation: { crustAgeGyr: 2 }, matter: { coatShare: 0.1 } }),
    } as unknown as Minerals) }) } },
  };
  const watersDecl: Plug = {
    id: 'waters', name: 'Waters', ticket: 'waters',
    changes: { withdrawalM3Yr: { of: 'ground', name: 'Annual freshwater use', unit: 'm³/year', range: [0, Number.MAX_VALUE] } },
  };
  const reader: Plug = { id: 'proof-reader', name: 'Proof reader', ticket: 'test', reads: ['changes', 'ground', 'substances'] };
  const { plug, change } = savingFor(store, [saving, planet, substances, watersDecl, crustPlug, mineralsPlug, reader]);
  const take = facesFor([plug, planet, substances, watersDecl, crustPlug, mineralsPlug, reader], { seed: SEED, how: NONE })(reader);
  return { take, change };
}

it('proof: twenty changes of ten kinds made, saved by link and file, opened elsewhere, undone one by one leaves the universe as before', async () => {
  const baseSysA = makeSystem({ seed: starA.seed, mass: 1, age: starA.age, metals: starA.metals, stars: 1 });
  const baseSysB = makeSystem({ seed: starB.seed, mass: 1, age: starB.age, metals: starB.metals, stars: 1 });
  const planetsA = baseSysA.bodies.filter(b => b.kind === 'planet');
  const planetsB = baseSysB.bodies.filter(b => b.kind === 'planet');
  const planetA1 = planetsA[0]!.id, planetA2 = planetsA[1]!.id;
  const planetB1 = planetsB[0]!.id, planetB2 = planetsB[1]!.id;

  const addrA1 = { galaxy: galaxyA, star: starA, body: planetA1 };
  const addrB1 = { galaxy: galaxyB, star: starB, body: planetB1 };
  const tileA = { ...addrA1, ground: { face: 0, level: 1, i: 0, j: 0 } };
  const tileB = { ...addrA1, ground: { face: 1, level: 1, i: 1, j: 0 } };
  const dirTileA = groundSampleDirection(tileA.ground, 10, 10);

  const originStore = new UniverseChanges({ seed: SEED });
  originStore.clock = () => MOMENT;
  const originFaces = faceReader(originStore);

  const beforeHeightA = value(await groundHeightAt(originFaces.take, addressKey(addrA1), MOMENT, dirTileA, 500));
  const beforeShingle = value(value(await value(await originFaces.take('substances')).of({ address: addressKey(addrA1), moment: MOMENT })).material('shingle'));
  const beforeSysA = applySystem(originStore, galaxyA, starA, baseSysA).system;
  const beforeSysB = applySystem(originStore, galaxyB, starB, baseSysB).system;

  const bases = designs();
  const loftOriginal = value(bases.original('building:alpine-loft'));
  const otherBuilding = bases.ofKind('building').find(record => record.id !== loftOriginal.id)!;
  const variedDesign = value(vary(loftOriginal, 31, 0.45, bases));
  const blendedDesign = value(lend(value(blend(loftOriginal.id, otherBuilding.id, 0.4, 41, bases)), Object.keys(loftOriginal.parts)[0]!, otherBuilding.id, Object.keys(loftOriginal.parts)[0]!, bases));

  const sightA: Sight = { mode: 'light-running' };
  const sightB: Sight = { mode: 'light-stopped', stoppedAt: { moment: 555_555n, place: { cell: [4, -3, 2], offset: [25.5, -12.25, 0.75] } } };

  const addedPlanetId = originStore.allocateBodyId('A', 'planet');
  const addedMoonId = originStore.allocateBodyId(planetA1, 'moon');

  originStore.set({ galaxy: galaxyA }, 'dust', 1.45);
  originStore.set({ galaxy: galaxyB }, 'bar', 0.62);

  originStore.set({ galaxy: galaxyA, star: starA, body: 'A' }, 'mass', 1.35 * SUN_KG);
  originStore.set(addrB1, 'name', 'Kept Harbour');

  originStore.add({ galaxy: galaxyA, star: starA, body: addedPlanetId }, 'planet');
  originStore.add({ galaxy: galaxyA, star: starA, body: addedMoonId }, 'moon');

  originStore.takeAway({ galaxy: galaxyA, star: starA, body: planetA2 });
  originStore.takeAway({ galaxy: galaxyB, star: starB, body: planetB2 });

  value(applyGroundEdit(originStore, tileA, [{ x: 10, y: 10, deltaM: 14.5 }]));
  const groundEditB = value(groundEditAtDirection(originStore, addrA1, [-1, 0.2, 0.1], -6.25, 1));
  const beforeHeightB = value(await groundHeightAt(originFaces.take, addressKey(addrA1), MOMENT - 1n, groundEditB.direction, 500));

  const placedThing = originStore.add({ ...tileB }, 'cairn');
  originStore.set(placedThing, 'heightM', 4.5);

  value(await originFaces.change(tileA, '@waters.withdrawalM3Yr', 4200));
  value(await originFaces.change(addrA1, '@stuffs.shingle.pieces.spacingM', 0.125));

  value(saveSight(originStore, galaxyA, sightA));
  value(saveSight(originStore, galaxyB, sightB));

  const route1 = value(saveRoute(originStore, {
    id: 'burn-hop', name: 'Fast Hop', from: addrA1, to: addressKey(addrB1),
    mode: 'burn', departMoment: MOMENT, pushMps2: 9.81,
    fromSpot: { latRad: 0.2, lonRad: -0.3 }, toSpot: { latRad: -0.15, lonRad: 0.5 },
  }));
  const route2 = value(saveRoute(originStore, {
    id: 'coast-run', name: 'Quiet Drift', from: addrB1, to: addressKey(addrA1),
    mode: 'coast', departMoment: MOMENT + 200n, land: true, eyeHeightM: 2.0,
    pad: { latRad: 0.1, lonRad: 0.2 },
  }));

  const design1 = value(saveDesign(originStore, { id: 'loft-1', name: 'Highland Loft', address: addrA1, recipe: variedDesign.recipe }));
  const design2 = value(saveDesign(originStore, { id: 'loft-2', name: 'Archway Loft', address: { galaxy: galaxyB }, recipe: blendedDesign.recipe }));

  expect(groupedChangeEntries(originStore)).toHaveLength(20);
  expect(groundEditB.tile).toBeDefined();

  expect(value(await groundHeightAt(originFaces.take, addressKey(addrA1), MOMENT, dirTileA, 500)) - beforeHeightA).toBeCloseTo(14.5, 3);
  expect(value(value(await value(await originFaces.take('substances')).of({ address: addressKey(addrA1), moment: MOMENT })).material('shingle')).layers!.pieces.spacingM).toBe(0.125);

  const built = buildSave({ changes: originStore, moment: MOMENT, name: 'Proof Save' });
  const link = saveHash(built);
  const json = saveToJson(built);

  const diskA = memoryStorage(), dbA = memoryDb(), shelfA = new ChangeShelf(), universesA = new Universes(diskA);
  keepChanges(shelfA, () => {}, () => {}, dbA);
  const doorsA: SaveDoors = { shelf: universesA, changeShelf: async () => shelfA };
  const saveRecord = value(newSave(doorsA, { name: 'Proof File', seed: SEED, start: 'spiral' }));
  const saveStore = shelfA.of(saveRecord.seed, undefined, saveRecord.id);
  await shelfA.read(saveStore);
  saveStore.hydrate(originStore.snapshot(), []);
  value(await shelfA.plant(saveStore, async () => succeeded(originStore.snapshot())));
  const exportedFile = value(await fileOfSave(doorsA, saveRecord));

  const fromLink = value(openSavedChanges(readSaveHash(link)!));
  const fromJson = value(openSavedChanges(json));
  const diskB = memoryStorage(), dbB = memoryDb(), shelfB = new ChangeShelf(), universesB = new Universes(diskB);
  keepChanges(shelfB, () => {}, () => {}, dbB);
  const doorsB: SaveDoors = { shelf: universesB, changeShelf: async () => shelfB };
  const imported = value(await takeSave(doorsB, value(readFile(exportedFile))));
  const fromFileStore = shelfB.of(imported.seed, undefined, imported.id);
  await shelfB.read(fromFileStore);

  for (const elsewhere of [fromLink.changes, fromJson.changes, fromFileStore]) {
    expect(groupedChangeEntries(elsewhere)).toHaveLength(20);
    expect(elsewhere.galaxyEdits(galaxyA)).toEqual({ dust: 1.45 });
    expect(elsewhere.galaxyEdits(galaxyB)).toEqual({ bar: 0.62 });

    const sysA = applySystem(elsewhere, galaxyA, starA, baseSysA).system;
    const sysB = applySystem(elsewhere, galaxyB, starB, baseSysB).system;
    expect(bodyOf(sysA, 'A')!.mass).toBe(1.35 * SUN_KG);
    expect(bodyOf(sysA, addedPlanetId)).toBeDefined();
    expect(bodyOf(sysA, addedMoonId)).toBeDefined();
    expect(bodyOf(sysA, planetA2)).toBeUndefined();
    expect(bodyOf(sysB, planetB1)!.name).toBe('Kept Harbour');
    expect(bodyOf(sysB, planetB2)).toBeUndefined();

    const elsewhereFaces = faceReader(elsewhere);
    expect(value(await groundHeightAt(elsewhereFaces.take, addressKey(addrA1), MOMENT, dirTileA, 500)) - beforeHeightA).toBeCloseTo(14.5, 3);
    expect(value(await groundHeightAt(elsewhereFaces.take, addressKey(addrA1), MOMENT, groundEditB.direction, 500)) - beforeHeightB).toBeCloseTo(-6.25, 3);
    expect(elsewhere.thingsOf(galaxyA, starA)).toHaveLength(2);
    expect(value(await value(await elsewhereFaces.take('changes')).of({ address: addressKey(tileA), moment: MOMENT })).value('@waters.withdrawalM3Yr')).toBe(4200);
    expect(value(value(await value(await elsewhereFaces.take('substances')).of({ address: addressKey(addrA1), moment: MOMENT })).material('shingle')).layers!.pieces.spacingM).toBe(0.125);
    expect(value(await sightInFace(elsewhereFaces.take, galaxyAddrKey(galaxyA), MOMENT))).toEqual(sightA);
    expect(value(await sightInFace(elsewhereFaces.take, galaxyAddrKey(galaxyB), MOMENT))).toEqual(sightB);

    const reversedFaces = faceReader(elsewhere);
    expect(value(await designsInFace(reversedFaces.take, galaxyAddrKey(galaxyB), MOMENT))).toEqual([design2]);
    expect(value(await sightInFace(reversedFaces.take, galaxyAddrKey(galaxyB), MOMENT))).toEqual(sightB);
    expect(value(await groundHeightAt(reversedFaces.take, addressKey(addrA1), MOMENT, dirTileA, 500)) - beforeHeightA).toBeCloseTo(14.5, 3);

    const backRoutesA = value(await routesInFace(elsewhereFaces.take, addressKey(addrA1), MOMENT));
    const backRoutesB = value(await routesInFace(elsewhereFaces.take, addressKey(addrB1), MOMENT));
    expect(backRoutesA).toEqual([route1]);
    expect(backRoutesB).toEqual([route2]);
    expect(journeyOrderOf(backRoutesA[0]!)).toEqual({ to: addressKey(addrB1), mode: 'burn', accelerationMps2: 9.81 });
    expect(tripOrderOf(backRoutesB[0]!)).toMatchObject({ from: { address: addressKey(addrB1) }, to: { address: addressKey(addrA1) } });

    const backDesign1 = value(await designsInFace(elsewhereFaces.take, addressKey(addrA1), MOMENT))[0]!;
    const backDesign2 = value(await designsInFace(elsewhereFaces.take, galaxyAddrKey(galaxyB), MOMENT))[0]!;
    expect(backDesign1).toEqual(design1);
    expect(backDesign2).toEqual(design2);
    expect(value(readRecipe(JSON.stringify(backDesign1.recipe), bases)).body).toEqual(variedDesign.body);
    expect(value(readRecipe(JSON.stringify(backDesign2.recipe), bases)).body).toEqual(blendedDesign.body);

    for (let remaining = 20; remaining > 0; remaining--) {
      expect(groupedChangeEntries(elsewhere)).toHaveLength(remaining);
      expect(elsewhere.undo()).toBe(true);
    }
    expect(elsewhere.undo()).toBe(false);
    expect(elsewhere.folded()).toEqual({ changes: [], tiles: [] });
    expect(groupedChangeEntries(elsewhere)).toEqual([]);

    expect(elsewhere.galaxyEdits(galaxyA)).toBeUndefined();
    expect(elsewhere.galaxyEdits(galaxyB)).toBeUndefined();
    expect(applySystem(elsewhere, galaxyA, starA, baseSysA).system).toEqual(beforeSysA);
    expect(applySystem(elsewhere, galaxyB, starB, baseSysB).system).toEqual(beforeSysB);
    expect(value(await groundHeightAt(elsewhereFaces.take, addressKey(addrA1), MOMENT, dirTileA, 500))).toBeCloseTo(beforeHeightA, 6);
    expect(value(await groundHeightAt(elsewhereFaces.take, addressKey(addrA1), MOMENT, groundEditB.direction, 500))).toBeCloseTo(beforeHeightB, 6);
    expect(elsewhere.thingsOf(galaxyA, starA)).toEqual([]);
    expect(value(await value(await elsewhereFaces.take('changes')).of({ address: addressKey(tileA), moment: MOMENT })).value('@waters.withdrawalM3Yr')).toBeUndefined();
    expect(value(value(await value(await elsewhereFaces.take('substances')).of({ address: addressKey(addrA1), moment: MOMENT })).material('shingle'))).toEqual(beforeShingle);
    expect(value(sightInStore(elsewhere, galaxyA))).toEqual(USUAL_SIGHT);
    expect(value(sightInStore(elsewhere, galaxyB))).toEqual(USUAL_SIGHT);
    expect(value(routesInStore(elsewhere))).toEqual([]);
    expect(value(designsInStore(elsewhere))).toEqual([]);

    for (let step = 1; step <= 20; step++) {
      expect(elsewhere.redo()).toBe(true);
      expect(groupedChangeEntries(elsewhere)).toHaveLength(step);
    }
    expect(elsewhere.redo()).toBe(false);
    expect(value(sightInStore(elsewhere, galaxyB))).toEqual(sightB);
    expect(value(routesInStore(elsewhere))).toHaveLength(2);
    expect(value(designsInStore(elsewhere))).toHaveLength(2);
    expect(elsewhere.thingsOf(galaxyA, starA)).toHaveLength(2);
    expect(value(await groundHeightAt(elsewhereFaces.take, addressKey(addrA1), MOMENT, dirTileA, 500)) - beforeHeightA).toBeCloseTo(14.5, 3);
  }
});
