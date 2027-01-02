import { giveUp } from '../../../core/memory/room';
import { Ranges } from '../volume/tree/ranges';
import { StoredTable } from './stored-table';

export interface VolumeBlock {
  readonly source?: import('../volume/march/layout').SkyRange;
  readonly key: string;
  readonly revision: number;
  readonly data: Float32Array;
  // source: OURS, large tables with places of their own, so that a whole sky is not copied together for the chip, nor sent again when the block that names them changes
  readonly tables?: readonly VolumeBlock[];
  readonly pointers?: readonly VolumePointer[];
  readonly once?: true;
  // source: OURS, a sky and its tables lie in a buffer of their own, so that no one buffer has to hold all
  readonly sky?: true;
  // source: OURS, what of a table that changes with the clock counts as another table, so that the light gathered over it stays while only time goes on
  readonly steady?: string;
  readonly room?: number;
  learn?(answer: Float32Array): void;
}

// source: clouds/region.wgsl, a word of the data that names a place among all words of the store: `base` units into what is counted from `at` words behind the first of the block itself or of one of its tables
export interface VolumePointer { readonly word: number; readonly base: number; readonly table?: string; readonly at: number; readonly wordsPerUnit: number }

interface Held { told?: string; sent?: number; fresh: boolean; first: number; vec4s: number; revision: number; block: VolumeBlock; used: boolean }

export interface VolumeWrite { readonly vec4: number; readonly data: Float32Array }

export const vec4sOf = ({ data, room = 0 }: Pick<VolumeBlock, 'data' | 'room'>): number => Math.ceil(Math.max(data.length / 4, room));

function point({ data, pointers = [] }: VolumeBlock, first: number, tables: ReadonlyMap<string, number>): string {
  const words = new Uint32Array(data.buffer, data.byteOffset, data.length);
  for (const { word, base, table, at, wordsPerUnit } of pointers) words[word] = base + (4 * (table === undefined ? first : tables.get(table)!) + at) / wordsPerUnit;
  return pointers.length ? [first, ...tables.values()].join() : '';
}

// source: VolumeStore.place, a block and its tables behind it as they lie in a store where the block begins at `first`
export function joinedBlock(block: VolumeBlock, first = 0): Float32Array {
  const places = new Map<string, number>(), { tables = [] } = block;
  let end = first + vec4sOf(block);
  for (const table of tables) { places.set(table.key, end); end += vec4sOf(table); }
  point(block, first, places);
  const out = new Float32Array(4 * (end - first));
  for (const [data, at] of [[block.data, first], ...tables.map(table => [table.data, places.get(table.key)!] as const)] as const) out.set(data, 4 * (at - first));
  return out;
}

function letGo({ block, revision, sent }: Held): void {
  if (sent === undefined && revision === block.revision && block instanceof StoredTable) block.letGo();
}

export const VOLUME_BLOCKS = 4;
export const roomForTwo = (total: number, largest: number) => Math.max(total, 2 * largest);
// source: OURS, a smaller block goes over in one write
const SENT_AT_ONCE_VEC4S = 1 << 14;
// source: ESTIMATE, 32 MB on the chip for what the eye has turned from
const RESTED_BYTES = 32 << 20;

export class VolumeStore {
  private anew = false;
  private readonly held = new Map<string, Held>();
  private leaving: { first: number; vec4s: number }[] = [];
  private stood: ReadonlyMap<string, number> = new Map();
  private far?: VolumeStore;
  private isStaged = false;

  constructor(private readonly ofSky = false, private ranges = new Ranges(), private readonly starts?: ReadonlyMap<number, number>) {}

  useSky(table?: VolumeStore) {
    if (!table && !this.far?.starts) return;
    this.far = table;
    if (table) table.staged = this.isStaged;
  }

  get sky(): VolumeStore { return this.ofSky ? this : this.far ??= Object.assign(new VolumeStore(true), { staged: this.isStaged }); }
  get staged(): boolean { return this.isStaged; }
  set staged(on: boolean) { this.isStaged = on; if (this.far) this.far.staged = on; }

  get vec4s(): number { return Math.max(1, this.ranges.end); }

  // source: OURS, one sky passes into the next while rays read both, so the room for the second is made with the first and not when it comes
  get forTwoVec4s(): number { return roomForTwo(this.vec4s, Math.max(0, ...[...this.held.values()].map(({ vec4s }) => vec4s))); }

  biggest(count: number): { key: string; vec4s: number }[] {
    return [...this.held, ...this.far?.held ?? []].map(([key, { vec4s }]) => ({ key, vec4s })).sort((a, b) => b.vec4s - a.vec4s).slice(0, count);
  }

  begin(): void {
    this.far?.begin();
    for (const [key, held] of this.held) if (held.used) {
      held.used = false;
      this.held.delete(key);
      this.held.set(key, held);
    }
  }

