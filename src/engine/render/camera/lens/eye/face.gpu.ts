import { eyeFaceCode } from './shaders';
import { DARK, RED } from '../../../../../core/physics/matter/substances/hair';
import { unit } from '../../../../../core/math/vec';
import type { Pixels } from '../../../../../core/units';
import { PassBook, type Pass } from '../passes.gpu';
import { eyeAt } from './motion';
import { packAnatomy } from './pack';
import type { EyeRecord, EyeState, Rgb } from './record';
import { lidLight } from './skin';

// source: ESTIMATE of the iris seen in daylight, from the pigment scale of the glare function: 0 very dark, .5 brown, 1 blue-green, 1.2 light blue
const IRIS: readonly (readonly [number, Rgb])[] = [[0, [0.035, 0.018, 0.01]], [0.5, [0.17, 0.085, 0.035]], [1, [0.13, 0.2, 0.17]], [1.2, [0.2, 0.29, 0.36]]];
const IRIS_RADIUS_MM = 5.9;
const ACROSS_MM = 34;

export interface FaceLight { readonly towardSun: Rgb; readonly sunLux: Rgb; readonly skyCdM2: Rgb }
// source: sun through clear air some 100 000 lux on a face turned to it, blue sky some 5 000 cd/m2
export const NOON: FaceLight = { towardSun: [-0.42, 0.55, 0.72], sunLux: [1.02e5, 0.99e5, 0.93e5], skyCdM2: [3600, 4800, 7600] };

function irisOf(pigment: number): Rgb {
  const next = Math.max(1, IRIS.findIndex(([at]) => at >= pigment)), [a, from] = IRIS[next - 1]!, [b, to] = IRIS[next]!;
  const share = Math.min(1, Math.max(0, (pigment - a) / (b - a)));
  return [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share, from[2] + (to[2] - from[2]) * share];
}

export class EyeFace {
  private readonly book: PassBook;
  private readonly pass: Pass;
  private anatomy?: GPUBuffer;

  constructor(private readonly device: GPUDevice) {
    this.book = new PassBook(device, 'Eye from the front');
    this.pass = this.book.pass(device.createShaderModule({ label: 'Eye from the front', code: eyeFaceCode }), 'eye_from_front', ['read', 'write']);
  }

  get bytes(): number { return this.book.bytes + (this.anatomy?.size ?? 0); }

  encode(encoder: GPUCommandEncoder, eye: EyeRecord, state: EyeState, pupilMm: number, [width, height]: readonly [Pixels, Pixels], out: GPUBuffer, light = NOON): void {
    const { words } = packAnatomy(eye, eyeAt(eye, state), eye.pupilMm ?? pupilMm, [0, 0]);
    if (!this.anatomy || this.anatomy.size < words.byteLength) {
      this.anatomy?.destroy();
      this.book.forget();
      this.anatomy = this.device.createBuffer({ label: 'Eye from the front', size: words.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
    }
    this.device.queue.writeBuffer(this.anatomy, 0, words);
    const pigment = eye.lids.find(lid => lid.lashes)?.lashes?.pigment ?? [0, 0];
    const skin = lidLight(eye.skin, eye.lids[0]?.thicknessMm ?? 2);
    const numbers = new ArrayBuffer(128), whole = new Uint32Array(numbers, 0, 4), real = new Float32Array(numbers, 16);
    whole.set([width, height]);
    real.set([
      ACROSS_MM / width, 0.4, -0.4, IRIS_RADIUS_MM, ...skin.sentBack, 0,
      ...[2, 1, 0].map(c => Math.exp(-2 * (pigment[0]! * DARK[c]! + pigment[1]! * RED[c]!))), 0, ...irisOf(eye.pigment), 0,
      ...unit([light.towardSun[0], light.towardSun[1], light.towardSun[2]]), 0, ...light.sunLux, 0, ...light.skyCdM2, 0,
    ]);
    this.book.run(encoder, this.pass, numbers, [this.anatomy, out], [width, height]);
    this.book.upload();
  }

  destroy(): void { this.anatomy?.destroy(); this.book.destroy(); }
}
