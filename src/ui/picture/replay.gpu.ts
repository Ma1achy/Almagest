import { attempt, attemptAsync, failed, type Result } from '../../core/result';
import type { Draw } from '../../engine/render/debug-picture/draws';
import type { Picture } from '../../names/picture/png';
import type { BareSession } from '../../session';

interface Replay {
  readonly colour: GPUTexture;
  readonly depth: GPUTexture;
  readonly size: [widthPx: number, heightPx: number];
  readonly device: GPUDevice;
  readonly draws: Draw[];
  drop(): void;
}

type ReplayFault = { kind: 'no picture' | 'picture device' | 'picture read'; message: string };

export function replayFrame(s: BareSession, upTo = Infinity): Result<Replay, ReplayFault> {
  const { flat, gpu, camera } = s;
  if (!flat || !gpu.lease) return failed({ kind: 'no picture', message: 'Wait for the first picture' });
  const device = gpu.lease.device, size: Replay['size'] = [camera.width, camera.height];
  const texture = (label: string, format: GPUTextureFormat) => device.createTexture({ label, size, format,
    usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
  let colour: GPUTexture | undefined, depth: GPUTexture | undefined;
  const opened = attempt(() => {
    colour = texture('Look colour', navigator.gpu.getPreferredCanvasFormat());
    depth = texture('Look depth', 'depth32float');
    const draws = flat.host.replay(flat.scene, colour.createView(), depth.createView(), upTo);
    return { draws, colour, depth, size, device, drop() { colour?.destroy(); depth?.destroy(); } };
  }, cause => ({ kind: 'picture device', message: String(cause) } as const));
  if (!opened.ok) { colour?.destroy(); depth?.destroy(); }
  return opened;
}

export async function withPixels<T>(look: Replay, texture: GPUTexture, aspect: GPUTextureAspect,
  use: (mapped: GPUBuffer, row: number) => T): Promise<Result<T, ReplayFault>> {
  const [width, height] = look.size, row = Math.ceil(width * 4 / 256) * 256;
  let stage: GPUBuffer | undefined;
  const read = await attemptAsync(async () => {
    stage = look.device.createBuffer({ size: row * height, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
    const encoder = look.device.createCommandEncoder();
    encoder.copyTextureToBuffer({ texture, aspect }, { buffer: stage, bytesPerRow: row }, look.size);
    look.device.queue.submit([encoder.finish()]);
    await stage.mapAsync(GPUMapMode.READ);
    return use(stage, row);
  }, cause => ({ kind: 'picture read', message: String(cause) } as const));
  stage?.destroy();
  return read;
}

export async function colourOf(look: Replay): Promise<Result<{ picture: Picture; litPixels: number }, ReplayFault>> {
  return withPixels(look, look.colour, 'all', (mapped, row) => {
    const [width, height] = look.size;
    const bytes = new Uint8Array(mapped.getMappedRange()), rgba = new Uint8ClampedArray(width * height * 4);
    const bgra = navigator.gpu.getPreferredCanvasFormat().startsWith('bgra');
    let litPixels = 0;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const to = (y * width + x) * 4, from = y * row + x * 4;
      for (let k = 0; k < 3; k++) rgba[to + k] = bytes[from + (bgra ? 2 - k : k)]!;
      rgba[to + 3] = 255;
      if (rgba[to]! | rgba[to + 1]! | rgba[to + 2]!) litPixels++;
    }
    return { picture: { width, height, data: rgba }, litPixels };
  });
}
