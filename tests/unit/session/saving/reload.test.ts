import { describe, expect, it } from 'vitest';
import { pictureDestination } from '../../../../src/app/picture/door';
import { BareSteer } from '../../../../src/app/flight/steer';
import { BareWorld } from '../../../../src/app/world';
import { succeeded } from '../../../../src/core/result';
import { defaultCamera, type CameraState } from '../../../../src/engine/render/camera/flight/state';
import { PRESETS } from '../../../../src/makers/cosmos/galaxy/presets/galaxies';
import { cameraToPlace, placeFromSave, placeToCamera, saveFromPlace } from '../../../../src/names/picture/doors/save-place';
import { fromLayers, layersOf, placeHash, readHash, WORLD, type PlaceRecord } from '../../../../src/names/place';
import { openSave } from '../../../../src/names/saving/write';
import { holdEye, readEye } from '../../../../src/session/flight/eye';
import { BareSession } from '../../../../src/session/index';
import type { Visit } from '../../../../src/session/plug/contract';
import { BareChanges } from '../../../../src/session/saving/kept-changes';
import { applyDoorSave, savedWorldViewFromDoor } from '../../../../src/ui/picture/door-drop';
import { HOME } from '../../../../src/universe/address/home';
import { keyOf } from '../../../../src/universe/catalogue/index';
import { commonIn } from '../../../../src/universe/common';
import { flightFrames } from '../../../../src/universe/time/scene-frames';
import type { Sight } from '../../../../src/universe/time/sight';
import { recording } from '../../engine/render/gpu/recording';
import { valueOf } from '../../names/value';

function makeSession(destination: ConstructorParameters<typeof BareSession>[1]) {
  const canvas = recording<HTMLCanvasElement>({ addEventListener() {}, removeEventListener() {} });
  const session = new BareSession(canvas, destination, () => {}, {
    store: null, tab: null, unixMs: () => 0, nowMs: () => 0,
  });
  session.orbitIn({ params: PRESETS.spiral, frame: { ...flightFrames(1).scene, id: keyOf(HOME) } }, false);
  Object.assign(session.camera, defaultCamera(1280, 720));
  session.kept = new BareChanges(session, destination.seed);
  return session;
}