  place(block: VolumeBlock): number {
    if (block.sky && !this.ofSky) return this.sky.place(block);
    if (block.source) {
      const first = this.starts?.get(block.source.id);
      if (first !== undefined) return first + block.source.firstWord / 4;
    }
    const vec4s = vec4sOf(block), tables = new Map((block.tables ?? []).map(table => [table.key, this.place(table)]));
    const held = this.held.get(block.key), stands = held && held.revision === block.revision && (!block.pointers?.length || held.told === [held.first, ...tables.values()].join());
    const moves = this.staged && !!held && vec4s > SENT_AT_ONCE_VEC4S && held.revision !== -1 && !stands;
    if (held && held.vec4s >= vec4s && !moves) {
      if (!stands && held.sent === undefined) held.revision = -1;
      held.told = point(block, held.first, tables);
      held.block = block;
      held.used = true;
      letGo(held);
      return held.first;
    }
    if (held) this.leave(held);
    const first = this.ranges.take(vec4s);
    this.held.set(block.key, { first, vec4s, revision: -1, block, used: true, fresh: true, told: point(block, first, tables), ...this.staged && { sent: 0 } });
    return first;
  }

  refresh(latest: { get(key: string): VolumeBlock | undefined }, waits: ReadonlyMap<string, number>): void {
    this.far?.refresh(latest, waits);
    for (const held of this.held.values()) if (held.sent === undefined && !waits.has(held.block.key)) {
      held.block = latest.get(held.block.key) ?? held.block;
      letGo(held);
    }
  }

  end(): void {
    this.far?.end();
    const gone = (key: string, held: Held) => { this.leave(held); this.held.delete(key); }, rested: { readonly key: string; readonly held: Held; readonly bytes: number; readonly wanted: number }[] = [];
    for (const [key, held] of [...this.held]) if (!held.used) {
      if (held.block.source || held.sent !== undefined || held.revision === -1) gone(key, held);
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
    this.far?.settle();
    for (const { first, vec4s } of this.leaving) this.ranges.give(first, vec4s);
    this.leaving = [];
    this.stood = new Map([...this.held].map(([key, { first }]) => [key, first]));
  }

  // source: OURS, where a block lies in the table that stands, while the next one is on its way to the chip beside it
  standing(key: string): number { return this.stood.get(key) ?? 0; }

  // source: OURS, a table that the page has let go and that lies here no more is asked for, and until it has come the picture that stands goes on
  lacks(blocks: Iterable<VolumeBlock>): boolean {
    let lacks = false;
    for (const block of blocks) {
      if (block.sky && !this.ofSky) { if (this.sky.lacks([block])) lacks = true; continue; }
      if (block.tables && this.lacks(block.tables)) lacks = true;
      if (!(block instanceof StoredTable) || block.isHeld || this.held.get(block.key)?.revision === block.revision) continue;
      block.ask();
      lacks = true;
    }
    return lacks;
  }

  *copies() {
    for (const { first, block, sent } of this.held.values()) {
      if (block.source && sent === 0) yield { first, source: block.source };
    }
  }

  get waits(): boolean { return [...this.held.values()].some(({ sent }) => sent !== undefined); }

  stage(mostBytes: number): VolumeWrite[] {
    const out: VolumeWrite[] = [];
    let left = Math.floor(mostBytes / 16) * 4;
    for (const held of this.held.values()) {
      if (held.sent === undefined || left <= 0) continue;
      const { block, first } = held, { data } = block, piece = data.subarray(held.sent, held.sent + left);
      if (piece.length) out.push({ vec4: first + held.sent / 4, data: piece });
      left = Math.floor((left - piece.length) / 4) * 4;
      held.sent += piece.length;
      if (held.sent < data.length) continue;
      held.sent = undefined;
      held.revision = block.revision;
      held.fresh = true;
      letGo(held);
    }
    return out;
  }

  clear(): void {
    if (this.starts) {
      for (const held of this.held.values()) this.leave(held);
      this.held.clear();
      return;
    }
    if (!this.far?.starts) this.far?.clear();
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
    this.far?.forget();
    for (const held of this.held.values()) { held.revision = -1; held.sent = undefined; }
  }

  *writes(): Generator<VolumeWrite> {
    for (const held of this.held.values()) {
      const { block, first, revision } = held;
      if (held.sent !== undefined || revision === block.revision || vec4sOf(block) > held.vec4s) continue;
      held.revision = block.revision;
      held.fresh = true;
      yield { vec4: first, data: block.data };
      letGo(held);
    }
  }

  renewed(keys: readonly string[]): boolean {
    let fresh = this.far?.renewed(keys) ?? false;
    for (const key of keys) {
      const held = this.held.get(key);
      if (held?.fresh) { fresh = true; held.fresh = false; }
    }
    return fresh;
  }

  block(key: string): VolumeBlock | undefined { return this.held.get(key)?.block ?? this.far?.block(key); }

  first(key: string): number { return this.held.get(key)?.first ?? 0; }

  whole(): Float32Array {
    const out = new Float32Array(4 * this.vec4s);
    for (const held of this.held.values()) { held.revision = -1; held.sent = undefined; }
    for (const { vec4, data } of this.writes()) out.set(data, 4 * vec4);
    return out;
  }
}
