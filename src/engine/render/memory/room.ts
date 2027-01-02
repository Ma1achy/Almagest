// source: OURS, a quarter to spare, so that a few more make no new table
export const WITH_ROOM = 1.25;

// source: chip store budget, at most four MiB of old contents per picture
export const COPY_BYTES = 4 << 20;
// source: surface page size and the 16,384 vec4 prefix in the picture's point table
export const DEFAULT_PAGE_SLOT_BYTES = 4096;
export const TABLE_STEP_BYTES = 16 * (1 << 14);
export const tableStepBytes = (bytes: number) =>
  bytes <= DEFAULT_PAGE_SLOT_BYTES ? DEFAULT_PAGE_SLOT_BYTES : bytes <= TABLE_STEP_BYTES ? TABLE_STEP_BYTES : COPY_BYTES;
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

export class CopyBudget {
  leftBytes = COPY_BYTES;
}
