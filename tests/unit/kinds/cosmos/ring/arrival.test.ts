import { expect, it } from 'vitest';
import { childFrame, PC_PER_KM, universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import type { GroundBody } from '../../../../../src/engine/render/level/system';
import { ballReflection } from '../../../../../src/engine/simulate/light/ball-reflection';
import { ballLooks, type RingedSpace } from '../../../../../src/engine/render/volume/rings/gives';
import { visibleBands } from '../../../../../src/core/physics/matter/substances/paint';
import { ringJobs } from '../../../../../src/kinds/cosmos/ring/jobs';
import { ringWorld } from '../../../../../src/kinds/cosmos/ring/sheets/world';

it('publishes the starlit ring while exchange is held and adds only the two exchanged light tables', async () => {
  const system = universeFrame(), own = childFrame(system, { id: 'planet', kind: 'body', unitPc: PC_PER_KM / 1000 });
  const radiusM = 5e7, sphere = {
    id: 'planet', position: [0, 0, 0], radiusM, temperatureK: 80, albedo: .3,
    ring: { inner: 1.3 * radiusM, outer: 2.1 * radiusM, depth: 1, ice: .9, seed: 3, kelvin: 80 },
  } as GroundBody['sphere'];
  const body: GroundBody = { address: 'planet/ring', system, own, sphere, distanceM: 100 * radiusM, ring: true,
    view: { eye: [0, 0, radiusM / 10], axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], widthPx: 640, heightPx: 400, focalPx: 500 } };
  const request = { pictureBands: visibleBands };
  const bodies = { spheres: [sphere, { id: 'star', position: [1e8, 0, 5e7], radiusM: 7e8, temperatureK: 5772 }] };
  const names: string[] = [];
  let finishExchange: (() => void) | undefined, pending: Promise<unknown>[] = [];
  const world = ringWorld({ wake() {}, jobs: () => ({ request(source: unknown, name: keyof typeof ringJobs.jobs, ask: never) {
    expect(source).toBe(ringJobs);
    names.push(name);
    const run = (): unknown => ringJobs.jobs[name].run(ask);
    if (name === 'exchange' && names.filter(name => name === 'exchange').length === 1)
      return new Promise(resolve => { finishExchange = () => {
        const work = Promise.resolve(run());
        pending.push(work);
        resolve(work);
      }; });
    const work = Promise.resolve().then(run);
    pending.push(work);
    return work;
  } }) } as never);

  const frame = () => {
    world.begin!(request as never);
    const flat = new FlatScene(), level = world.levels({ request, bodies } as never).ring!, eye = { time: 0n, focalPx: 500 };
    const [cell] = level.here(body, eye as never);
    level.flat(cell!, eye as never, flat, 10, 0);
    return (flat.spaces[flat.space(own)]! as RingedSpace).rings?.sheets[0]?.rows;
  };
  const settle = async () => { await Promise.all(pending); pending = []; await Promise.resolve(); };

  expect(frame()).toBeUndefined();
  await settle();
  expect(frame()).toBeUndefined();
  await settle();
  const starlit = frame();
  expect(starlit).toBeDefined();
  expect(names).toContain('starlight');
  expect(names).toContain('exchange');
  expect(world.late).toContain('the light between planet/ring/sheets and its planet');
  expect(starlit?.points?.some(({ key }) => key.endsWith('/shine') || key.endsWith('/back'))).toBe(false);

  finishExchange!();
  await settle();
  const withExchange = frame();
  expect(withExchange?.data).toEqual(starlit?.data);
  expect(withExchange?.points?.filter(({ key }) => !key.endsWith('/shine') && !key.endsWith('/back'))).toEqual(starlit?.points);
  expect(withExchange?.points).toEqual(expect.arrayContaining([
    expect.objectContaining({ key: expect.stringMatching(/\/shine$/) }), expect.objectContaining({ key: expect.stringMatching(/\/back$/) }),
  ]));
  const late = 'the light between planet/ring/sheets and its planet';
  expect(world.late).not.toContain(late);

  try {
    ballLooks.set('planet', { known: 'other surface', inv: 1, haze: 5e-4, light: () => undefined });
    const waiting = frame();
    expect(waiting?.data).toEqual(starlit?.data);
    expect(waiting?.points).toEqual(starlit?.points);
    expect(world.late).toContain(late);

    ballLooks.set('planet', { known: 'other surface', inv: 1, haze: 5e-4, light: () => ({
      kind: 'columns', url: new URL('./absent-columns.bin', import.meta.url).href, column: 'saturn', channels: [], mean: new Float32Array(0),
    }) });
    expect(frame()?.points).toEqual(starlit?.points);
    await settle();
    expect(frame()?.points).toEqual(starlit?.points);
    expect(world.late).not.toContain(late);
    expect(world.faults?.some(fault => fault.includes('weather columns'))).toBe(true);
  } finally {
    ballLooks.delete('planet');
  }
});

it('reads a giant atmosphere for reflected light on the exchange hand', async () => {
  const columns = new URL('../../../../../src/kinds/land/planet/giants/maps/columns.bin', import.meta.url);
  const source = { kind: 'columns' as const, url: columns.href, column: 'saturn',
    channels: [[0, 0, 0, 0, 1, 0, 0, 0], [0, 0, 0, 0, 1, 0, 0, 0], [0, 0, 0, 0, 1, 0, 0, 0]],
    mean: Float32Array.of(1, 1) };
  const loaded = await ballReflection(structuredClone(source));
  expect(loaded.ok).toBe(true);
  if (loaded.ok) expect(loaded.value(.6, .6, .8, 0)[0]).toBeGreaterThan(0);
});
