import { expect, it } from 'vitest';
import { PC_PER_KM, childFrame, universeFrame } from '../../../../src/core/physics/frames/coordinates';
import { defaultCamera } from '../../../../src/engine/render/camera/flight/state';
import { FlatScene } from '../../../../src/engine/render/debug-picture/scene';
import { DEBUG } from '../../../../src/engine/run/config/debug-overlay';
import plug from '../../../../src/session/deep-field/plug';
import { visitTo } from './visited';

it('draws the addressed magnetic field and exposes the same geometry through deep', async () => {
  const { ask, system } = visitTo({ seed: 104, mass: 1, age: 4.6, metals: 0, stars: 1 }, 'A3');
  const address = ask.address!;
  const body = system.bodies.find(body => body.id === 'A3')!;
  expect(plug.views?.some(view => view.id === 'magnetic-field')).toBe(true);
  const answer = await plug.verbs[0]!.answer({ ...ask, args: ['magnetic-field'], flags: { geometry: 'true' } });
  expect(answer).toMatchObject({ ok: true, value: { address, moment: '0', drawing: {
    fieldLines: { closedCount: expect.any(Number) }, oval: { triangles: expect.any(Number) },
  }, geometry: { lines: expect.any(Array), triangles: expect.any(Array) } } });
  const world = plug.world;
  expect(world).toBeDefined();
  if (!world) return;
  const root = universeFrame(), frame = childFrame(root, { id: address.slice(0, -3), kind: 'system', unitPc: PC_PER_KM / 1000 });
  const bodyScene = { time: 0n, frame, detailed: 1, spheres: [
    { id: body.id, position: [30, 40, 50] satisfies [number, number, number], radiusM: body.radius, temperatureK: body.temperature },
  ] };
  let ready = () => {};
  const waiting = new Promise<void>(resolve => { ready = resolve; });
  const view = await world.open({ seed: ask.seed, how: ask.how, take: ask.take, cause: () => 0, wake: ready });
  const camera = defaultCamera();
  const request = { address, time: 0n, camera, frames: { scene: frame, known: [frame] }, viewChanged: true, debug: { ...DEBUG, system: 'deep-field/magnetic-field' } };
  view.levels({ request, camera, bodies: null, systems: new Map([[frame.id, { scene: bodyScene, frames: request.frames }]]) });
  await waiting;
  const out = new FlatScene();
  view.drawView?.(out, 'magnetic-field', request);
  expect(out.lines.count).toBeGreaterThan(0);
  expect(out.patches.count).toBeGreaterThan(0);
  expect(out.spaces.some(({ frame: frame }) => frame.parent === bodyScene.frame && frame.offset.join(',') === '30,40,50')).toBe(true);
});
