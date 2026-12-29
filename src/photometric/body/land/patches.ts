import type { Read } from './choose';
import { DEEPEST } from './cube';
import type { PageTable } from './table';

// Head.name bits 0..15 identify the page and 16..23 hold the fifth soil (body/land.wgsl).
const LEAF = 1 << 24, SPLIT = 2 << 24;

export class GroundPatches {
  readonly levels = new Uint32Array(DEEPEST + 1);
  private readonly flags: Uint32Array;

  constructor(capacity: number) { this.flags = new Uint32Array(capacity); }

  clear() { this.flags.fill(0); this.levels.fill(0); }

  add(table: PageTable, reads: readonly Read[]) {
    if (reads.length < 6) return;
    for (let i = 0; i < 6; i++) if (reads[i]!.slot < 0) return;
    for (let i = 0; i < 6; i++) this.flags[reads[i]!.slot] = LEAF;
    this.levels[0]! += 6;
    for (let i = 6; i < reads.length && !reads[i]!.when; i += 4) {
      for (let k = i; k < i + 4; k++) if (reads[k]!.slot < 0) return;
      const { name, slot } = reads[i]!;
      this.flags[table.above(slot)] = SPLIT;
      for (let k = i; k < i + 4; k++) this.flags[reads[k]!.slot] = LEAF;
      this.levels[name.level - 1]!--;
      this.levels[name.level]! += 4;
    }
  }

  write(table: PageTable, words: Uint32Array, offset: number, stride: number) {
    this.flags.forEach((flag, slot) => {
      const i = offset + stride * slot, word = words[i]!;
      if ((word & (LEAF | SPLIT)) === flag) return;
      words[i] = (word & ~(LEAF | SPLIT)) | flag;
      table.turned.add(slot);
    });
  }
}
