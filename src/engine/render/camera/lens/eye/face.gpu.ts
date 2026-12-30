import { HAIR_AT, sentByHair } from '../../../../../core/physics/matter/substances/hair';
import type { Pixels } from '../../../../../core/units';
import anatomyWgsl from '../../shaders/eye/anatomy.wgsl?raw';
import faceWgsl from '../../shaders/eye/face.wgsl?raw';
import { PassBook, type Pass } from '../passes.gpu';
import { eyeAt } from './motion';
import { packAnatomy } from './pack';
import type { EyeRecord, EyeState, Rgb } from './record';
import { lightSentBack, type SkinNumbers } from './skin';

// source: ESTIMATE of the iris seen in daylight, from the pigment scale of the glare function: 0 very dark, .5 brown, 1 blue-green, 1.2 light blue
const IRIS: readonly (readonly [number, Rgb])[] = [[0, [0.035, 0.018, 0.01]], [0.5, [0.17, 0.085, 0.035]], [1, [0.13, 0.2, 0.17]], [1.2, [0.2, 0.29, 0.36]]];
const IRIS_RADIUS_MM = 5.9;

function irisOf(pigment: number): Rgb {
  const next = Math.max(1, IRIS.findIndex(([at]) => at >= pigment)), [a, from] = IRIS[next - 1]!, [b, to] = IRIS[next]!;
  const share = Math.min(1, Math.max(0, (pigment - a) / (b - a)));
  return [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share, from[2] + (to[2] - from[2]) * share];
}

export class EyeFace {
  private readonly book: PassBook;
  private readonly pass: Pass;
  private anatomy?: GPUBuffer;

  constructor(private readonly device: GPUDevice, private readonly skin: SkinNumbers) {
    this.book = new PassBook(device, 'Eye from the front');
    this.pass = this.book.pass(device.createShaderModule({ label: 'Eye from the front', code: anatomyWgsl + faceWgsl }), 'eye_from_front', ['read', 'write']);
  }

  encode(encoder: GPUCommandEncoder, eye: EyeRecord, state: EyeState, pupilMm: number, [width, height]: readonly [Pixels, Pixels], out: GPUBuffer): void {
    const { words } = packAnatomy(eye, eyeAt(eye, state), eye.pupilMm ?? pupilMm, [0, 0]);
    if (!this.anatomy || this.anatomy.size < words.byteLength) {
      this.anatomy?.destroy();
      this.book.forget();
      this.anatomy = this.device.createBuffer({ label: 'Eye from the front', size: words.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    }
    this.device.queue.writeBuffer(this.anatomy, 0, words);
    const pigment = eye.lids.find(lid => lid.lashes)?.lashes?.pigment ?? [0, 0];
    const numbers = new ArrayBuffer(96), whole = new Uint32Array(numbers, 0, 4), real = new Float32Array(numbers, 16);
    whole.set([width, height]);
    real.set([
      34 / width, 0.4, -0.4, IRIS_RADIUS_MM, ...lightSentBack(this.skin), 0,
      ...[...HAIR_AT].reverse().map(um => sentByHair(pigment[0]!, pigment[1]!, um)), 0, ...irisOf(eye.pigment), 0, -0.42, 0.62, 0.66, 0,
    ]);
    this.book.run(encoder, this.pass, numbers, [this.anatomy, out], [width, height]);
    this.book.upload();
  }

  destroy(): void { this.anatomy?.destroy(); this.book.destroy(); }
}
