import { distancesKm } from './gpu/layer-distance';
import type { Depth } from './level';

export { behind, type Depth } from './level';

export async function layerDepth(device: GPUDevice, texture: GPUTexture): Promise<Depth> {
  const { width, height } = texture;
  return { km: await distancesKm(device, texture), width, height, stride: width };
}
