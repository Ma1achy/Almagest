import { heard, noteFault } from '../../../../core/workers/spawn';
import { CALL_WORDS, neededOf, planTurns, type Needed, type Searched, type Turns } from './turns';

const LABEL = 'Water surface, turns';
const WORD = 4;

// source: OURS, the counts of the later passes on the chip, the calls they are sent out by, and what an earlier picture needed of them
export class TurnCounts {
  private counts?: GPUBuffer;
  private calls?: GPUBuffer;
  private told?: GPUBuffer;
  private gone = false;
  private asked?: Turns;
  private reading = false;
  private needed?: Needed;
  constructor(private readonly device: GPUDevice) {}

  get bytes() { return [this.counts, this.calls, this.told].reduce((sum, buffer) => sum + (buffer?.size ?? 0), 0); }

  begin(waters: readonly Searched[]): { readonly plan: Turns; readonly counts: GPUBuffer } {
    this.tell();
    const plan = planTurns(waters, this.needed), size = plan.words.byteLength, { device } = this;
    if (!this.counts || this.counts.size < size) {
      this.counts?.destroy();
      this.calls?.destroy();
      this.counts = device.createBuffer({ label: LABEL, size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC });
      this.calls = device.createBuffer({ label: LABEL + ', calls', size, usage: GPUBufferUsage.INDIRECT | GPUBufferUsage.COPY_DST });
    }
    device.queue.writeBuffer(this.counts, 0, plan.words);
    return { plan, counts: this.counts };
  }

  call(encoder: GPUCommandEncoder, word: number): GPUBuffer {
    encoder.copyBufferToBuffer(this.counts!, WORD * word, this.calls!, WORD * word, WORD * (CALL_WORDS - 1));
    return this.calls!;
  }

  // source: OURS, one picture is asked at a time, and its counts are read when the next one begins, for by then it has been sent
  end(encoder: GPUCommandEncoder, plan: Turns): void {
    if (this.asked || this.reading) return;
    const size = plan.words.byteLength;
    if (!this.told || this.told.size < size) {
      this.told?.destroy();
      this.told = this.device.createBuffer({ label: LABEL + ', told', size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    }
    encoder.copyBufferToBuffer(this.counts!, 0, this.told, 0, size);
    this.asked = plan;
  }

  private tell(): void {
    const { asked, told } = this;
    if (!asked || !told) return;
    this.asked = undefined;
    this.reading = true;
    heard(told.mapAsync(GPUMapMode.READ).then(() => {
      this.needed = neededOf(asked, new Uint32Array(told.getMappedRange()));
      told.unmap();
      this.reading = false;
      if (this.needed.left) noteFault('The search for the surface of the water ran out of passes.', `${this.needed.left} rays still looked for the surf after the last one and stand as still water; the next picture gets them all`);
    }, cause => { if (!this.gone) throw cause; }), 'What the search for the water needed could not be read');
  }

  destroy() { this.gone = true; for (const buffer of [this.counts, this.calls, this.told]) buffer?.destroy(); }
}
