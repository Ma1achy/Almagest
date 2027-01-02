import { expect, it, vi } from 'vitest';
import { BareChanges } from '../../../../src/session/saving/kept-changes';
import { failed, succeeded } from '../../../../src/core/result';
import { cameraPlace, defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import { childFrame, universeFrame } from '../../../../src/core/physics/frames/coordinates';
import { mat3ToQuat } from '../../../../src/core/physics/frames/rotation';
import { PRESETS } from '../../../../src/makers/cosmos/galaxy/presets/galaxies';
import { FlatScene } from '../../../../src/engine/render/debug-picture/scene';
import { changeLevel } from '../../../../src/session/saving/change-level';
import type { ProceduralGalaxyParams } from '../../../../src/makers/cosmos/galaxy/types';
import { UniverseChanges } from '../../../../src/names/change/updates';
import { makeGroundTile } from '../../../../src/names/place/ground-tile';
import { buildSave, openSave, packSave, saveToJson } from '../../../../src/names/saving/write';
import type { StarAt } from '../../../../src/names/place/where';
import { bareChangeList, ChangeMarks } from '../../../../src/session/saving/changes';
import type { BareSession } from '../../../../src/session/index';
import { BareTravel } from '../../../../src/session/flight/travel';
import { ensureParamDefaults, makeDefaultObs } from '../../../../src/engine/render/camera/defaults';
import { GalaxyChanges } from '../../../../src/session/galaxy/changes';
import { galaxyOf } from '../../../../src/session/galaxy/address';
import { HOME, Universe, type Host } from '../../../../src/session/universe';
import { galaxySeed } from '../../../../src/universe/address/index';
import { placeKey } from '../../../../src/universe/address/place-key';
import { stateAt } from '../../../../src/universe/ages/face';
import { keyOf } from '../../../../src/universe/catalogue/index';
import { UniverseClock } from '../../../../src/universe/time/clock';
import { flightFrames } from '../../../../src/universe/time/scene-frames';
import { bodyOf } from '../../../../src/universe/systems/record';
import { fake, KEPT } from '../../universe/fake';

function makeBareHost() {
  const camera = defaultCamera(320, 240);
  const starA: StarAt = {
    seed: 101, at: [0.25, -0.15, 0.01], light: 1.0, age: 4.6, metals: 0,
    in: [2, 1, 2, 0, 4],
  };
  const starB: StarAt = {
    seed: 202, at: [0.3, -0.18, 0.01], light: 0.8, age: 5.2, metals: -0.1,
    in: [2, 2, 2, 0, 9],
  };
  Object.assign(camera, { mode: 'fly', flyQuat: [0, 0, 0, 1], flyPos: [starA.at[0], starA.at[1], starA.at[2] + 1] });
  const changes = new UniverseChanges({ seed: 1 });
  const address = keyOf(HOME);
  const frames = flightFrames(1);
  const scene = childFrame(universeFrame(), { id: address, kind: 'galaxy', unitPc: frames.scene.unitPc });
  const session = {
    camera, clock: new UniverseClock(), params: PRESETS.spiral, address,
    changes, flightFrames: () => ({ ...frames, scene, known: [scene] }), gpu: { bodies: null },
    flat: { heldStars: () => [] }, anticipate() {}, expect() {}, markDirty: vi.fn(), notice: vi.fn(),
  };
  const travel = new BareTravel(session as unknown as BareSession, 1);
  const starsByAddress = new Map([starA, starB].map(star => [placeKey({ galaxy: session.address, star: star.in }), star]));
  vi.spyOn(travel, 'readDate').mockImplementation(async ({ address, moment }) => {
    const star = starsByAddress.get(address);
    if (!star) return failed({ kind: 'nothing-there', address, what: 'star system' });
    const found = stateAt({ spec: { seed: star.seed, mass: 1, age: star.age, metals: star.metals } }, moment);
    if (!found.ok || !found.value.system) return failed({ kind: 'nothing-there', address, what: 'star system' });
    const { system, phase, stage, born } = found.value;
    return succeeded({ ...system, phase, stage, born });
  });
  vi.spyOn(travel, 'readMagnetism').mockImplementation(async ({ address }) => failed({ kind: 'nothing-there', address, what: 'magnetism' }));
  return { session, travel, galaxy: HOME, starA, starB, changes };
}

it('audit row 1: change star A, open star B, open star A -> exact same edited record', async () => {
  const { travel, starA, starB } = makeBareHost();
  travel.stars.open({ ...starA, mass: 1, star: true });
  await travel.stars.ready;
  const planet = travel.stars.system!.bodies.find(b => b.kind === 'planet')!;
  const newRadius = planet.radius * 1.4;
  travel.stars.edit({ [`${planet.id}.radius`]: newRadius, [`${planet.id}.name`]: 'Kept World' });
  expect(bodyOf(travel.stars.system!, planet.id)!.name).toBe('Kept World');

  travel.leave();
  expect(travel.stars.system).toBeNull();
  travel.stars.open({ ...starB, mass: 1, star: true });
  await travel.stars.ready;
  const planetB = travel.stars.system!.bodies.find(b => b.kind === 'planet')!;
  travel.stars.edit({ [`${planetB.id}.name`]: 'Second Star World' });
  travel.leave();

  travel.stars.open({ ...starA, mass: 1, star: true });
  await travel.stars.ready;
  const restored = bodyOf(travel.stars.system!, planet.id)!;
  expect(restored.name).toBe('Kept World');
  expect(restored.radius).toBeCloseTo(newRadius, 4);
  travel.leave();
});

it('audit row 15: multi-place edits and journal undo do not clobber edits in another system', async () => {
  const { travel, starA, starB, changes } = makeBareHost();
  travel.stars.open({ ...starA, mass: 1, star: true });
  await travel.stars.ready;
  const pA = travel.stars.system!.bodies.find(b => b.kind === 'planet')!;
  travel.stars.edit({ [`${pA.id}.radius`]: pA.radius * 1.5 });
  travel.stars.edit({ [`${pA.id}.name`]: 'World A' });

  travel.stars.open({ ...starB, mass: 1, star: true });
  await travel.stars.ready;
  const pB = travel.stars.system!.bodies.find(b => b.kind === 'planet')!;
  travel.stars.edit({ [`${pB.id}.name`]: 'World B' });
  expect(bodyOf(travel.stars.system!, pB.id)!.name).toBe('World B');

  expect(changes.undo()).toBe(true);
  travel.stars.refresh();
  expect(bodyOf(travel.stars.system!, pB.id)!.name).not.toBe('World B');

  travel.stars.open({ ...starA, mass: 1, star: true });
  await travel.stars.ready;
  expect(bodyOf(travel.stars.system!, pA.id)!.name).toBe('World A');
  travel.leave();
});

it('audit row 16: editing a catalogue galaxy keeps its address, record, and star seeds', async () => {
  const changes = new UniverseChanges({ seed: 1 });
  const params = ensureParamDefaults(structuredClone(PRESETS.spiral) as ProceduralGalaxyParams);
  const camera = { ...defaultCamera(640, 400), mode: 'fly' as const, flyPos: [0, -12, 5] as [number, number, number], flyQuat: mat3ToQuat([-1, 0, 0, 0, -5 / 13, -12 / 13, 0, -12 / 13, 5 / 13]), fovYDeg: 50 };
  const galaxy: GalaxyChanges = new GalaxyChanges({ params, changes, galaxyAt: () => galaxyOf(host) });
  const host: Host & { activeScenario: { id: string } } = {
    params, camera, obs: { ...makeDefaultObs(), redshiftZ: 0 }, qualityTier: 'desktop_96k',
    galaxy, activeScenario: { id: 'spiral' },
    markDirty() {}, markModelDirty() {}, setCameraMode() {},
    renderer: { universe: null, canPrepare: false, sceneState: () => 'shown' },
  };
  const u = new Universe(host, () => fake(), 1);
  await u.open(keyOf(HOME));
  const seedBefore = galaxySeed(1, galaxyOf(host));
  expect(host.obs.universeAt).toBe(keyOf(HOME));

  galaxy.change(() => { host.params.dust = 1.75; });
  u.edited();
  expect(host.obs.universeAt).toBe(keyOf(HOME));
  expect(u.stage.record).toBeDefined();
  expect(u.elsewhere()).toBe(false);
  expect(galaxySeed(1, galaxyOf(host))).toBe(seedBefore);
  expect(changes.galaxyEdits(HOME)?.dust).toBe(1.75);

  await u.flyTo({ galaxy: KEPT[1]!.at }, 1);
  for (let i = 0; i < 400 && u.stage.key !== keyOf(KEPT[1]!.at); i++) {
    u.tick(0.05);
    await new Promise(r => setTimeout(r, 2));
  }
  expect(u.stage.key).toBe(keyOf(KEPT[1]!.at));
  await u.flyTo({ galaxy: HOME }, 1);
  for (let i = 0; i < 400 && u.stage.key !== keyOf(HOME); i++) {
    u.tick(0.05);
    await new Promise(r => setTimeout(r, 2));
  }
  expect(host.obs.universeAt).toBe(keyOf(HOME));
  expect(host.params.dust).toBe(1.75);
  expect(galaxySeed(1, galaxyOf(host))).toBe(seedBefore);
  u.close();
});

it('marks every change of what is in view, lists them with fly-there and undo, and keeps a ground tile', async () => {
  const { session, travel, galaxy, starA, changes } = makeBareHost();
  travel.stars.open({ ...starA, mass: 1, star: true });
  await travel.stars.ready;
  const bodyId = travel.stars.system!.bodies.find(b => b.kind === 'planet' && b.make === 'rock')?.id ?? travel.stars.system!.bodies.find(b => b.kind === 'planet')!.id;
  changes.set({ galaxy }, 'dust', 1.2);
  travel.stars.edit({ [`${bodyId}.name`]: 'Marked World' });
  changes.setGroundTile(makeGroundTile({ galaxy, star: travel.stars.address!.star, body: bodyId, ground: { face: 0, level: 0, i: 0, j: 0 } }, [{ x: 33, y: 33, deltaM: 250 }]));

  const context = () => ({ star: travel.stars.address!.star, frameId: travel.stars.frame!.id, balls: () => travel.stars.balls(), scene: travel.stars.scene, knownFrameIds: travel.flightFrames().known.map(f => f.id) });
  const marks = new ChangeMarks(), first = marks.update(changes, session.address, travel.flightFrames().scene.id, () => galaxy, context());
  expect(first.map(m => m.scope).sort()).toEqual(['body', 'galaxy', 'ground', 'star']);
  const walked = vi.spyOn(changes, 'changedBodies');
  expect(marks.update(changes, session.address, travel.flightFrames().scene.id, () => galaxy, context())).toBe(first);
  expect(walked).not.toHaveBeenCalled();

  const drawn = new FlatScene(), level = changeLevel(first), eye = { frames: travel.flightFrames() };
  (level.flat as (cell: unknown, eye: unknown, out: FlatScene) => void)({ address: 'changes' }, eye, drawn);
  expect(drawn.marks.count).toBe(first.length);
  const moved = marks.update(changes, session.address, 'other-frame', () => galaxy, context());
  expect(moved.filter(m => m.scope === 'galaxy' || m.scope === 'star').map(m => m.frame)).toEqual(['other-frame', 'other-frame']);
  expect(first[0]!.frame).toBe(travel.flightFrames().scene.id);

  const list = bareChangeList({
    changes,
    flyToChange: key => { const x = changes.entries().find(e => e.key === key)!, at = x.tile ? x.tile.address : x.record!.address; if (at.ground && at.body) travel.go(at.body); else if (at.body) travel.go(at.body); return true; },
    undoChange: key => { const done = changes.revert(key); if (done) travel.stars.refresh(); return done; },
  });
  expect(list).toHaveLength(3);
  expect(list.find(e => e.op === 'tile')!.fly()).toBe(true);
  expect(travel.target).toBe(bodyId);
  expect(list.find(e => e.field === 'name')!.undo()).toBe(true);
  expect(bodyOf(travel.stars.system!, bodyId)!.name).not.toBe('Marked World');
  expect(openSave(packSave(buildSave({ changes, moment: session.clock.now })))!.changes.entries()).toHaveLength(2);
  travel.leave();
});

it('uses a custom universe recipe for the change slot and for exported JSON', async () => {
  const session = {
    address: '', obs: { imagined: .4 }, clock: new UniverseClock(), saveOf: () => 0,
    changesMoved() {},
  } as unknown as BareSession;
  const changed = new BareChanges(session, 42);
  const recipe = { imagined: .4 };
  const changes = new UniverseChanges({ seed: 42, recipe });
  const saved = saveToJson(buildSave({ changes, moment: 0n }));
  expect(changed.store.key).toBe(changes.key);
  expect(changed.store.key).not.toBe('42');
  expect(changed.save().imagined).toBe(.4);
  expect(await changed.open(saved)).toMatchObject({ ok: true, value: { save: { imagined: .4 } } });
});

it('restores an orbit from exported JSON', async () => {
  const { session } = makeBareHost();
  const changed = new BareChanges(Object.assign(session, { obs: {}, saveOf: () => 0, changesMoved() {} }) as unknown as BareSession, 1);
  Object.assign(session.camera, { mode: 'orbit', azDeg: 29, inclDeg: 30, orbitDistance: 17, panGal: [1, 2, 3] });
  const saved = saveToJson(changed.save());
  Object.assign(session.camera, { mode: 'fly', azDeg: 12, orbitDistance: 42, panGal: [0, 0, 0] });
  await changed.open(saved);
  expect(session.camera).toMatchObject({ mode: 'orbit', azDeg: 29, inclDeg: 30, orbitDistance: 17, panGal: [1, 2, 3] });
});

it('opens a changed star in a second galaxy through the session before targeting its body', async () => {
  const { starA, galaxy } = makeBareHost(), other = KEPT[1]!.at;
  let loaded = false;
  const stars = { open: vi.fn(() => { stars.ready = Promise.resolve().then(() => { loaded = true; return succeeded(undefined); }); }), ready: undefined as Promise<unknown> | undefined };
  const go = vi.fn(() => loaded);
  const visit = vi.fn(async () => ({ stars, go }));
  const openAddress = vi.fn(async (_at: string) => succeeded(undefined));
  const session = { address: keyOf(galaxy), obs: {}, clock: new UniverseClock(), saveOf: () => 0, visit, openAddress };
  const changed = new BareChanges(session as unknown as BareSession, 1);
  changed.store.set({ galaxy: other, star: starA, body: 'A1' }, 'name', 'Second galaxy');
  expect(await changed.flyTo(changed.store.entries()[0]!.key)).toBe(true);
  expect(openAddress).toHaveBeenCalledWith(keyOf(other));
  expect(visit).toHaveBeenCalledTimes(1);
  expect(openAddress.mock.invocationCallOrder[0]).toBeLessThan(visit.mock.invocationCallOrder[0]!);
  expect(go).toHaveBeenCalledWith('A1');
});

it('keeps fractional ground-frame offsets in an exported view', async () => {
  const { session, travel, starA } = makeBareHost();
  const host = Object.assign(session, {
    obs: {}, saveOf: () => 0, travel, visit: async () => travel, changesMoved() {},
  }) as unknown as BareSession;
  travel.stars.open({ ...starA, mass: 1, star: true });
  await travel.stars.ready;
  const planet = travel.targets.find(body => !!travel.ground(body.id))!;
  expect(travel.go(planet.id)).toBe(true);
  const frame = travel.ground(planet.id)!;
  const offset: [number, number, number] = [12.0000001, 38.0000002, 74.0000003], cell: [number, number, number] = [0, 0, 0];
  session.camera.place = { at: { frame, offset, cell }, flyPos: [...session.camera.flyPos!] };
  const changed = new BareChanges(host, 1), saved = changed.save();
  expect(saved.view?.camera).toMatchObject({ frame: frame.id, offset, cell });
  session.camera.place = undefined;
  expect((await changed.open(saveToJson(saved))).ok).toBe(true);
  expect(cameraPlace(session.camera, travel.flightFrames())).toMatchObject({ frame: { id: frame.id }, offset, cell });
  expect(travel.target).toBe(planet.id);
});

it('assigns a distinct unsaved slot to a zero-valued law', () => {
  const session = { obs: { planets: 0 }, clock: new UniverseClock(), saveOf: () => 0 } as unknown as BareSession;
  const changed = new BareChanges(session, 42);
  expect(changed.store.key).not.toBe('42');
  expect(changed.save().planets).toBe(0);
});
