import { type CameraState } from '../../camera/flight/state';
import { rec709Luma } from '../../../../core/physics/light/srgb.twin';
import type { ProceduralGalaxyParams } from '../../../../makers/cosmos/galaxy/types';
import type { Art } from '../paint/textures.gpu';
import type { SvgJob } from './export';
import { halfToFloat, type DrawnSettings } from '../records';

export async function halves(device: GPUDevice, t: GPUTexture): Promise<Uint16Array> {
  const row = Math.ceil(8 * t.width / 256) * 256,
    b = device.createBuffer({ label: 'drawn read', size: row * t.height, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }),
    e = device.createCommandEncoder({ label: 'drawn read' });
  e.copyTextureToBuffer({ texture: t }, { buffer: b, bytesPerRow: row }, [t.width, t.height]);
  device.queue.submit([e.finish()]);
  await b.mapAsync(GPUMapMode.READ);
  const from = new Uint16Array(b.getMappedRange()), out = new Uint16Array(4 * t.width * t.height);
  for (let y = 0; y < t.height; y++) out.set(from.subarray(y * row / 2, y * row / 2 + 4 * t.width), 4 * t.width * y);
  b.unmap();
  b.destroy();
  return out;
}

export function svgJob(
  t: GPUTexture, half: Uint16Array, a: Art, last: DrawnSettings | undefined,
  params: ProceduralGalaxyParams, camera: CameraState, settings: DrawnSettings,
): SvgJob {
  const light = new Float32Array(t.width * t.height);
  for (let i = 0; i < light.length; i++) light[i] = Math.min(
    1,
    Math.max(0, (rec709Luma([halfToFloat(half[4 * i]!), halfToFloat(half[4 * i + 1]!), halfToFloat(half[4 * i + 2]!)]) - .036) / .964)
  );
  return {
    params: structuredClone(params),
    camera: structuredClone(camera),
    settings: { ...last, ...settings },
    w: t.width,
    h: t.height,
    light,
    sheets: a.sheets,
    hand: a.hand,
    fill: a.fill,
    count: a.count };
}
