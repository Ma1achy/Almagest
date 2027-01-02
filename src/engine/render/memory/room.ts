// source: OURS, a quarter to spare, so that a few more make no new table
export const WITH_ROOM = 1.25;

// source: chip store budget, at most four MiB of old contents in the time of one picture at 60 a second
export const COPY_BYTES = 4 << 20;
// source: WebGPU minimum maxStorageBufferBindingSize, also the ceiling for a single sky allocation on the page.
export const SKY_BUFFER_BYTES = 128 << 20;
const PICTURE_MS = 1000 / 60;
// source: OURS, however long a picture stands, no more than this is copied or sent in it, in submissions of COPY_BYTES
export const MOST_A_PICTURE_BYTES = 32 << 20;
// source: surface page size and the 16,384 vec4 prefix in the picture's point table
export const DEFAULT_PAGE_SLOT_BYTES = 4096;
export const TABLE_STEP_BYTES = 16 * (1 << 14);
// source: OURS, a large table grows by an eighth to a quarter of itself: each growth copies all of it, and the ground of low Earth, 170 MB in steps of 4 MB, would take 950 pictures of copies
export const tableStepBytes = (bytes: number) =>
  bytes <= DEFAULT_PAGE_SLOT_BYTES ? DEFAULT_PAGE_SLOT_BYTES : bytes <= TABLE_STEP_BYTES ? TABLE_STEP_BYTES : Math.max(COPY_BYTES, 2 ** Math.floor(Math.log2(bytes)) / 4);
export const chunkBytes = (remaining: number, allowed: number, alignment = 4) =>
  Math.min(remaining, Math.floor(allowed / alignment) * alignment);

// source: chip store policy, give back at least half a store after one minute
const UNDERUSED_S = 60;
export class Underuse {
  private sinceS?: number;
  clear() { this.sinceS = undefined; }
  since(nowS: number) { this.sinceS ??= nowS; }

  due(nowS: number): boolean {
    return this.sinceS !== undefined && nowS - this.sinceS >= UNDERUSED_S;
  }
}

export class StoreRoom extends Underuse {
  constructor(readonly minimumBytes: number, private readonly stepBytes = COPY_BYTES) { super(); }

  target(currentBytes: number, needBytes: number, limitBytes: number, nowS?: number, stepBytes = this.stepBytes): number {
    const wanted = needBytes <= this.minimumBytes ? this.minimumBytes : Math.min(limitBytes, stepBytes * Math.ceil(needBytes / stepBytes));
    if (wanted > currentBytes / 2) {
      this.clear();
      return needBytes > currentBytes ? wanted : currentBytes;
    }
    if (nowS === undefined) return currentBytes;
    this.since(nowS);
    if (!this.due(nowS)) return currentBytes;
    this.clear();
    return wanted;
  }
}

// source: OURS, work that is parted over pictures so that a quick one stays quick: one that stands long does the parts of those that it takes the place of, but of no more than four, for what a part takes of the chip is not timed
const MOST_PARTS = 4;
export const partsIn = (stoodMs = 0) => Math.min(MOST_PARTS, Math.max(1, Math.floor(stoodMs / PICTURE_MS)));

export class CopyBudget {
  leftBytes: number;
  // source: OURS, a picture that stands long has the time of many for its copies
  constructor(readonly stoodMs = 0, readonly mostBytes = MOST_A_PICTURE_BYTES) { this.leftBytes = Math.min(mostBytes, COPY_BYTES * Math.max(1, stoodMs / PICTURE_MS)); }
}