describe('reload preserves walking stance, pace, sight, instrument and systems', () => {
  it('saves and reloads in a fresh session with the same walking, about, pace, sight, instrument and systems', async () => {
    const how = commonIn({ planets: 1.5, systems: { 'cosmos.hubbleOver100': 0.74, 'towns.rarity': 0.5 } });
    const stopped: Sight = {
      mode: 'light-stopped',
      stoppedAt: { moment: 987654n, place: { cell: [3, -2, 1], offset: [12.5, -4.25, 0.75] } },
    };

    const sessionA = makeSession({ seed: 42, at: keyOf(HOME), how });
    const steerA = new BareSteer(sessionA);
    steerA.walking = true;
    steerA.about = 'A1';
    steerA.pace.setShare(0.6);
    const savedWalkMs = steerA.pace.walkingMs!;
    expect(savedWalkMs).toBeGreaterThan(0.2);
    sessionA.camera.mode = 'fly';
    sessionA.camera.instrument = 'portra400';
    expect(sessionA.kept!.setSight(stopped).ok).toBe(true);

    const savedJson = sessionA.kept!.shareJson();
    const opened = openSave(savedJson)!;
    expect(opened).not.toBeNull();

    const dest = pictureDestination(opened.save);
    expect(dest.how?.systems).toEqual({ 'cosmos.hubbleOver100': 0.74, 'towns.rarity': 0.5 });
    expect(dest.mode).toBe('light-stopped');
    expect(dest.stoppedAt).toEqual(stopped.stoppedAt);

    const sessionB = makeSession(dest);
    expect((await sessionB.kept!.open(savedJson)).ok).toBe(true);
    const steerB = new BareSteer(sessionB);

    expect(steerB.walking).toBe(true);
    expect(steerB.about).toBe('A1');
    expect(steerB.pace.walkingMs).toBeCloseTo(savedWalkMs, 6);
    expect(sessionB.camera.instrument).toBe('portra400');
    expect(sessionB.sight).toEqual(stopped);
    expect(commonIn(sessionB.obs).systems).toEqual({ 'cosmos.hubbleOver100': 0.74, 'towns.rarity': 0.5 });

    const sessionD = makeSession({ seed: 42, at: keyOf(HOME), how });
    expect(sessionD.sight).toEqual({ mode: 'everywhere' });
    expect((await sessionD.kept!.open(savedJson)).ok).toBe(true);
    expect(sessionD.sight).toEqual(stopped);

    const sessionE = makeSession(dest);
    sessionE.kept = undefined;
    await sessionE.keeping();
    expect(sessionE.sight).toEqual(stopped);

    const otherGalaxy = { level: 9, cell: [1, -2, 3] as [number, number, number], path: [0] };
    const canvasF = recording<HTMLCanvasElement>({ addEventListener() {}, removeEventListener() {} });
    const sessionF = new BareSession(canvasF, { seed: 42, at: keyOf(otherGalaxy), how }, () => {}, {
      store: null, tab: null, unixMs: () => 0, nowMs: () => 0,
    });
    sessionF.kept = new BareChanges(sessionF, 42);
    expect(sessionF.kept.setSight({ mode: 'light-running' }, otherGalaxy).ok).toBe(true);
    sessionF.orbitIn({ params: PRESETS.spiral, frame: { ...flightFrames(1).scene, id: keyOf(otherGalaxy) } }, false);
    expect(sessionF.sight).toEqual({ mode: 'light-running' });

    const keptStore = new Map<string, string>();
    const storage = { getItem: (k: string) => keptStore.get(k) ?? null, setItem: (k: string, v: string) => { keptStore.set(k, v); } };
    steerA.walking = false;
    steerA.about = 'A2';
    const worldA = new BareWorld(sessionA, new URLSearchParams('seed=42'), storage, () => {});
    expect(worldA.keep().ok).toBe(true);
    const leftHash = worldA.shelf.left!.view.hash;
    const sessionC = makeSession({ seed: 42, at: keyOf(HOME), how });
    const eyeC = readEye(new URLSearchParams(leftHash).get('eye'));
    expect(eyeC).toBeDefined();
    holdEye(sessionC, eyeC!);
    const steerC = new BareSteer(sessionC);
    expect(steerC.walking).toBe(false);
    expect(steerC.about).toBe('A2');
    expect(steerC.pace.walkingMs).toBeCloseTo(savedWalkMs, 6);
    expect(sessionC.camera.instrument).toBe('portra400');
  });

  it('preserves instrument, walking, about, walkMs and how.systems through picture doors, #at= links and picture layers', async () => {
    const how = commonIn({ planets: 1.5, systems: { 'cosmos.hubbleOver100': 0.74, 'cosmos.matterShare': 0.25, 'towns.rarity': 0.5 } });
    const cam: CameraState = {
      ...defaultCamera(1280, 720),
      mode: 'fly',
      flyPos: [1, 2, 3],
      flyQuat: [0, 0, 0, 1],
      fovYDeg: 38,
      instrument: 'cinestill800t',
    };
    const placeCamera = { ...cameraToPlace(cam, 'A1'), walking: true, walkMs: 4.5 };
    expect(placeCamera.instrument).toBe('cinestill800t');

    const record: PlaceRecord = {
      world: WORLD,
      universe: 42,
      ...how,
      scene: { galaxy: HOME },
      moment: 12345n,
      camera: placeCamera,
    };

    const layers = valueOf(layersOf(record));
    const fromHidden = fromLayers(layers)!;
    expect(fromHidden.missing).toEqual([]);
    expect(commonIn(fromHidden.record).systems).toEqual(how.systems);
    expect(fromHidden.record.camera).toMatchObject({ walking: true, about: 'A1', walkMs: 4.5, instrument: 'cinestill800t' });

    const hash = valueOf(placeHash(record, 'whole'));
    const fromAt = readHash(hash)!;
    expect(fromAt.missing).toEqual([]);
    expect(commonIn(fromAt.record).systems).toEqual(how.systems);
    expect(fromAt.record.camera).toMatchObject({ walking: true, about: 'A1', walkMs: 4.5, instrument: 'cinestill800t' });

    const saveFromAt = saveFromPlace(fromAt.record);
    const roundTrippedRecord = placeFromSave(saveFromAt)!;
    expect(commonIn(roundTrippedRecord).systems).toEqual(how.systems);
    expect(roundTrippedRecord.camera.instrument).toBe('cinestill800t');

    const restoredCam = placeToCamera(saveFromAt.view!.camera, 1280, 720);
    expect(restoredCam.instrument).toBe('cinestill800t');

    const worldView = savedWorldViewFromDoor(saveFromAt, 1280, 720, 1000);
    const eye = readEye(new URLSearchParams(worldView.hash).get('eye'));
    expect(eye?.camera.instrument).toBe('cinestill800t');
    expect(eye?.walking).toBe(true);
    expect(eye?.about).toBe('A1');
    expect(eye?.walkMs).toBe(4.5);

    let appliedCam = defaultCamera(1280, 720);
    const visit: Visit = {
      camera: () => appliedCam,
      look: next => { appliedCam = next; },
      setMoment: () => {},
      go: async () => succeeded(undefined),
      change: async () => succeeded(undefined),
    };
    expect((await applyDoorSave(saveFromAt, visit)).ok).toBe(true);
    expect(appliedCam.instrument).toBe('cinestill800t');
  });
});
