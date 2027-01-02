import { afterEach, expect, it, vi } from 'vitest';
import { projectPoint3DToScreen } from '../../../../src/engine/render/camera/flight/state';
import { cameraIn } from '../../../../src/engine/render/camera/flight/view-axes';
import { selectView } from '../../../../src/engine/render/views/view-choice.dev';
import { systemOfFrame, SystemRecords } from '../../../../src/engine/run/worlds/records';
import { systemFrame } from '../../../../src/session/star-systems/scene';
import { systemMap } from '../../../../src/session/map/system';
import { SECOND } from '../../../../src/universe/time/clock';
import { sceneFrame } from '../../../../src/universe/time/scene-frames';
import { makeSystem } from '../../../../src/universe/systems/make';
import { visit } from '../../session/visit';

vi.mock('../../../../src/engine/run/worlds/records', importOriginal =>
  importOriginal<typeof import('../../../../src/engine/run/worlds/records')>());

vi.mock('../../../../src/session/web/reach', async original => ({
  ...await original<typeof import('../../../../src/session/web/reach')>(), REACH: [0, 0, 0, 0, 0, 0, 0],
}));

afterEach(() => { vi.unstubAllGlobals(); });

const spec = { seed: 33, mass: 1, age: 4.6, metals: 0, stars: 1 };

it('sends records for every new or edited frame, without resending them for a camera move', () => {
  const scene = sceneFrame(1), records = new SystemRecords();
  const a = makeSystem(spec), b = makeSystem({ ...spec, seed: 13 });
  const first = systemFrame(a, scene, [0, 0, 0]), second = systemFrame(b, scene, [1, 0, 0]);
  expect(records.changes([scene])).toBeUndefined();
  expect(records.changes([scene, first, second])).toEqual(new Map([[first.id, a], [second.id, b]]));
  expect(records.changes([second, first, scene])).toBeUndefined();
  const edited = { ...a, belts: [] }, again = systemFrame(edited, scene, [0, 0, 0]);
  expect(records.changes([again, second])!.get(first.id)).toBe(edited);
  expect(records.changes([scene])?.size).toBe(0);
});

it('delivers paths and letters through the page worker, then moves the discs with the clock while the hands are still', async () => {
  const { session, settle } = await visit();
  await settle();
  const travel = await session.visit();
  expect(await travel.visitSaved({ ...spec, at: [.1, .2, .3] })).toBe(true);
  expect(travel.go('')).toBe(true);
  selectView(session, 'bare');
  await settle();
  const { scene, numbers } = session.flat!;
  expect(numbers.error).toBe('');
  expect(scene.lines.count).toBeGreaterThan(0);
  expect(scene.letters.count).toBeGreaterThan(0);
  const { frame } = travel.place(), record = systemOfFrame(frame);
  const view = cameraIn(session.camera, travel.flightFrames(), frame);
  const overview = systemMap(record, session.clock.now);
  const edges = overview.belts.flatMap(b => b.edges.flat());
  expect(edges.length).toBeGreaterThan(0);
  const outside = edges.filter(p => {
    const point = projectPoint3DToScreen(view, ...p);
    return !point || point[0] < 0 || point[1] < 0 || point[0] > view.width || point[1] > view.height;
  });
  expect(outside.length).toBe(0);
  const name = travel.flightFrames().solid![0]!.frame.id;
  const before = travel.flightFrames().known.find(f => f.id === name)!;
  const bodyId = name.split('/').at(-1);
  const later = 86400n * SECOND;
  session.clock.now = later;
  session.markDirty();
  await settle();
  const after = travel.flightFrames().known.find(f => f.id === name)!;
  expect(after.offset).not.toEqual(before.offset);
  const map = systemMap(record, later);
  expect(after.offset).toEqual(map.bodies.find(b => b.id === bodyId)!.at);
  expect(Array.from(scene.lines.floats.subarray(0, 3))).toEqual(map.orbits[0]!.points[0]!.map(Math.fround));
  session.leave();
  await settle();
  expect(scene.letters.count + scene.lines.count).toBe(0);
});
