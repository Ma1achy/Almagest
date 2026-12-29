/**
 * One buffer of the air: the tables and the list of mist (air.ts), then one open list, `store`: first the words of the cloud over an old place (cloud.ts), then those of fire and
 * smoke (fume.ts); between them, in the trace alone, single pieces of a ring that the eye is near to (rings/ice.ts), then those of an aurora (aurora.ts), whose start the view's head says. `air.mist.w` says where the smoke's begin. The trace of the spheres and the light of things each keep one; both are written here alone.
 */
import { retire } from '../gpu/retired';
import { AIR_BYTES, AIR_FLOATS, WATER_AT } from './air';
import { FUME_AT, type FumeNow } from './fume';

/** The cloud's part, or the ice's; `version` changes with it. */
export interface GasNow { words: Uint32Array<ArrayBuffer>; version: number }
/** The aurora's part: a map of a whole ball takes up to 18 MB, so it is written when it is another one, and in every picture only its head. */
export interface SkyNow { words: Uint32Array<ArrayBuffer>; version: number }
type Rows = Float32Array<ArrayBuffer>;
export class AirBuffer {
  buffer: GPUBuffer;
  private version = 0; private iceOf = 0; private from = 0; private fume = ''; private rows = false; private told = -1; private skyOf = 0; private skyFrom = 0;
  constructor(private readonly device: GPUDevice, private readonly label: string) { this.buffer = this.made(AIR_BYTES + 16); }
  private made(size: number): GPUBuffer { return this.device.createBuffer({ label: this.label, size, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST }); }
  /** Cloud and smoke of this picture. True: the buffer is another one and has nothing else in it yet; tables, mist and the light in the sea are to be written again. */
  lay(gas: GasNow | null, fume: FumeNow | null, sky: SkyNow | null = null, ice: GasNow | null = null): boolean {
    const version = gas?.version ?? 0, pieces = gas?.words.length ?? 0, cloud = pieces + (ice?.words.length ?? 0), from = cloud + (sky?.words.length ?? 0), size = AIR_BYTES + 4 * (from + (fume ? FUME_AT + fume.words : 4)), other = version !== this.version || (sky?.version ?? 0) !== this.skyOf || (ice?.version ?? 0) !== this.iceOf || this.buffer.size < size, q = this.device.queue;
    if (other) {
      retire(this.device, this.buffer); this.buffer = this.made(size); this.version = version; this.from = from; this.fume = ''; this.told = -1;
      if (gas) q.writeBuffer(this.buffer, AIR_BYTES, gas.words);
      this.iceOf = ice?.version ?? 0; if (ice) q.writeBuffer(this.buffer, AIR_BYTES + 4 * pieces, ice.words);
      this.skyOf = sky?.version ?? 0; this.skyFrom = cloud; if (sky) q.writeBuffer(this.buffer, AIR_BYTES + 4 * cloud, sky.words);
    }
    const at = AIR_BYTES + 4 * from;
    if (!fume) { if (this.fume) q.writeBuffer(this.buffer, at, new Uint32Array(4)); this.fume = ''; return other; }
    // The head is new in every picture, the numbers of the makers where they are others.
    q.writeBuffer(this.buffer, at, fume.head);
    if (fume.key !== this.fume) { let o = FUME_AT; for (const d of fume.data) { q.writeBuffer(this.buffer, at + 4 * o, d); o += d.length; } this.fume = fume.key; }
    return other;
  }
  /** Where the aurora's words begin, from 1; 0: there is none. */
  get sky(): number { return this.skyOf ? this.skyFrom + 1 : 0; }
  skyHead(head: Uint32Array<ArrayBuffer>): void { if (this.skyOf) this.device.queue.writeBuffer(this.buffer, AIR_BYTES + 4 * this.skyFrom, head); }
  tables(t: Rows): void { this.device.queue.writeBuffer(this.buffer, 0, t); }
  /** The ball whose air it is, by its row. */
  row(row: number): void { this.device.queue.writeBuffer(this.buffer, 0, new Uint32Array([row])); }
  /** The list of mist; null: none. After `lay`. */
  mist(rows: Rows | null): void {
    if (rows || this.rows || this.told !== this.from) { const r = rows ?? new Float32Array(4); r[3] = this.from; this.device.queue.writeBuffer(this.buffer, 4 * AIR_FLOATS, r); this.told = this.from; }
    this.rows = !!rows;
  }
  /** The light in the sea, for an eye or a thing under it. */
  water(rows: Rows): void { this.device.queue.writeBuffer(this.buffer, 4 * WATER_AT, rows); }
  destroy(): void { this.buffer.destroy(); }
}
