import { madeBytes } from './buffers';
import { MOST_BYTES } from './shelf';

import { EditCache } from '../../../makers/cosmos/galaxy/scene/edit-cache';

// source: shelf.ts store budget, a quarter in memory on desktop, a sixteenth on mobile
export const memoryBytes = (mobile: boolean) => MOST_BYTES / (mobile ? 16 : 4);

export class Memory extends EditCache<object> {
  constructor(limitBytes: number, ageMs: number, nowMs: () => number) {
    super(limitBytes, Infinity, { ageMs, nowMs });
  }

  override put(key: string, made: object): void {
    const bytes = madeBytes(made) || JSON.stringify(made).length * 2;
    super.put(key, made, bytes + key.length * 2);
  }
}
