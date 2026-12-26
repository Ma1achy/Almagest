import { expect, it } from 'vitest';
import { migrateCameraV1, restoreCamera } from '../../../src/engine/camera/camera-state';
import { cameraFields } from '../../../src/engine/export';
import { fromSaved, placeHash, readHash } from '../../../src/names/place';
import { readLink } from '../../../src/ui/history';
import { readMade } from '../../../src/ui/universes';
import { rig } from './rig';

it('keeps one independent, finite target in each saved and restored camera', () => {
  const { camera, params, obs } = rig().session;
  expect(cameraFields.filter(key => key === 'aim')).toHaveLength(1);
  camera.aim = [1, 2, 3];
  const saved = migrateCameraV1(camera, params, obs);
  camera.aim[0] = 4;
  expect(saved.navigation.aim).toEqual([1, 2, 3]);
  const back = restoreCamera(saved);
  saved.navigation.aim![1] = Infinity;
  expect(back.aim).toEqual([1, 2, 3]);
  expect(restoreCamera(saved).aim).toBeUndefined();
  camera.aim[1] = NaN;
  expect(migrateCameraV1(camera, params, obs).navigation.aim).toBeUndefined();
});

it('refuses malformed link data before touching the map, the clock or undo', () => {
  const { engine, history, session, run } = rig();
  const saved = engine.saved(), scene = saved.hash.split('&at=')[0];
  engine.setMoment(17n);
  engine.openMap();
  run(1);
  const before = structuredClone(session.camera), count = history.steps;
  for (const moment of [null, 0, 'soon', String(1n << 95n)]) {
    const last = { ...saved, moment } as typeof saved;
    expect(engine.restore(last)).toBe(false);
    expect(readMade({ name: 'Home', seed: 1, last })!.last).toBeUndefined();
    expect(fromSaved(last, session.activeScenario.id)).toBeNull();
  }
  for (const extra of [[], null, 1, { moment: 0 }, { moment: String(1n << 95n) }]) {
    const hash = scene + '&at=' + btoa(JSON.stringify(extra));
    expect(history.open(hash)).toBe(false);
    expect(engine.restore({ ...saved, hash })).toBe(false);
    expect(session.camera).toEqual(before);
    expect(session.clock.now).toBe(17n);
    expect(history.steps).toBe(count);
  }
});

it('uses scene coordinates when a compact layer has no room for a universe cell', () => {
  const { session, engine } = rig();
  engine.setMode('fly');
  session.camera.flyPos = [1024, -2048, 4096];
  const saved = engine.saved();
  expect(saved.place!.cell!.some(Boolean)).toBe(true);
  const record = fromSaved(saved, session.activeScenario.id)!;
  const compact = readHash(placeHash(record, 'core'))!.record.camera;
  expect(compact.frame).toBeUndefined();
  expect(compact.offset).toEqual(session.camera.flyPos);
  expect(engine.fromPlace(readHash(placeHash(record))!.record).place).toEqual(saved.place);
});

it('uses the local frame of a whole link through restore, undo and redo outside a system', () => {
  const { session, engine } = rig();
  engine.setMode('fly');
  engine.setMoment(-(1n << 95n));
  const frame = session.flightFrames().scene.parent!;
  session.camera.place = {
    at: { frame, cell: [7, -11, 42], offset: [1e-15, -0.5, 0.125] },
    flyPos: [...session.camera.flyPos!],
  };
  const saved = engine.saved();
  const link = placeHash(fromSaved(saved, session.activeScenario.id)!);
  const other = rig();
  other.engine.loadScene('two-suns');
  const orbit = other.engine.about;
  const back = other.engine.fromPlace(readHash(link)!.record);
  expect(back.place).toEqual(saved.place);
  expect(other.engine.restore(back)).toBe(true);
  expect(other.engine.extra().place).toEqual(saved.place);
  expect(other.history.undo()).toBe(true);
  expect(other.engine.about).toEqual(orbit);
  expect(other.history.redo()).toBe(true);
  expect(other.engine.extra().place).toEqual(saved.place);
  expect(other.session.clock.now).toBe(session.clock.now);
});

it('only resumes walking at a restored position and never orbits while walking', () => {
  const { engine } = rig();
  engine.loadScene('two-suns');
  const saved = engine.saved();
  expect(saved.about).toBeTruthy();
  expect(engine.restore({ ...saved, walking: true, place: undefined })).toBe(true);
  expect(engine.walking).toBe(false);
  expect(engine.restore({ ...saved, walking: true, place: { ...saved.place!, cell: [0, 1, 0] } })).toBe(true);
  expect(engine.walking).toBe(false);
  expect(engine.restore({ ...saved, walking: true })).toBe(true);
  expect(engine.walking).toBe(true);
  expect(engine.about).toBeNull();
});

it('reads a system link from before cells and string orbit targets', () => {
  const { engine, history } = rig();
  engine.loadScene('two-suns');
  const { hash, moment, system, place, about } = engine.saved();
  const legacy = { moment, system, place: { frame: place!.frame, offset: place!.offset }, about: { id: about } };
  engine.loadScene('spiral');
  expect(history.open(hash.split('&at=')[0] + '&at=' + btoa(JSON.stringify(legacy)))).toBe(true);
  expect(engine.about?.id).toBe(about);
  expect(engine.extra().place).toEqual(place);
});

it('undo and redo follow the settings of the visited copy without putting its shelf number in the link', () => {
  const { engine, history, session } = rig();
  const seed = 42;
  const original = engine.shelf.add({ name: 'A', seed, start: 'spiral', imagined: .3 });
  const copy = engine.shelf.add({ name: 'B', seed, start: 'spiral', imagined: .8 });
  session.obs.universeSeed = seed;
  engine.entered = original.id;
  engine.setCommon({ imagined: .3 });
  engine.setMoment(137n);
  history.edit(() => {
    engine.entered = copy.id;
    engine.setCommon({ imagined: .8 });
    engine.setMoment(-233n);
  });
  original.imagined = .5;
  expect(history.undo()).toBe(true);
  expect(engine.madeHere()).toBe(original);
  expect(engine.common.imagined).toBe(.5);
  expect(session.clock.now).toBe(137n);
  copy.imagined = .6;
  expect(history.redo()).toBe(true);
  expect(engine.madeHere()).toBe(copy);
  expect(engine.common.imagined).toBe(.6);
  expect(session.clock.now).toBe(-233n);
  const link = history.hash();
  expect(readLink(link)?.extra).toEqual(engine.extra());
  const other = rig();
  expect(other.history.open(link)).toBe(true);
  expect(other.engine.common).toEqual(engine.common);
  expect(other.session.clock.now).toBe(session.clock.now);
});
