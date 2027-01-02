import { broken } from '../../../core/result';
import { roomyBuffer } from '../memory/grown.gpu';
import { SKY_BUFFER_BYTES, StoreRoom, tableStepBytes } from '../memory/room';
import { Ranges } from '../volume/tree/ranges';
import { roomForTwo, VolumeStore } from './volume-store';

export interface SkySlot {
  readonly store: SkyStore;
  readonly words: number;
  readonly buffer: GPUBuffer;
  readonly firstWord: number;
  readonly table: VolumeStore;
  drop(): void;
}

export class SkyStore {
  private readers = 0;
  private readonly ranges = new Ranges();
  private readonly starts = new Map<number, number>();
  readonly table = new VolumeStore(true, this.ranges, this.starts);
  readonly buffer: GPUBuffer;

  constructor(device: GPUDevice, words: number, private readonly retire: (buffer: GPUBuffer) => void, largestWords = words) {
    const limit = Math.min(SKY_BUFFER_BYTES, device.limits.maxBufferSize, device.limits.maxStorageBufferBindingSize);
    const pairBytes = roomForTwo(words, largestWords) * 4;
    const bytes = new StoreRoom(16).target(0, pairBytes, limit, undefined, tableStepBytes(pairBytes));
    this.buffer = roomyBuffer(device, 'Skies', bytes, limit, bytes);
  }

  private retireIfEmpty() {
    if (!this.readers && !this.starts.size) this.retire(this.buffer);
  }

  includes(ids: readonly number[]) {
    return ids.length > 0 && ids.every(id => this.starts.has(id));
  }

  hold() {
    this.readers++;
    return () => {
      this.readers--;
      this.retireIfEmpty();
    };
  }

  take(id: number, words: number, readerWords: number): SkySlot | undefined {
    if (this.starts.has(id)) broken('Give each sky request its own place');
    const rows = Math.ceil(words / 4), room = this.buffer.size / 16;
    if (!this.ranges.fits(rows, room - Math.ceil(readerWords / 4))) return;
    const first = this.ranges.take(rows);
    this.starts.set(id, first);
    return {
      store: this, words, buffer: this.buffer, firstWord: 4 * first, table: this.table,
      drop: () => {
        this.starts.delete(id);
        this.ranges.give(first, rows);
        this.retireIfEmpty();
      },
    };
  }
}
