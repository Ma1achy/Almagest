import type { Pixels } from '../../../../core/units';
import { PassBook, type Pass, type Pipelines } from '../lens/passes.gpu';
import type { Plane } from '../lens/transform.gpu';
import glanceCode from '../shaders/glance.wgsl?raw';

// source: glance.wgsl, one row for the whole view and one for each lamp
export const MOST_GLANCED = 8;
export const GLANCE_WORDS = 4 * (1 + MOST_GLANCED);

export interface LampSpot { readonly id: string; readonly xPx: Pixels; readonly yPx: Pixels; readonly radiusPx: Pixels }

type Triple = readonly [number, number, number];
export interface Glanced {
  readonly meanRgb: Triple;
  readonly nearestDepthM: number;
  readonly lampRgb: ReadonlyMap<string, Triple>;
}

export class Glance {
  private readonly book: PassBook;
  private readonly pass: Pass;
  readonly out: GPUBuffer;

  constructor(device: GPUDevice, pipelines?: Pipelines) {
    this.book = new PassBook(device, 'Camera glance', pipelines);
    this.pass = this.book.pass(device.createShaderModule({ label: 'Camera glance', code: glanceCode }), 'glance_over', ['read', 'read', 'write']);
    this.out = device.createBuffer({ label: 'Camera glance', size: GLANCE_WORDS * 4, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC | GPUBufferUsage.COPY_DST });
  }

  get bytes(): number { return this.book.bytes + this.out.size; }

  encode(encoder: GPUCommandEncoder, { buffer, width, height, stride }: Plane, depths: GPUBuffer, spots: readonly LampSpot[]): void {
    const numbers = new ArrayBuffer(16 * (1 + MOST_GLANCED));
    new Uint32Array(numbers, 0, 4).set([width, height, stride, spots.length]);
    new Float32Array(numbers, 16).set(spots.flatMap(({ xPx, yPx, radiusPx }) => [xPx, yPx, radiusPx, 0]));
    this.book.run(encoder, this.pass, numbers, [buffer, depths, this.out], [1 + spots.length, 1], 1);
    this.book.upload();
  }

  destroy(): void { this.book.destroy(); this.out.destroy(); }
}

export function readGlance(rows: Float32Array, spots: readonly LampSpot[]): Glanced {
  const rgb = (at: number): Triple => [rows[at]!, rows[at + 1]!, rows[at + 2]!], nearest = rows[3]!;
  return { meanRgb: rgb(0), nearestDepthM: nearest > 0 && nearest < 1e29 ? nearest : Infinity, lampRgb: new Map(spots.map(({ id }, i) => [id, rgb(4 * (i + 1))])) };
}
