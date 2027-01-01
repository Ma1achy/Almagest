import { giveUp } from '../../../core/memory/room';
import { Ranges } from '../volume/tree/ranges';

export interface VolumeBlock {
  readonly key: string;
  readonly revision: number;
  readonly data: Float32Array;
  // source: OURS, what of a table that changes with the clock counts as another table, so that the light gathered over it stays while only time goes on
  readonly steady?: string;
  readonly room?: number;
  learn?(answer: Float32Array): void;
}

interface Held { sent?: number; fresh: boolean; first: number; vec4s: number; revision: number; block: VolumeBlock; used: boolean }

export interface VolumeWrite { readonly vec4: number; readonly data: Float32Array }

export const VOLUME_BLOCKS = 4;
// source: OURS, a smaller block goes over in one write
const SENT_AT_ONCE_VEC4S = 1 << 14;
// source: ESTIMATE, 32 MB on the chip for what the eye has turned from
const RESTED_BYTES = 32 << 20;

export class VolumeStore {
  private ranges = new Ranges();
  private anew = false;
  private readonly held = new Map<string, Held>();
  private leaving: { first: number; vec4s: number }[] = [];
  private stood: ReadonlyMap<string, number> = new Map();
  staged = false;

  get vec4s(): number { return Math.max(1, this.ranges.end); }

  biggest(count: number): { key: string; vec4s: number }[] {
    return [...this.held].map(([key, { vec4s }]) => ({ key, vec4s })).sort((a, b) => b.vec4s - a.vec4s).slice(0, count);
  }

  begin(): void {
    for (const [key, held] of this.held) if (held.used) {
      held.used = false;
      this.held.delete(key);
      this.held.set(key, held);
    }
  }

  place(block: VolumeBlock): number {
    const vec4s = Math.ceil(Math.max(block.data.length / 4, block.room ?? 0));
    const held = this.held.get(block.key);
    const moves = this.staged && !!held && vec4s > SENT_AT_ONCE_VEC4S && held.revision !== -1 && held.revision !== block.revision;
    if (held && held.vec4s >= vec4s && !moves) {
      held.block = block;
      held.used = true;
      return held.first;
    }
    if (held) this.leave(held);
    const first = this.ranges.take(vec4s);
    this.held.set(block.key, { first, vec4s, revision: -1, block, used: true, fresh: true, ...this.staged && { sent: 0 } });
    return first;
  }

  refresh(latest: { get(key: string): VolumeBlock | undefined }, waits: ReadonlyMap<string, number>): void {
    for (const held of this.held.values()) if (held.sent === undefined && !waits.has(held.block.key)) held.block = latest.get(held.block.key) ?? held.block;
  }

  end(): void {
    const gone = (key: string, held: Held) => { this.leave(held); this.held.delete(key); }, rested: { readonly key: string; readonly held: Held; readonly bytes: number; readonly wanted: number }[] = [];
    for (const [key, held] of [...this.held]) if (!held.used) {
      if (held.sent !== undefined || held.revision === -1) gone(key, held);
      else rested.push({ key, held, bytes: 16 * held.vec4s, wanted: rested.length });
    }
    const leaves = giveUp(rested, rested.reduce((sum, { bytes }) => sum + bytes, 0) - RESTED_BYTES);
    for (const { key, held } of leaves.ok ? leaves.value : rested) gone(key, held);
  }

  private leave({ first, vec4s }: Held): void {
    if (this.staged) this.leaving.push({ first, vec4s });
    else this.ranges.give(first, vec4s);
  }

  settle(): void {
    for (const { first, vec4s } of this.leaving) this.ranges.give(first, vec4s);
    this.leaving = [];
    this.stood = new Map([...this.held].map(([key, { first }]) => [key, first]));
  }

  // source: OURS, where a block lies in the table that stands, while the next one is on its way to the chip beside it
  standing(key: string): number { return this.stood.get(key) ?? 0; }

  get waits(): boolean { return [...this.held.values()].some(({ sent }) => sent !== undefined); }

  stage(mostBytes: number): VolumeWrite[] {
    const out: VolumeWrite[] = [];
    let left = Math.floor(mostBytes / 16) * 4;
    for (const held of this.held.values()) {
      if (held.sent === undefined || left <= 0) continue;
      const { block: { data, revision }, first, sent } = held, piece = data.subarray(sent, sent + left);
      if (piece.length) out.push({ vec4: first + sent / 4, data: piece });
      left -= piece.length;
      held.sent = sent + piece.length;
      if (held.sent < data.length) continue;
      held.sent = undefined;
      held.revision = revision;
      held.fresh = true;
    }
    return out;
  }

  clear(): void {
    this.ranges = new Ranges();
    this.held.clear();
    this.leaving = [];
    this.anew = true;
  }

  takeAnew(): boolean {
    const { anew } = this;
    this.anew = false;
    return anew;
  }

  forget(): void {
    for (const held of this.held.values()) { held.revision = -1; held.sent = undefined; }
  }

  *writes(): Generator<VolumeWrite> {
    for (const held of this.held.values()) {
      const { block, first, revision } = held;
      if (held.sent !== undefined || revision === block.revision || block.data.length > 4 * held.vec4s) continue;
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
