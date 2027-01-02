import { scheduler } from 'node:timers/promises';
import { expect, it, vi } from 'vitest';
import { isUnderWay, Passing } from '../../../../../../../src/engine/run/level/passing';
import { childFrame, universeFrame } from '../../../../../../../src/core/physics/frames/coordinates';
import { succeeded } from '../../../../../../../src/core/result';
import { FlatScene } from '../../../../../../../src/engine/render/debug-picture/scene';
import type { WorldHost } from '../../../../../../../src/engine/render/level/open-world';
import { airHead } from '../../../../../../../src/engine/render/volume/air/record';
import { airWorld } from '../../../../../../../src/kinds/land/planet/living/air/world';
import type { AirSpace } from '../../../../../../../src/engine/render/volume/air/part';
import { worldPart } from '../../../../../../../src/session/star-systems/world';
import { laidSystem } from '../../../../../../../src/universe/systems/laid';
import { steps } from '../../../../../../../src/universe/time/clock';

it('shows the air it has while the air of a new date or of another spot is under way', async () => {
  const asked: { moment: bigint; answer(): void }[] = [], own = childFrame(universeFrame(), { id: 'a world', kind: 'body', unitPc: 1 / 3.0856775814913673e16 });
  const air = { of: ({ moment }: { moment: bigint }) => new Promise(done => { asked.push({ moment, answer: () => { done(succeeded({ at: () => succeeded({ topM: 1e5, radiusM: 6e6, *opening() { return succeeded({ pack: () => succeeded(new Float32Array(4 * airHead.rows + 64)) }); } }) })); } }); }) };
  const wake = vi.fn(), world = airWorld({ take: async () => succeeded(air), wake, seed: 1, how: undefined } as unknown as WorldHost);
  const body = { own, place: { galaxy: 'g', star: [0, 0, 0, 0, 0], body: 'b' }, distanceM: 7e6, sphere: { radiusM: 6e6, albedo: 0.3 } };
  const draw = (seconds: number, eastM = 0) => {
    const time = steps(seconds), request = { address: 'g', pictureBands: {}, debug: {}, time } as never, out = new FlatScene(), eye = { at: { frame: own, offset: [7e6, eastM, 0] }, time, focalPx: 800 } as never;
    world.begin!(request);
    const level = world.levels({ request } as never)['planet-air/volume']!, count = [...level.here(body as never, eye) ?? []].map(item => level.flat(item, eye, out, 1, 1)).length;
    expect(count).toBe(1);
    return (out.spaces as Partial<AirSpace>[]).flatMap(space => space.airColumns ?? []);
  };
  expect(draw(0)).toHaveLength(0);
  await vi.waitFor(() => { expect(asked).toHaveLength(1); });
  asked[0]!.answer();
  await vi.waitFor(() => { expect(draw(0)).toHaveLength(1); });
  expect(world.late).toEqual([]);
  expect(draw(30)).toHaveLength(1);
  expect(asked).toHaveLength(1);
  expect(draw(3600)).toHaveLength(1);
  await vi.waitFor(() => { expect(asked).toHaveLength(2); });
  expect(world.late).toHaveLength(1);
  const [before] = draw(3601, 3e6);
  expect(before!.up).toEqual([1, 0, 0]);
  asked[1]!.answer();
  await vi.waitFor(() => { expect(asked).toHaveLength(3); });
  expect(draw(3601, 3e6)[0]!.up).toEqual([1, 0, 0]);
  asked[2]!.answer();
  await vi.waitFor(() => { expect(draw(3601, 3e6)[0]!.up[1]).toBeGreaterThan(0.3); });
  expect(asked[2]!.moment).toBe(steps(3601));
  const turned = { pictureBands: {}, debug: {}, time: steps(3601) } as never;
  for (let frame = 0; frame < 2; frame++) world.begin!(turned);
  expect(draw(3601, 3e6), 'two frames away and back').toHaveLength(1);
  expect(asked).toHaveLength(3);
});

it('passes in an air that comes after its world was seen, and asks for pictures until it is whole', async () => {
  const own = childFrame(universeFrame(), { id: 'a world', kind: 'body', unitPc: 1 / 3.0856775814913673e16 });
  let answer = () => {};
  const air = { of: () => new Promise(done => { answer = () => { done(succeeded({ at: () => succeeded({ topM: 1e5, radiusM: 6e6, *opening() { return succeeded({ pack: () => succeeded(new Float32Array(4 * airHead.rows + 64)) }); } }) })); }; }) };
  const world = airWorld({ take: async () => succeeded(air), wake: () => {}, seed: 1, how: undefined } as unknown as WorldHost), time = steps(0);
  const body = { own, place: { galaxy: 'g', star: [0, 0, 0, 0, 0], body: 'b' }, distanceM: 7e6, sphere: { radiusM: 6e6, albedo: 0.3 } };
  const shownAt = (nowS: number) => {
    const passing = new Passing(nowS), request = { address: 'g', pictureBands: {}, debug: {}, time, passing } as never, out = new FlatScene();
    world.begin!(request);
    const level = world.levels({ request } as never)['planet-air/volume']!;
    for (const item of level.here(body as never, { at: { frame: own, offset: [7e6, 0, 0] }, time, focalPx: 800 } as never) ?? []) level.flat(item, {} as never, out, 1, 1);
    return [(out.spaces as Partial<AirSpace>[]).flatMap(space => space.airColumns ?? [])[0]?.shown, isUnderWay(passing)];
  };
  expect(shownAt(0)[0]).toBeUndefined();
  await scheduler.yield();
  answer();
  await scheduler.yield();
  const shown = [1, 2, 3, 4, 5].map(k => shownAt(k / 10));
  expect(shown.map(([share]) => Number(share).toFixed(2))).toEqual(['0.25', '0.50', '0.75', '1.00', '1.00']);
  expect(shown.map(([, asks]) => asks)).toEqual([true, true, true, false, false]);
});

it('asks for no air of a world whose record holds no gas, and for that of a thin one', () => {
  const sol = laidSystem('sol'), world = airWorld({ take: async () => succeeded({ of: () => new Promise(() => {}) }), wake: () => {}, seed: 1, how: undefined } as unknown as WorldHost), time = steps(0);
  const asks = (id: string) => {
    const own = childFrame(universeFrame(), { id, kind: 'body', unitPc: 1 / 3.0856775814913673e16 }), sphere = worldPart(sol, sol.bodies.find(body => body.id === id)!, [0, 0, 0], [[1, 0, 0], [0, 1, 0], [0, 0, 1]], time);
    const request = { address: 'g', pictureBands: {}, debug: {}, time } as never;
    world.begin!(request);
    return [...world.levels({ request } as never)['planet-air/volume']!.here({ own, place: { galaxy: 'g', star: [0, 0, 0, 0, 0], body: id }, distanceM: 9e6, sphere } as never, { at: { frame: own, offset: [9e6, 0, 0] }, time, focalPx: 800 } as never) ?? []].length;
  };
  expect(['Moon', 'Mercury', 'Io', 'Mars', 'Earth', 'Jupiter'].map(asks)).toEqual([0, 0, 1, 1, 1, 1]);
});
