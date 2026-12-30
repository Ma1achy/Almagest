import { expect, it, vi } from 'vitest';
import { universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { succeeded } from '../../../../../src/core/result';
import { cameraEye, defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { makeFrame } from '../../../../../src/engine/render/frame/world';
import { DEBUG } from '../../../../../src/engine/run/config/debug-overlay';
import type { Jobs } from '../../../../../src/engine/run/jobs/queue';
import { primordialWorld } from '../../../../../src/kinds/cosmos/primordial/web/world';
import type { PrimordialSpace } from '../../../../../src/kinds/cosmos/primordial/picture';
import type { ClusterRegion } from '../../../../../src/kinds/cosmos/primordial/web/clusters';
import type { ClusterHalo } from '../../../../../src/kinds/cosmos/primordial/web/map';
import { NONE } from '../../../../../src/universe/common';
import { momentAtCosmicGyr } from '../../../../../src/universe/ages/cosmic-time';

it('shares a regional request, keeps the last cluster light while waiting and dates it at the eye', async () => {
  const seed = 21, frame = universeFrame(), frames = { scene: frame, known: [frame] };
  const camera = defaultCamera(64, 48);
  const dawn = momentAtCosmicGyr(1, NONE);
  const answers: ((answer: ReturnType<typeof succeeded<ClusterHalo[]>>) => void)[] = [];
  const ask = vi.fn((_plan: unknown, _job: string, _region: ClusterRegion) => new Promise<ReturnType<typeof succeeded<ClusterHalo[]>>>(done => { answers.push(done); }));
  const wake = vi.fn();
  const world = primordialWorld({ seed, how: NONE, take: vi.fn(), jobs: () => ({ request: ask } as Pick<Jobs, 'request'>), cause: () => 0, wake });
  function showAt(xMpc: number, time = 0n) {
    camera.place = { at: { frame, cell: [xMpc, 0, 0], offset: [0, 0, 0] }, flyPos: cameraEye(camera) };
    const request = { address: '', frames, camera, time, debug: DEBUG, viewChanged: true, seed };
    world.begin?.(request);
    const levels = world.levels({ request, camera, bodies: null }), out = new FlatScene();
    makeFrame({ roots: world.roots, levels }, request, { errorPx: 1, budget: 8 }, out);
    return (out.spaces as PrimordialSpace[]).find(space => space.primordial)?.primordial;
  }
  expect(showAt(66)?.clusters).toBeUndefined();
  expect(showAt(67)?.clusters).toBeUndefined();
  expect(ask).toHaveBeenCalledTimes(1);
  expect(world.late).toContain('primordial/clusters 56,-8,-8 Mpc');
  expect(ask.mock.calls[0]).toEqual(expect.arrayContaining([expect.objectContaining({ redshift: expect.closeTo(0, 8) })]));
  const halos: ClusterHalo[] = [{ address: '8/1/0/0/0', firstMpc: [1, 0, 0], nowMpc: [66, 0, 0],
    lagrangianMpc: 2, r200Mpc: 1, massSolar: 1e14, temperatureMk: 10, velocityKmS: [0, 0, 0] }];
  answers[0]!(succeeded(halos));
  await vi.waitFor(() => expect(wake).toHaveBeenCalled());
  expect(showAt(66)?.clusters).toBe(halos);
  expect(showAt(86)?.clusters).toBe(halos);
  expect(world.late).toContain('primordial/clusters 72,-8,-8 Mpc');
  expect(showAt(86, dawn)?.clusterRedshift).toBeCloseTo(0, 8);
  expect(ask).toHaveBeenLastCalledWith(expect.anything(), 'region', expect.objectContaining({ redshift: expect.any(Number) }), 'screen', expect.anything());
  expect(ask.mock.lastCall?.[2].redshift).toBeGreaterThan(4);
  expect(ask).toHaveBeenCalledTimes(3);
  answers.slice(1).forEach(done => done(succeeded(halos)));
});
