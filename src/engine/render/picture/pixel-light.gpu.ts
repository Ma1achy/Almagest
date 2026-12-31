import { attemptAsync, type Result } from '../../../core/result';
import { SURFACE_HIT_FLOATS } from './contract';
import { RADIANCE_PIXEL_BYTES } from './pack';

const HIT_BYTES = SURFACE_HIT_FLOATS * 4;
type Three = readonly [number, number, number];
const three = (from: Float32Array, at: number): Three => [from[at]!, from[at + 1]!, from[at + 2]!];

export interface PixelLight {
  readonly laid: boolean;
  readonly solid: { readonly distanceM: number; readonly emitter: number; readonly normal: Three; readonly leavingWm2Sr: Three; readonly through: Three } | null;
  readonly waterTriangle: number | null;
  readonly shownWm2Sr: Three;
}

// source: shaders/surface-hit.wgsl PictureHit; waters/pass.wgsl crossingHit, less than nought is a triangle of water
export function pixelLight(hit: Float32Array, light: Float32Array, laid: boolean): PixelLight {
  const distanceM = hit[0]!, water = hit[19]!, met = laid && distanceM > 0 && distanceM < 1e37;
  const sent = three(hit, 8), back = three(hit, 12);
  return { laid, solid: met ? { distanceM, emitter: new Uint32Array(hit.buffer, hit.byteOffset, 4)[3]!, normal: three(hit, 4), leavingWm2Sr: [sent[0] + back[0], sent[1] + back[1], sent[2] + back[2]], through: three(hit, 16) } : null,
    waterTriangle: laid && water <= -1 ? -water - 1 : null, shownWm2Sr: three(light, 0) };
}

export async function readPixelLight(device: GPUDevice, hits: GPUBuffer, light: GPUBuffer, pixel: number, laid: boolean): Promise<Result<PixelLight, { kind: 'read'; cause: unknown }>> {
  const back = device.createBuffer({ label: 'Light of a pixel, read', size: HIT_BYTES + RADIANCE_PIXEL_BYTES, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  const read = await attemptAsync(async () => {
    const encoder = device.createCommandEncoder({ label: 'Light of a pixel' });
    if (laid) encoder.copyBufferToBuffer(hits, pixel * HIT_BYTES, back, 0, HIT_BYTES);
    encoder.copyBufferToBuffer(light, pixel * RADIANCE_PIXEL_BYTES, back, HIT_BYTES, RADIANCE_PIXEL_BYTES);
    device.queue.submit([encoder.finish()]);
    await back.mapAsync(GPUMapMode.READ);
    const floats = new Float32Array(back.getMappedRange());
    return pixelLight(floats.subarray(0, HIT_BYTES / 4), floats.subarray(HIT_BYTES / 4), laid);
  }, cause => ({ kind: 'read', cause } as const));
  back.destroy();
  return read;
}
