import type { Pixels } from '../../../../core/units';
import fftConvolveWgsl from '../shaders/fft-convolve.wgsl?raw';
import { packFftParams, stockhamStages } from './gpu-pack';
import type { Pass, PassBook } from './passes.gpu';

export const fftConvolveSource = fftConvolveWgsl;

type FftNumbers = Parameters<typeof packFftParams>[0];

export interface Plane {
  readonly buffer: GPUBuffer;
  readonly width: Pixels;
  readonly height: Pixels;
  readonly stride: Pixels;
}

export function fftNumbers(width: Pixels, height: Pixels, more: Partial<FftNumbers> = {}): ArrayBuffer {
  return packFftParams({
    imgWidth: width, imgHeight: height, imgStride: width, flags: 0, fftWidth: width, fftHeight: height,
    stageHalf: 1, stageRadix: 2, sign: -1, vertical: false, padFadePx: 32, sourceCount: 0, ...more,
  });
}

export class Transform {
  private readonly passes: Record<'pack' | 'stage' | 'multiply' | 'unpack' | 'smaller', Pass>;

  constructor(device: GPUDevice, private readonly book: PassBook, private readonly unused: GPUBuffer) {
    const module = device.createShaderModule({ label: 'Light spread transform', code: fftConvolveSource });
    const pass = (entry: string) => book.pass(module, entry, ['read', 'read', 'write']);
    this.passes = { pack: pass('fft_pack_scene'), stage: pass('fft_stage'), multiply: pass('fft_mul_otf'), unpack: pass('fft_unpack_scene'), smaller: pass('fft_downsample') };
  }

  waves(encoder: GPUCommandEncoder, from: GPUBuffer, spare: GPUBuffer, [width, height]: readonly [number, number], sign: -1 | 1): readonly [GPUBuffer, GPUBuffer] {
    let source = from, target = spare;
    for (const vertical of [false, true]) {
      for (const { half, radix } of stockhamStages(vertical ? height : width)) {
        this.book.run(encoder, this.passes.stage, fftNumbers(width, height, { stageHalf: half, stageRadix: radix, sign, vertical }), [source, this.unused, target], [width, height]);
        [source, target] = [target, source];
      }
    }
    return [source, target];
  }

  smaller(encoder: GPUCommandEncoder, from: Plane, step: number, to: Plane): void {
    const numbers = fftNumbers(from.width, from.height, { imgStride: from.stride, farWidth: to.width, farHeight: to.height, farStepPx: step });
    this.book.run(encoder, this.passes.smaller, numbers, [from.buffer, this.unused, to.buffer], [to.width, to.height]);
  }

  spread(encoder: GPUCommandEncoder, from: Plane, kernel: GPUBuffer, buffers: readonly [GPUBuffer, GPUBuffer], [width, height]: readonly [number, number], padFadePx = 32): readonly [GPUBuffer, GPUBuffer] {
    const numbers = fftNumbers(width, height, { imgWidth: from.width, imgHeight: from.height, imgStride: from.stride, flags: 1, padFadePx });
    this.book.run(encoder, this.passes.pack, numbers, [from.buffer, this.unused, buffers[0]], [width, height]);
    const [ready, spare] = this.waves(encoder, buffers[0], buffers[1], [width, height], -1);
    this.book.run(encoder, this.passes.multiply, numbers, [ready, kernel, spare], [width, height]);
    return this.waves(encoder, spare, ready, [width, height], 1);
  }

  unpack(encoder: GPUCommandEncoder, waves: GPUBuffer, [width, height]: readonly [number, number], to: Plane): void {
    const numbers = fftNumbers(width, height, { imgWidth: to.width, imgHeight: to.height, imgStride: to.stride });
    this.book.run(encoder, this.passes.unpack, numbers, [waves, this.unused, to.buffer], [to.width, to.height]);
  }
}
