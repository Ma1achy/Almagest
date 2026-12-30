import { Ranges } from '../volume/tree/ranges';

export interface VolumeBlock {
  readonly key: string;
  readonly revision: number;
  readonly data: Float32Array;
  readonly room?: number;
  learn?(answer: Float32Array): void;
}

interface Held { fresh: boolean; first: number; vec4s: number; revision: number; block: VolumeBlock; used: boolean }

export interface VolumeWrite { readonly vec4: number; readonly data: Float32Array }

export const VOLUME_BLOCKS = 4;

export class VolumeStore {
  private readonly ranges = new Ranges();
  private readonly held = new Map<string, Held>();

  get vec4s(): number { return Math.max(1, this.ranges.end); }

  biggest(count: number): { key: string; vec4s: number }[] {
    return [...this.held].map(([key, { vec4s }]) => ({ key, vec4s })).sort((a, b) => b.vec4s - a.vec4s).slice(0, count);
  }

  begin(): void {
    for (const held of this.held.values()) held.used = false;
  }

  place(block: VolumeBlock): number {
    const vec4s = Math.ceil(Math.max(block.data.length / 4, block.room ?? 0));
    const held = this.held.get(block.key);
    if (held && held.vec4s >= vec4s) {
      held.block = block;
      held.used = true;
      return held.first;
    }
    if (held) this.ranges.give(held.first, held.vec4s);
    const first = this.ranges.take(vec4s);
    this.held.set(block.key, { first, vec4s, revision: -1, block, used: true, fresh: true });
    return first;
  }

  refresh(latest: { get(key: string): VolumeBlock | undefined }): void {
    for (const held of this.held.values()) held.block = latest.get(held.block.key) ?? held.block;
  }

  end(): void {
    for (const [key, held] of this.held) if (!held.used) {
      this.ranges.give(held.first, held.vec4s);
      this.held.delete(key);
    }
  }

  forget(): void {
    for (const held of this.held.values()) held.revision = -1;
  }

  *writes(): Generator<VolumeWrite> {
    for (const held of this.held.values()) {
      const { block, first, revision } = held;
      if (revision === block.revision || block.data.length > 4 * held.vec4s) continue;
      held.revision = block.revision;
      held.fresh = true;
      yield { vec4: first, data: block.data };
    }
  }

  renewed(keys: readonly string[]): boolean {
    let fresh = false;
    for (const key of keys) {
      const held = this.held.get(key);
      if (held?.fresh) { fresh = true; held.fresh = false; }
    }
    return fresh;
  }

  block(key: string): VolumeBlock | undefined { return this.held.get(key)?.block; }

  first(key: string): number { return this.held.get(key)?.first ?? 0; }

  whole(): Float32Array {
    const out = new Float32Array(4 * this.vec4s);
    this.forget();
    for (const { vec4, data } of this.writes()) out.set(data, 4 * vec4);
    return out;
  }
}
