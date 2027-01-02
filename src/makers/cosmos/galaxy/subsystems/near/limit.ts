import * as det from '../../../../../core/math/det';
import { STELLAR_POINT_FLOATS as STRIDE, Word } from '../../types';
import { LIMIT_STEP_MAG, NearWord } from './view';

export class NearRows {
  private records: Float32Array<ArrayBuffer>;
  private words: Uint32Array<ArrayBuffer>;
  private count = 0;
  private young?: number;
  private omitted = 0;
  lost = 0;
  older = 0;

  constructor(private readonly cap: number, private readonly previous: Set<number>,
    private readonly eye: readonly number[], private readonly faintestAt: (distance: number) => number,
    out?: Float32Array<ArrayBuffer>) {
    this.records = out?.length ? out : new Float32Array(Math.min(16384, cap) * STRIDE);
    this.words = new Uint32Array(this.records.buffer, this.records.byteOffset, this.records.length);
  }

  startField() { this.young = this.count; }

  put(from: Uint32Array, offset: number, lum1e6LsunR: number, fraction: number) {
    if (this.count === 2 * this.cap) this.trim();
    const at = this.count++ * STRIDE;
    if (at + STRIDE > this.records.length) {
      this.records = new Float32Array(Math.min(2 * this.cap * STRIDE, 2 * (at || STRIDE)));
      const more = new Uint32Array(this.records.buffer);
      more.set(this.words);
      this.words = more;
    }
    for (let w = 0; w < STRIDE; w++) this.words[at + w] = from[offset + w]!;
    this.records[at + NearWord.lum1e6LsunR] = lum1e6LsunR;
    this.records[at + NearWord.fraction] = fraction;
    const light = lum1e6LsunR * fraction;
    this.records[at + Word.log_amp] = light + det.log(-det.expm1(-light));
  }

  private trim() {
    if (this.count <= this.cap) return;
    const scores = new Float64Array(this.count), light = new Float64Array(this.count);
    const seed = (i: number) => this.words[i * STRIDE + Word.seed_id]!;
    // source: Pogson's magnitude scale, with the same mean extinction as the cone's cut.
    const margin = det.pow10((.4 * LIMIT_STEP_MAG));
    const order = new Uint32Array(this.count);
    for (let i = 0; i < this.count; i++) {
      const at = i * STRIDE, r = this.records;
      const distance = det.hypot(r[at]! - this.eye[0]!, r[at + 1]! - this.eye[1]!, r[at + 2]! - this.eye[2]!);
      const log = r[at + Word.log_amp]!;
      light[i] = Math.max(0, log) + det.log1p(det.exp(-Math.abs(log)));
      scores[i] = light[i]! / this.faintestAt(distance) * (this.previous.has(seed(i)) ? margin : 1);
      order[i] = i;
    }
    order.sort((a, b) => scores[b]! - scores[a]! || seed(a) - seed(b));
    const keep = order.subarray(0, this.cap).sort();
    let next = 0, young = 0;
    for (let i = 0; i < this.count; i++) {
      if (i !== keep[next]) { this.lost += light[i]!; continue; }
      if (i < (this.young ?? this.count)) young++;
      if (next !== i) this.words.copyWithin(next * STRIDE, i * STRIDE, (i + 1) * STRIDE);
      next++;
    }
    if (this.young !== undefined) this.young = young;
    this.omitted += this.count - next;
    this.count = next;
  }

  finish() {
    this.trim();
    this.previous.clear();
    if (this.count === this.cap) for (let i = 0; i < this.count; i++) this.previous.add(this.words[i * STRIDE + Word.seed_id]!);
    this.older = this.count - (this.young ?? this.count);
    return { records: this.records, count: this.count, omitted: this.omitted };
  }
}
