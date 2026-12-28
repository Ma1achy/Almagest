import { expect, it, vi } from 'vitest';
import { defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import { mat3ToQuat } from '../../../../src/core/physics/frames/rotation';
import { PRESETS } from '../../../../src/makers/cosmos/galaxy/presets/galaxies';
import { FlatScene } from '../../../../src/engine/render/debug-picture/scene';
import { changeLevel } from '../../../../src/session/saving/change-level';
import type { ProceduralGalaxyParams } from '../../../../src/makers/cosmos/galaxy/types';
import { UniverseChanges } from '../../../../src/names/change/updates';
import { makeGroundTile } from '../../../../src/names/place/ground-tile';
import { buildSave, openSave, packSave } from '../../../../src/names/saving/write';
import type { StarAt } from '../../../../src/names/place/where';
import { bareChangeList, ChangeMarks } from '../../../../src/session/saving/changes';
import type { BareSession } from '../../../../src/session/index';
import { BareTravel } from '../../../../src/session/flight/travel';
import { ensureParamDefaults, makeDefaultObs } from '../../../../src/engine/render/camera/defaults';
import { GalaxyChanges } from '../../../../src/session/galaxy/changes';
import { galaxyOf } from '../../../../src/session/galaxy/scene';
import { HOME, Universe, type Host } from '../../../../src/session/universe';
import { galaxySeed } from '../../../../src/universe/address/index';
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
  const session = {
    camera, clock: new UniverseClock(), params: PRESETS.spiral, address: keyOf(HOME),
    changes, flightFrames: () => flightFrames(1), gpu: { bodies: null },
    flat: { heldStars: () => [] }, markDirty: vi.fn(),
  };
  const travel = new BareTravel(session as unknown as BareSession, 1);
  return { session, travel, galaxy: HOME, starA, starB, changes };
}

it('audit row 1: change star A, open star B, open star A -> exact same edited record', () => {
  const { travel, starA, starB } = makeBareHost();
  travel.stars.open({ ...starA, mass: 1, star: true });
  const planet = travel.stars.system!.bodies.find(b => b.kind === 'planet')!;
  const newRadius = planet.radius * 1.4;
  travel.stars.edit({ [`${planet.id}.radius`]: newRadius, [`${planet.id}.name`]: 'Kept World' });
  expect(bodyOf(travel.stars.system!, planet.id)!.name).toBe('Kept World');

  travel.leave();
  expect(travel.stars.system).toBeNull();
  travel.stars.open({ ...starB, mass: 1, star: true });
  const planetB = travel.stars.system!.bodies.find(b => b.kind === 'planet')!;
  travel.stars.edit({ [`${planetB.id}.name`]: 'Second Star World' });
  travel.leave();

  travel.stars.open({ ...starA, mass: 1, star: true });
  const restored = bodyOf(travel.stars.system!, planet.id)!;
  expect(restored.name).toBe('Kept World');
  expect(restored.radius).toBeCloseTo(newRadius, 4);
  travel.leave();
});

it('audit row 15: multi-place edits and journal undo do not clobber edits in another system', () => {
  const { travel, starA, starB, changes } = makeBareHost();
  travel.stars.open({ ...starA, mass: 1, star: true });
  const pA = travel.stars.system!.bodies.find(b => b.kind === 'planet')!;
  travel.stars.edit({ [`${pA.id}.radius`]: pA.radius * 1.5 });
  travel.stars.edit({ [`${pA.id}.name`]: 'World A' });

  travel.stars.open({ ...starB, mass: 1, star: true });
  const pB = travel.stars.system!.bodies.find(b => b.kind === 'planet')!;
  travel.stars.edit({ [`${pB.id}.name`]: 'World B' });
  expect(bodyOf(travel.stars.system!, pB.id)!.name).toBe('World B');

  expect(changes.undo()).toBe(true);
  travel.stars.refresh();
  expect(bodyOf(travel.stars.system!, pB.id)!.name).not.toBe('World B');

  travel.stars.open({ ...starA, mass: 1, star: true });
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

it('marks every change of what is in view, lists them with fly-there and undo, and keeps a ground tile', () => {
  const { session, travel, galaxy, starA, changes } = makeBareHost();
  travel.stars.open({ ...starA, mass: 1, star: true });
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
