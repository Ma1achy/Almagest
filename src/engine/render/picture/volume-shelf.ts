import { StoredTable } from './stored-table';
import type { VolumeBlock } from './volume-store';

export const LATE_MS = 5000;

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

  get wanted(): string[] { return [...this.held.values()].flatMap(block => block instanceof StoredTable && block.isWanted ? [block.key] : []); }

  askFor(atMs: number): string[] {
    const wanted = this.wanted;
    for (const key of wanted) (this.held.get(key) as StoredTable).askedMs ??= atMs;
    return wanted;
  }

  // source: OURS, a table that has been asked for so long is told as missing, with how long
  late(nowMs: number): { readonly part: 'tables'; readonly says: string }[] {
    return [...this.held.values()].flatMap(block => block instanceof StoredTable && nowMs - (block.askedMs ?? nowMs) >= LATE_MS
      ? [{ part: 'tables' as const, says: `${block.key} was asked for ${Math.round((nowMs - block.askedMs!) / 1000)} s ago and has not come` }] : []);
  }

  sendAgain(keys: readonly string[]): void { for (const key of keys) this.told.delete(key); }

  get(key: string): VolumeBlock | undefined { return this.held.get(key); }

  private keep(names: ReadonlySet<string>): void {
    for (const key of this.held.keys()) if (!names.has(key)) { this.held.delete(key); this.told.delete(key); }
  }

  take(transfer: ArrayBuffer[], full = false): VolumeNews {
    this.keep(this.named);
    const blocks: VolumeBlock[] = [];
    for (const { key, revision, room, data, once } of this.held.values()) {
      if (!full && this.told.get(key) === revision) continue;
      this.told.set(key, revision);
      const copy = data.slice();
      transfer.push(copy.buffer);
      blocks.push({ key, revision, room, data: copy, once });
    }
    return { names: [...this.named], blocks };
  }

  apply({ names, blocks }: VolumeNews): void {
    for (const block of blocks) this.held.set(block.key, block.once ? new StoredTable(block) : block);
    this.keep(new Set(names));
  }
}

export const settledNews = ({ names }: VolumeNews): VolumeNews => ({ names, blocks: [] });
