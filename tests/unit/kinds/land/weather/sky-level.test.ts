import { expect, it, vi } from 'vitest';
import { childFrame, PC_PER_KM, universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { succeeded } from '../../../../../src/core/result';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import type { WorldHost, WorldAsk } from '../../../../../src/engine/render/level/open-world';
import type { Eye } from '../../../../../src/engine/render/level/world';
import * as workers from '../../../../../src/engine/run/jobs/index';
import { cloudWorld } from '../../../../../src/kinds/land/weather/clouds';
import { AIR_STRIPS } from '../../../../../src/kinds/land/weather/sky/globe';
import { placeKey } from '../../../../../src/universe/address/place-key';
import { steps } from '../../../../../src/universe/time/clock';

it('asks for the eye’s cloud layer once while the star tree is held and leaves cells unwritten', async () => {
  const galaxy = childFrame(universeFrame(), { id: '10/1/2/3/0', kind: 'galaxy', unitPc: 1000 });
  const system = childFrame(galaxy, { id: 'system', kind: 'system', unitPc: 1 });
  const own = childFrame(system, { id: 'body', kind: 'body', unitPc: PC_PER_KM / 1000 });
  const place = { galaxy: galaxy.id, star: [0, 0, 0, 0, 0] as const, body: own.id };
  const address = placeKey(place), cellPlace = { ...place, body: 'cells' }, cellAddress = placeKey(cellPlace);
  const radiusM = 6e6, sphere = { radiusM, albedo: 0.1 }, distanceM = radiusM + 1e7;
  const body = { address, own, place, system, sphere, distanceM };
  const cells = { ...body, address: cellAddress, place: cellPlace };
  const eye = { at: { frame: own, offset: [0, 0, distanceM] }, time: steps(0), focalPx: 100 } as Eye;
  const request = { picture: true, debug: { system: 'light-picture/plain' } } as WorldAsk['request'];
  let wake: () => void;
  const waitForReading = () => new Promise<void>(done => { wake = done; });
  const brick = vi.fn(), volume = vi.fn(), sky = vi.fn();
  const listeners = new Map<string, ((addresses: readonly string[]) => void)[]>();
  const requestJob = vi.fn(() => new Promise(() => {}));
  const supplied = vi.spyOn(workers, 'hasWorkers').mockReturnValue(true);
  const crew = vi.spyOn(workers, 'work').mockReturnValue({ request: requestJob, kept: async () => undefined } as unknown as ReturnType<typeof workers.work>);
  try {
    const world = cloudWorld({ seed: 1, take: async (name: string) => succeeded({
      of: async ({ address }: { address: string }) => succeeded(address === cellAddress ? { brick, volume } : { brick, sky }),
      moved: (hear: (addresses: readonly string[]) => void) => {
        listeners.set(name, [...listeners.get(name) ?? [], hear]);
        return () => {};
      },
    }), wake: () => wake() } as unknown as WorldHost);
    world.begin!(request);
    const levels = world.levels({ request } as WorldAsk);
    const bodies = levels['cloud-volumes']!;
    const starsHeld = { address: galaxy.id, galaxy: { address: galaxy.id } };
    expect([...bodies.here(starsHeld, eye)]).toEqual([]);
    const read = waitForReading();
    expect(bodies.attached!([...bodies.here(body, eye)][0]!, eye)).toEqual([]);
    await read;
    const layer = [...bodies.here(body, eye)][0]!;
    expect(bodies.attached!(layer, eye)).toEqual(['cloud-volumes/sky']);

    const out = new FlatScene(), skies = levels['cloud-volumes/sky']!;
    const layerCell = [...skies.here(layer, eye)][0]!;
    skies.flat(layerCell, eye, out, 100, 1);
    skies.flat(layerCell, eye, out, 100, 1);
    await vi.waitFor(() => expect(requestJob).toHaveBeenCalled());
    expect(requestJob.mock.calls.map(call => (call as unknown[])[1])).toEqual(['sky', 'rain', ...Array<string>(AIR_STRIPS).fill('sky-air')]);
    expect(requestJob).toHaveBeenCalledWith(expect.anything(), 'sky-air', expect.objectContaining({ address, strip: 0 }), 'screen', expect.any(AbortSignal), expect.anything());
    expect(world.late).toEqual([address + ' sky']);

    for (const moved of listeners.get('clouds')!) moved([address]);
    const renewed = waitForReading();
    [...bodies.here(body, eye)];
    await renewed;
    skies.flat(layerCell, eye, out, 100, 1);
    await new Promise(done => { setTimeout(done); });
    expect(requestJob.mock.calls.map(call => (call as unknown[])[2])).not.toContainEqual(expect.objectContaining({ address, revision: 1 }));

    const cellsRead = waitForReading();
    [...bodies.here(cells, eye)];
    await cellsRead;
    const unplaced = [...bodies.here(cells, eye)][0]!;
    expect(bodies.attached!(unplaced, eye)).toEqual([]);
    expect([...levels['cloud-volumes/cells']!.here(unplaced, eye)]).toEqual([]);
    expect(world.late).toEqual(['the galaxy round the air of ' + cellAddress, address + ' sky']);
    expect(brick).not.toHaveBeenCalled();
    expect(volume).not.toHaveBeenCalled();
    expect(out.spaces).toHaveLength(0);
    expect(world.faults).toEqual([]);

    for (const moved of listeners.get('changes') ?? []) moved([address]);
    skies.flat(layerCell, eye, out, 100, 1);
    await vi.waitFor(() => { expect(requestJob.mock.calls.map(call => (call as unknown[])[2])).toContainEqual(expect.objectContaining({ address, revision: 1 })); });
  } finally {
    supplied.mockRestore();
    crew.mockRestore();
  }
});
