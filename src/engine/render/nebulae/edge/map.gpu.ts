import { cancelled } from '../../../../core/workers/spawn';
import { nextTurn } from '../../../../core/workers/turn';
import { existingWork, hasWorkers, work } from '../../../run/jobs/index';
import type { Jobs } from '../../../run/jobs/queue';
import { DEPTH_PC, edgePlane, edgeShape } from '../edge-gas';
import { EDGE_GRID, edgeTexels } from './planes';
import { edgePlanePlan, type EdgePlaneAsk, type EdgePlaneMade } from './work';

export function putPlane(Q: GPUQueue, texture: GPUTexture, texels: Uint32Array<ArrayBuffer>, k: number, planes: number, W: number, H: number): void {
  for (let r = 0; r < 6; r++) for (const at of [k + 1, ...k === 0 ? [0] : [], ...k === planes - 1 ? [planes + 1] : []])
    Q.writeTexture({ texture, origin: [0, 0, r * (planes + 2) + at] }, texels, { offset: 4 * r * W * H, bytesPerRow: 4 * W, rowsPerImage: H }, [W, H, 1]);
}

export async function makeEdge(
  device: GPUDevice,
  gone: () => boolean,
  { W, planes }: { W: number; planes: number } = EDGE_GRID,
  jobs?: Pick<Jobs, 'request'>,
): Promise<GPUTexture | null> {
  const { H } = edgeShape(W);
  const texture = device.createTexture({
    label: 'lit edge of a cloud',
    size: [W, H, 6 * (planes + 2)],
    dimension: '3d',
    format: 'rgb9e5ufloat',
    usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST,
  });
  const queue = jobs ?? (hasWorkers() ? existingWork() ?? work() : undefined);
  if (!queue) {
    for (let k = 0; k < planes; k++) {
      if (gone()) { texture.destroy(); return null; }
      const z = -DEPTH_PC / 2 + (k + 0.5) * DEPTH_PC / planes;
      const texels = edgeTexels(edgePlane(z, W), W * H);
      putPlane(device.queue, texture, texels, k, planes, W, H);
      await nextTurn();
    }
    return gone() ? (texture.destroy(), null) : texture;
  }
  const controller = new AbortController();
  return Promise.all(Array.from({ length: planes }, async (_, k) => {
    const z = -DEPTH_PC / 2 + (k + 0.5) * DEPTH_PC / planes;
    const made = await queue.request<EdgePlaneMade>(
      edgePlanePlan,
      'plane',
      { k, z, W } satisfies EdgePlaneAsk,
      'screen',
      controller.signal,
    );
    if (gone() || controller.signal.aborted) {
      controller.abort();
      return;
    }
    putPlane(device.queue, texture, made.texels, made.k, planes, W, H);
  })).then(
    () => {
      if (gone() || controller.signal.aborted) {
        texture.destroy();
        return null;
      }
      return texture;
    },
    (error: unknown) => {
      controller.abort();
      texture.destroy();
      if (gone() || cancelled(error)) return null;
      return Promise.reject(error);
    },
  );
}
