import { expect, it } from 'vitest';
import { answer, workerCrew, type CrewCall, type CrewPort } from '../../../../../src/engine/run/jobs/crew';
import { Jobs } from '../../../../../src/engine/run/jobs/queue';
import { DEPTH_PC, edgePlane, edgeShape } from '../../../../../src/engine/render/nebulae/edge-gas';
import { edgePlaneJobs } from '../../../../../src/engine/render/nebulae/edge/jobs';
import { makeEdge } from '../../../../../src/engine/render/nebulae/edge/map.gpu';
import { edgeTexels } from '../../../../../src/engine/render/nebulae/edge/planes';
import { spaceMapJobs } from '../../../../../src/engine/render/light/lens/sky/jobs';
import { spacePixels } from '../../../../../src/engine/render/light/lens/sky/pixels';
import { netWays, SpaceMap, spaceViewOf } from '../../../../../src/engine/render/light/lens/sky/space-map';
import type { Bent } from '../../../../../src/engine/simulate/light/lens/scene';
import { mockGpuDevice } from '../../../helpers/gpu';

const HANDS = 2;

function crewJobs() {
  const run = answer([edgePlaneJobs, spaceMapJobs]);
  let spawned = 0;
  const crew = workerCrew(() => {
    spawned++;
    const port: CrewPort = {
      terminate() {},
      postMessage(message) {
        if ('topic' in message || 'step' in message) return;
        const call: CrewCall = message;
        queueMicrotask(() => {
          const { reply } = run(call);
          port.onmessage?.(new MessageEvent('message', { data: reply }));
        });
      },
    };
    return port;
  }, HANDS);
  return { jobs: new Jobs(crew), spawned: () => spawned };
}

it('builds nebula edge planes as ordinary crew jobs with bit-identical texels', async () => {
  const { jobs, spawned } = crewJobs();
  const sim = mockGpuDevice();
  const writes: { z: number; data: Uint32Array }[] = [];
  Object.assign(sim.device, {
    createTexture: () => ({ destroy() {} }),
    queue: {
      ...sim.device.queue,
      writeTexture(dest: { origin: [number, number, number] }, data: Uint32Array, layout: { offset: number }, size: [number, number, number]) {
        const words = size[0] * size[1];
        const start = layout.offset / 4;
        writes.push({ z: dest.origin[2], data: data.slice(start, start + words) });
      },
    },
  });
  Object.assign(globalThis, { GPUTextureUsage: { TEXTURE_BINDING: 4, COPY_DST: 2 } });

  try {
    const W = 16, planes = 4;
    const { H } = edgeShape(W);
    const texture = await makeEdge(sim.device, () => false, { W, planes }, jobs);
    expect(texture).not.toBeNull();
    expect(spawned()).toBeLessThanOrEqual(HANDS);

    for (let k = 0; k < planes; k++) {
      const z = -DEPTH_PC / 2 + (k + 0.5) * DEPTH_PC / planes;
      const expected = edgeTexels(edgePlane(z, W), W * H);
      for (let r = 0; r < 6; r++) {
        const slice = writes.find(w => w.z === r * (planes + 2) + k + 1);
        expect(slice).toBeDefined();
        expect(slice!.data).toEqual(expected.subarray(r * W * H, (r + 1) * W * H));
      }
    }
  } finally {
    jobs.stop();
  }
});

it('builds space-time ray maps through the crew with bit-identical rays', async () => {
  const { jobs, spawned } = crewJobs();
  const ready: number[] = [];
  let done!: () => void;
  const finished = new Promise<void>(resolve => { done = resolve; });
  const map = new SpaceMap(() => {
    ready.push(ready.length + 1);
    if (!map.busy) done();
  }, () => jobs);
  const bent: Extract<Bent, { kind: 'space' }> = { kind: 'space', id: 'minkowski', r: 20, above: 15 };
  const right: [number, number, number] = [1, 0, 0];
  const up: [number, number, number] = [0, 1, 0];
  const fwd: [number, number, number] = [0, 0, -1];
  const picture = { right, up, fwd, width: 16, height: 16, pixel: 0.05 };

  try {
    expect(map.at(bent, picture)).toBeNull();
    await finished;
    const net = map.at(bent, picture)!;
    expect(net).not.toBeNull();
    expect(net.step).toBe(1);
    expect(net.width).toBe(16);
    expect(net.height).toBe(16);
    expect(spawned()).toBeLessThanOrEqual(HANDS);

    const direct = spacePixels(spaceViewOf(bent), netWays(picture, 1, 0, 16))!;
    expect(net.rays).toEqual(direct);
  } finally {
    map.destroy();
    jobs.stop();
  }
});
