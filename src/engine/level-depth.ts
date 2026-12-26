import { distancesKm } from './gpu/layer-distance';

export interface Depth {
  km: Float32Array;
  stride: number;
  width: number;
  height: number;
}

export function behind(depth: Depth, frontM: number, x: number, y: number, w = 1, h = 1) {
  const endX = Math.min(depth.width, Math.ceil(x + w)), endY = Math.min(depth.height, Math.ceil(y + h));
  const nearKm = Math.fround(frontM / 1000);
  for (let j = Math.max(0, Math.floor(y)); j < endY; j++) {
    for (let i = Math.max(0, Math.floor(x)); i < endX; i++) {
      const at = depth.km[j * depth.stride + i]!;
      if (at > 0 && at < nearKm) return true;
    }
  }
  return false;
}

export async function layerDepth(device: GPUDevice, texture: GPUTexture): Promise<Depth> {
  const { width, height } = texture;
  return { km: await distancesKm(device, texture), width, height, stride: width };
}
