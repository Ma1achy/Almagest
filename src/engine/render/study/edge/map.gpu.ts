import { spawn } from '../../../../core/workers/spawn';
import { DEPTH_PC, edgeShape } from '../edge-gas';
import { EDGE_GRID } from './planes';

export function putPlane(Q: GPUQueue, texture: GPUTexture, texels: Uint32Array<ArrayBuffer>, k: number, planes: number, W: number, H: number): void {
  for (let r = 0; r < 6; r++) for (const at of [k + 1, ...k === 0 ? [0] : [], ...k === planes - 1 ? [planes + 1] : []])
    Q.writeTexture({ texture, origin: [0, 0, r * (planes + 2) + at] }, texels, { offset: 4 * r * W * H, bytesPerRow: 4 * W, rowsPerImage: H }, [W, H, 1]);
}
export function makeEdge(device: GPUDevice, gone: () => boolean, { W, planes } = EDGE_GRID as { W: number; planes: number }): Promise<GPUTexture | null> {
  const { H } = edgeShape(W), texture = device.createTexture({ label: 'lit edge of a cloud', size: [W, H, 6 * (planes + 2)], dimension: '3d', format: 'rgb9e5ufloat', usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
  return new Promise((done, lost) => {
    let next = 0, left = planes; const crew: Worker[] = [], end = () => { for (const w of crew) w.terminate(); };
    for (let i = 0; i < Math.min(4, Math.max(1, (navigator.hardwareConcurrency ?? 4) - 1)); i++) {
      const w = spawn('lit edge of a cloud', () => new Worker(new URL('./planes.worker.ts', import.meta.url), { type: 'module' }), () => { end(); texture.destroy(); lost(new Error('A helper that makes the planes of the cloud stopped')); });
      const ask = () => { if (next < planes) w.postMessage({ k: next, z: -DEPTH_PC / 2 + (next++ + .5) * DEPTH_PC / planes, W }); };
      w.onmessage = (m: MessageEvent<{ k: number; texels: Uint32Array<ArrayBuffer> }>) => {
        if (gone()) { end(); texture.destroy(); done(null); return; }
        const { k, texels } = m.data;
        putPlane(device.queue, texture, texels, k, planes, W, H);
        if (!--left) { end(); done(texture); } else ask();
      };
      crew.push(w); ask();
    }
  });
}
