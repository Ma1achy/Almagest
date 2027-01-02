import type { VolumeBlock } from './volume-store';

const NONE = new Float32Array(0);
// source: OURS, a table of a megabyte or more is let go by the page once the chip has it
const LARGE_WORDS = 1 << 18;
export const onceIfLarge = ({ length }: Float32Array): Pick<VolumeBlock, 'once'> => length >= LARGE_WORDS ? { once: true } : {};

// source: OURS, a large table that the page only passes on to the chip: its words are let go once they are written there, and when they are wanted once more `isWanted` says so and the worker sends them again
export class StoredTable implements VolumeBlock {
  readonly key: string;
  readonly revision: number;
  readonly room: number;
  readonly length: number;
  askedMs?: number;
  private held?: Float32Array;

  constructor({ key, revision, data, room = 0 }: VolumeBlock) {
    this.key = key;
    this.revision = revision;
    this.length = data.length;
    this.room = Math.max(room, Math.ceil(data.length / 4));
    this.held = data;
  }

  get isHeld(): boolean { return !!this.held; }
  get data(): Float32Array { return this.held ?? NONE; }
  letGo(): void { this.held = undefined; }
  get isWanted(): boolean { return this.askedMs !== undefined; }
  ask(): void { this.askedMs ??= performance.now(); }
}
