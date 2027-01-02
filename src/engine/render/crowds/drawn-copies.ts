import type { PackedCrowd } from './pack';
import { INDIRECT_WORDS, MAX_LOD_LEVELS } from './types';

const nameOf = (archetype: number, level: number) => archetype * MAX_LOD_LEVELS + level;

export class DrawnCopies {
  private copies = new Map<number, number>();

  read(indirect: Uint32Array, { bucketArchetype, bucketLod }: Pick<PackedCrowd, 'bucketArchetype' | 'bucketLod'>): void {
    this.copies = new Map();
    // source: pack.ts, a level that passes into another has a second bucket
    bucketArchetype.forEach((archetype, i) => {
      const name = nameOf(archetype, bucketLod[i]!);
      this.copies.set(name, (this.copies.get(name) ?? 0) + indirect[i * INDIRECT_WORDS + 1]!);
    });
  }

  of(archetype: number, level: number): number | undefined { return this.copies.get(nameOf(archetype, level)); }
}
