import { eyeResponseCode, eyeRetinaCode } from './shaders';
import type { Seconds } from '../../../../../core/units';
import { PassBook, type Pass, type Pipelines } from '../passes.gpu';
import type { Plane } from '../transform.gpu';
import type { EyeLife } from './alive';
import type { Pair, Rgb } from './record';

const MOST_CELLS_ACROSS = 192;
const FINEST_CELL_PX = 4;

export interface EyeColourSense { readonly rodsRgb: Rgb; readonly tintRgb: Rgb; readonly nightShare: number; readonly least: number }

export class EyeSenses {
  private readonly book: PassBook;
  private readonly lit: Pass;
  private readonly answers: Pass;
  private gone?: { readonly buffer: GPUBuffer; readonly cells: Pair };
  private lastS?: Seconds;

  constructor(private readonly device: GPUDevice, pipelines?: Pipelines) {
    this.book = new PassBook(device, 'Eye senses', pipelines);
    const pass = (code: string, entry: string, bound: readonly ('read' | 'write')[]) => this.book.pass(device.createShaderModule({ label: `Eye ${entry}`, code }), entry, bound);
    this.lit = pass(eyeRetinaCode, 'retina_lit', ['read', 'write']);
    this.answers = pass(eyeResponseCode, 'seen_as_picture', ['read', 'read', 'write']);
  }

  get bytes(): number { return this.book.bytes + (this.gone?.buffer.size ?? 0); }

  encode(encoder: GPUCommandEncoder, seen: Plane, life: EyeLife, sense: EyeColourSense, speed: number, out: GPUBuffer): void {
    const { width, height } = seen, across = Math.min(MOST_CELLS_ACROSS, Math.ceil(width / FINEST_CELL_PX)), cells: Pair = [across, Math.max(1, Math.round((across * height) / width))];
    const kept = this.gone && String(this.gone.cells) === String(cells) ? this.gone : this.cellsOf(cells);
    const seconds = life.momentS - (this.lastS ?? 0), settles = kept !== this.gone || this.lastS === undefined || life.settledAtS > this.lastS || seconds < 0;
    this.gone = kept;
    this.lastS = life.momentS;
    this.book.run(encoder, this.lit, this.numbers(seen, cells, settles, [Math.PI * (life.pupilMm / 2) ** 2, Math.max(0, seconds) * speed, 0, 0], [...sense.rodsRgb, 0]), [seen.buffer, kept.buffer], cells);
    const response = this.numbers(seen, cells, false, [life.coneCdM2, life.rodCdM2, sense.least, 0], [...sense.rodsRgb, 0, ...sense.tintRgb, sense.nightShare, life.coneGone, life.coneGone, life.coneGone, life.rodGone]);
    this.book.run(encoder, this.answers, response, [seen.buffer, kept.buffer, out], [width, height]);
    this.book.upload();
  }

  destroy(): void { this.gone?.buffer.destroy(); this.book.destroy(); }

  private numbers({ width, height, stride }: Plane, cells: Pair, settles: boolean, first: readonly number[], rest: readonly number[]): ArrayBuffer {
    const numbers = new ArrayBuffer(96);
    new Uint32Array(numbers, 0, 8).set([width, height, stride, 0, ...cells, settles ? 1 : 0, 0]);
    new Float32Array(numbers, 32).set([...first, ...rest]);
    return numbers;
  }

  private cellsOf(cells: Pair): { readonly buffer: GPUBuffer; readonly cells: Pair } {
    this.gone?.buffer.destroy();
    this.book.forget();
    return { cells, buffer: this.device.createBuffer({ label: 'Eye pigment gone', size: cells[0] * cells[1] * 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }) };
  }
}
