import type { VolumeBlock } from './volume-store';

export interface VolumeNews {
  readonly names: readonly string[];
  readonly blocks: readonly VolumeBlock[];
}

export class VolumeShelf {
  private readonly held = new Map<string, VolumeBlock>();
  private readonly told = new Map<string, number>();
  private readonly named = new Set<string>();

  begin(): void { this.named.clear(); }

  hold(block: VolumeBlock): string {
    this.named.add(block.key);
    this.held.set(block.key, block);
    return block.key;
  }

  get(key: string): VolumeBlock | undefined { return this.held.get(key); }

  private keep(names: ReadonlySet<string>): void {
    for (const key of this.held.keys()) if (!names.has(key)) { this.held.delete(key); this.told.delete(key); }
  }

  take(transfer: ArrayBuffer[]): VolumeNews {
    this.keep(this.named);
    const blocks: VolumeBlock[] = [];
    for (const { key, revision, room, data } of this.held.values()) {
      if (this.told.get(key) === revision) continue;
      this.told.set(key, revision);
      const copy = data.slice();
      transfer.push(copy.buffer);
      blocks.push({ key, revision, room, data: copy });
    }
    return { names: [...this.named], blocks };
  }

  apply({ names, blocks }: VolumeNews): void {
    for (const block of blocks) this.held.set(block.key, block);
    this.keep(new Set(names));
  }
}

export const settledNews = ({ names }: VolumeNews): VolumeNews => ({ names, blocks: [] });
