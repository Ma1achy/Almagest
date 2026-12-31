import { attempt } from '../../../core/result';
import { noteFault } from '../../../core/workers/spawn';

const HEADER_WORDS = 4, OPAQUE_AT = 2, OTHER_AT = 3;
// source: ESTIMATE, a ray tests about so many entries of its tile's list in the time of its shortest march
const ENTRIES_A_RAY = 64;
// source: OURS, a view whose lists cannot be read is drawn after so many frames, a tile at a time
const HELD_FRAMES = 12;

export const weightOf = (entries: number) => 1 + entries / ENTRIES_A_RAY;

/** How many entries each tile's list holds, read back before the first tile of a new view is sent. */
export class TileLists {
  private buffer?: GPUBuffer;
  private copied?: { readonly view: number; readonly tiles: number };
  private reading = false;
  private open = true;
  private view?: number;
  private held = 0;
  private weights = new Float32Array(0);

  constructor(private readonly device: GPUDevice, private readonly wake: () => void) {}

  get bytes(): number { return this.buffer?.size ?? 0; }

  /** Whether the lists of this view are known, or have been waited for long enough. */
  ready(view: number, tiles: number): boolean {
    if (this.view === view && this.weights.length === tiles) { this.held = 0; return true; }
    return ++this.held > HELD_FRAMES;
  }

  /** What a ray of this tile costs beside one of a usual tile. */
  weight(view: number, tile: number): number {
    return this.view === view ? this.weights[tile] ?? Infinity : Infinity;
  }

  copy(encoder: GPUCommandEncoder, tileData: GPUBuffer, view: number, tiles: number, changed: boolean): void {
    if (this.reading || this.copied || !changed && this.view === view) return;
    const size = 4 * HEADER_WORDS * tiles;
    if ((this.buffer?.size ?? 0) < size) {
      this.buffer?.destroy();
      this.buffer = this.device.createBuffer({ label: 'Tile lists reading', size, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    }
    encoder.copyBufferToBuffer(tileData, 0, this.buffer!, 0, size);
    this.copied = { view, tiles };
  }

  submitted(): void {
    const { copied, buffer } = this;
    if (!copied || !buffer) return;
    this.copied = undefined;
    this.reading = true;
    buffer.mapAsync(GPUMapMode.READ).then(() => {
      if (!this.open) return;
      const read = attempt(() => new Uint32Array(buffer.getMappedRange()).slice(0, HEADER_WORDS * copied.tiles), cause => ({ kind: 'unread', why: String(cause) } as const));
      buffer.unmap();
      this.reading = false;
      if (!read.ok) return noteFault('The lists of the tiles could not be read. ' + read.error.why);
      const own = Float32Array.from({ length: copied.tiles }, (_, i) => weightOf(read.value[HEADER_WORDS * i + OPAQUE_AT]! + read.value[HEADER_WORDS * i + OTHER_AT]!)), mean = own.reduce((sum, one) => sum + one, 0) / copied.tiles;
      this.weights = own.map(one => one / mean);
      this.view = copied.view;
      this.wake();
    }, cause => {
      this.reading = false;
      if (this.open) noteFault('The lists of the tiles could not be read. ' + String(cause));
    });
  }

  destroy(): void {
    this.open = false;
    this.buffer?.destroy();
  }
}
