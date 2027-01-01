import { COPY_BYTES, DEFAULT_PAGE_SLOT_BYTES } from './room';
import { pow2 } from '../../../core/math/det';
import { failed, succeeded, type Result } from '../../../core/result';
import { VT_STORED } from '../../../universe/web/lattice';
import { deviceMemoryBudget } from '../gpu/memory/budget';
import { Ranges } from '../volume/tree/ranges';
import {
  RESOURCE_KINDS,
  type AllocationHandle,
  type AllocationSpec,
  type KindAccounting,
  type LeakCandidate,
  type MemorySnapshot,
  type OwnerHolding,
  type ResourceKind,
  type StoreBudget,
  type StoreFault,
} from './types';

// source: src/engine/run/memory/usage.ts COARSE reserve share (0.2) and 4 MiB/frame upload cap (<100 ms guard).
const DEFAULT_COARSE_SHARE = 0.2;
const DEFAULT_EVICTION_HALF_LIFE_FRAMES = 120;
const DEFAULT_STALE_PIN_FRAMES = 600;
const DEFAULT_LEAK_WINDOW_FRAMES = 120;

// source: VT_STORED^3 * 2 B brick slot (volume/tree/budget.ts), 4 KiB surface page, 64x64 rgba8 texture tile.
const DEFAULT_BRICK_SLOT_BYTES = VT_STORED * VT_STORED * VT_STORED * Uint16Array.BYTES_PER_ELEMENT;
const DEFAULT_TEXTURE_SLOT_BYTES = 64 * 64 * 4;
// source: WebGPU spec requires 4-byte alignment for queue.writeBuffer offsets and u32 index offsets.
const BUFFER_ALIGN_BYTES = 4;
const alignWord = (bytes: number) => Math.ceil(bytes / BUFFER_ALIGN_BYTES) * BUFFER_ALIGN_BYTES;

export function defaultStoreBudget(limitBytes?: number): StoreBudget {
  const { budgetBytes, mobile } = deviceMemoryBudget();
  const cap = limitBytes !== undefined && limitBytes > 0 ? Math.min(budgetBytes, limitBytes) : budgetBytes;
  const totalBytes = Math.max(1 << 20, Math.floor(Math.min(cap, mobile ? 128 << 20 : 256 << 20)));
  const meshVertexBytes = Math.floor(totalBytes * 0.25);
  const meshIndexBytes = Math.floor(totalBytes * 0.1);
  const instanceBytes = Math.floor(totalBytes * 0.25);
  const brickBudget = Math.floor(totalBytes * 0.15);
  const pageBudget = Math.floor(totalBytes * 0.1);
  const textureBudget = Math.max(DEFAULT_TEXTURE_SLOT_BYTES, totalBytes - meshVertexBytes - meshIndexBytes - instanceBytes - brickBudget - pageBudget);
  return {
    totalBytes,
    coarseReserveShare: DEFAULT_COARSE_SHARE,
    maxUploadBytesPerFrame: COPY_BYTES,
    evictionHalfLifeFrames: DEFAULT_EVICTION_HALF_LIFE_FRAMES,
    stalePinFrames: DEFAULT_STALE_PIN_FRAMES,
    leakWindowFrames: DEFAULT_LEAK_WINDOW_FRAMES,
    meshVertexBytes,
    meshIndexBytes,
    instanceBytes,
    brickSlots: Math.max(1, Math.floor(brickBudget / DEFAULT_BRICK_SLOT_BYTES)),
    brickSlotBytes: DEFAULT_BRICK_SLOT_BYTES,
    pageSlots: Math.max(1, Math.floor(pageBudget / DEFAULT_PAGE_SLOT_BYTES)),
    pageSlotBytes: DEFAULT_PAGE_SLOT_BYTES,
    textureSlots: Math.max(1, Math.floor(textureBudget / DEFAULT_TEXTURE_SLOT_BYTES)),
    textureSlotBytes: DEFAULT_TEXTURE_SLOT_BYTES,
  };
}

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

interface InternalEntry extends Mutable<AllocationHandle> {
  readonly fullKey: string;
  readonly remakeMs: number;
  readonly parentFullKey?: string;
  readonly holders: Map<string, number>;
}

interface OwnerTrack {
  bytes: number;
  entries: number;
  lastBytes: number;
  growthFrames: number;
  lastDecreasedFrame: number;
}

interface KindState {
  bytes: number;
  entries: number;
  pinnedEntries: number;
  pinnedBytes: number;
  usedUnits: number;
  evictions: number;
  dedupHits: number;
}

const fullKeyOf = (kind: ResourceKind, key: string) => kind + ':' + key;

function firstHolderOf(holders: ReadonlyMap<string, number>): string | undefined {
  for (const name of holders.keys()) return name;
  return undefined;
}

function toHandle(entry: InternalEntry): AllocationHandle {
  return {
    id: entry.id,
    kind: entry.kind,
    key: entry.key,
    owner: entry.owner,
    bytes: entry.bytes,
    offset: entry.offset,
    units: entry.units,
    secondaryOffset: entry.secondaryOffset,
    secondaryUnits: entry.secondaryUnits,
    refCount: entry.refCount,
    pinned: entry.pinned,
    coarse: entry.coarse,
    ready: entry.ready,
    parentKey: entry.parentKey,
    parentKind: entry.parentKind,
    createdFrame: entry.createdFrame,
    lastUsedFrame: entry.lastUsedFrame,
    pinnedSinceFrame: entry.pinnedSinceFrame,
    generation: entry.generation,
  };
}

function arenaRanges(capacity: number) {
  const ranges = new Ranges();
  ranges.give(ranges.take(capacity), capacity);
  return ranges;
}

export class MemoryLedger {
  private readonly entries = new Map<string, InternalEntry>();
  private readonly childCounts = new Map<string, number>();
  private readonly owners = new Map<string, OwnerTrack>();
  private readonly primaryRanges: Record<ResourceKind, Ranges>;
  private meshIndexRanges: Ranges;
  private readonly kindState: Record<ResourceKind, KindState>;
  private nextId = 1;
  private generation = 1;
  private usedBytes = 0;
  private peakBytes = 0;
  private coarseBytes = 0;
  private pinnedBytes = 0;
  private totalEvictions = 0;
  private totalReclaimedBytes = 0;
  private totalDedupHits = 0;
  private currentFrame = 0;
  private uploadedBytesThisFrame = 0;
  private pendingUploadBytes = 0;
  private pendingUploadItems = 0;
  private readonly evictListeners = new Set<(handle: AllocationHandle) => void>();
  readonly onEvict?: (handle: AllocationHandle) => void;

  constructor(readonly budget: StoreBudget = defaultStoreBudget(), onEvict?: (handle: AllocationHandle) => void) {
    this.onEvict = onEvict;
    this.meshIndexRanges = arenaRanges(budget.meshIndexBytes);
    this.primaryRanges = {
      mesh: arenaRanges(this.capacityUnits('mesh')),
      instance: arenaRanges(this.capacityUnits('instance')),
      brick: arenaRanges(this.capacityUnits('brick')),
      page: arenaRanges(this.capacityUnits('page')),
      texture: arenaRanges(this.capacityUnits('texture')),
    };
    this.kindState = {
      mesh: { bytes: 0, entries: 0, pinnedEntries: 0, pinnedBytes: 0, usedUnits: 0, evictions: 0, dedupHits: 0 },
      instance: { bytes: 0, entries: 0, pinnedEntries: 0, pinnedBytes: 0, usedUnits: 0, evictions: 0, dedupHits: 0 },
      brick: { bytes: 0, entries: 0, pinnedEntries: 0, pinnedBytes: 0, usedUnits: 0, evictions: 0, dedupHits: 0 },
      page: { bytes: 0, entries: 0, pinnedEntries: 0, pinnedBytes: 0, usedUnits: 0, evictions: 0, dedupHits: 0 },
      texture: { bytes: 0, entries: 0, pinnedEntries: 0, pinnedBytes: 0, usedUnits: 0, evictions: 0, dedupHits: 0 },
    };
  }

  get bytes(): number { return this.usedBytes; }
  get size(): number { return this.entries.size; }

  subscribeEvict(listener: (handle: AllocationHandle) => void): () => void {
    this.evictListeners.add(listener);
    return () => { this.evictListeners.delete(listener); };
  }

  end(kind: ResourceKind | 'index'): number {
    return kind === 'index' ? this.meshIndexRanges.end : this.primaryRanges[kind].end;
  }

  readyEnd(kind: ResourceKind | 'index'): number {
    let end = 0;
    for (const entry of this.entries.values()) {
      if (!entry.ready) continue;
      if (kind === entry.kind) end = Math.max(end, entry.offset + entry.units);
      if (kind === 'index' && entry.secondaryUnits) end = Math.max(end, entry.secondaryOffset + entry.secondaryUnits);
    }
    return end;
  }

  capacityUnits(kind: ResourceKind): number {
    switch (kind) {
      case 'mesh': return this.budget.meshVertexBytes;
      case 'instance': return this.budget.instanceBytes;
      case 'brick': return this.budget.brickSlots;
      case 'page': return this.budget.pageSlots;
      case 'texture': return this.budget.textureSlots;
    }
  }

  capacityBytes(kind: ResourceKind): number {
    switch (kind) {
      case 'mesh': return this.budget.meshVertexBytes + this.budget.meshIndexBytes;
      case 'instance': return this.budget.instanceBytes;
      case 'brick': return this.budget.brickSlots * this.budget.brickSlotBytes;
      case 'page': return this.budget.pageSlots * this.budget.pageSlotBytes;
      case 'texture': return this.budget.textureSlots * this.budget.textureSlotBytes;
    }
  }

  has(kind: ResourceKind, key: string): boolean {
    return this.entries.has(fullKeyOf(kind, key));
  }

  isReady(kind: ResourceKind, key: string): boolean {
    return this.entries.get(fullKeyOf(kind, key))?.ready ?? false;
  }

  get(kind: ResourceKind, key: string): AllocationHandle | undefined {
    const entry = this.entries.get(fullKeyOf(kind, key));
    return entry ? toHandle(entry) : undefined;
  }

  claim(spec: AllocationSpec): Result<AllocationHandle, StoreFault> {
    if (!spec.key || !spec.owner) return failed({ kind: 'invalid-request', says: 'Supply a non-empty key and owner.' });
    if (!(spec.bytes > 0) || !Number.isFinite(spec.bytes)) return failed({ kind: 'invalid-request', says: 'Supply positive finite byte size.' });
    if (spec.frame < 0 || !Number.isFinite(spec.frame)) return failed({ kind: 'invalid-request', says: 'Supply a non-negative finite frame.' });
    this.currentFrame = Math.max(this.currentFrame, spec.frame);
    const fullKey = fullKeyOf(spec.kind, spec.key);
    const existing = this.entries.get(fullKey);
    if (existing) {
      existing.refCount++;
      existing.holders.set(spec.owner, (existing.holders.get(spec.owner) ?? 0) + 1);
      existing.lastUsedFrame = spec.frame;
      if (spec.pinned && !existing.pinned) this.setPinned(existing, true, spec.frame);
      this.totalDedupHits++;
      this.kindState[spec.kind].dedupHits++;
      return succeeded(toHandle(existing));
    }

    const units = this.unitsFor(spec);
    const rawSecondary = spec.kind === 'mesh' ? (spec.secondaryUnits ?? spec.secondaryBytes ?? 0) : 0;
    const secondaryUnits = rawSecondary > 0 ? alignWord(rawSecondary) : 0;
    const totalNeededBytes = spec.bytes + (spec.secondaryBytes ?? 0);
    if (units <= 0 || rawSecondary < 0) return failed({ kind: 'invalid-request', says: 'Supply positive allocation units.' });

    if (totalNeededBytes > this.budget.totalBytes) {
      return this.budgetExceeded(spec.kind, spec.key, totalNeededBytes);
    }

    const parentKind = spec.parentKey ? (spec.parentKind ?? spec.kind) : undefined;
    const parentFullKey = spec.parentKey && parentKind ? fullKeyOf(parentKind, spec.parentKey) : undefined;
    const protectedKey = parentFullKey;
    const coarse = spec.coarse ?? false;

    if (!this.makeRoom(spec.kind, totalNeededBytes, units, secondaryUnits, spec.frame, protectedKey, coarse)) {
      return this.budgetExceeded(spec.kind, spec.key, totalNeededBytes);
    }

    const offset = this.primaryRanges[spec.kind].take(units);
    const secondaryOffset = spec.kind === 'mesh' && secondaryUnits > 0 ? this.meshIndexRanges.take(secondaryUnits) : 0;
    const pinned = spec.pinned ?? false;
    const entry: InternalEntry = {
      id: this.nextId++,
      kind: spec.kind,
      key: spec.key,
      fullKey,
      owner: spec.owner,
      bytes: totalNeededBytes,
      offset,
      units,
      secondaryOffset,
      secondaryUnits,
      refCount: 1,
      pinned,
      coarse,
      ready: false,
      remakeMs: Math.max(0.01, spec.remakeMs ?? 1),
      parentFullKey,
      parentKey: spec.parentKey,
      parentKind,
      createdFrame: spec.frame,
      lastUsedFrame: spec.frame,
      pinnedSinceFrame: pinned ? spec.frame : null,
      generation: this.generation++,
      holders: new Map([[spec.owner, 1]]),
    };
    this.entries.set(fullKey, entry);
    this.account(entry, 1, spec.frame);
    return succeeded(toHandle(entry));
  }

  private findEntry(kind: ResourceKind, key: string): Result<InternalEntry, StoreFault> {
    const entry = this.entries.get(fullKeyOf(kind, key));
    return entry ? succeeded(entry) : failed({ kind: 'not-found', resourceKind: kind, key });
  }

  private updateEntry(
    kind: ResourceKind,
    key: string,
    frame: number,
    mutate: (entry: InternalEntry) => void,
  ): Result<AllocationHandle, StoreFault> {
    const found = this.findEntry(kind, key);
    if (!found.ok) return found;
    this.currentFrame = Math.max(this.currentFrame, frame);
    found.value.lastUsedFrame = frame;
    mutate(found.value);
    return succeeded(toHandle(found.value));
  }

  markReady(kind: ResourceKind, key: string, ready = true): Result<AllocationHandle, StoreFault> {
    const found = this.findEntry(kind, key);
    if (!found.ok) return found;
    found.value.ready = ready;
    return succeeded(toHandle(found.value));
  }

  touch(kind: ResourceKind, key: string, frame: number): Result<AllocationHandle, StoreFault> {
    return this.updateEntry(kind, key, frame, () => {});
  }

  pin(kind: ResourceKind, key: string, pinned: boolean, frame: number): Result<AllocationHandle, StoreFault> {
    return this.updateEntry(kind, key, frame, entry => this.setPinned(entry, pinned, frame));
  }

  release(kind: ResourceKind, key: string, frame: number, owner?: string): Result<void, StoreFault> {
    const updated = this.updateEntry(kind, key, frame, entry => {
      if (owner !== undefined) {
        const held = entry.holders.get(owner) ?? 0;
        if (held <= 0) return;
        if (held > 1) entry.holders.set(owner, held - 1);
        else entry.holders.delete(owner);
        if (entry.owner === owner && !entry.holders.has(owner)) {
          const nextOwner = firstHolderOf(entry.holders);
          if (nextOwner !== undefined) this.transferOwner(entry, nextOwner, frame);
        }
      }
      entry.refCount = Math.max(0, entry.refCount - 1);
      if (entry.refCount === 0) {
        entry.holders.clear();
        if (entry.pinned) this.setPinned(entry, false, frame);
      }
    });
    return updated.ok ? succeeded(undefined) : updated;
  }

  drop(kind: ResourceKind, key: string, frame: number): Result<number, StoreFault> {
    const found = this.findEntry(kind, key);
    if (!found.ok) return found;
    this.currentFrame = Math.max(this.currentFrame, frame);
    const freed = found.value.bytes;
    this.removeEntry(found.value, frame, false);
    return succeeded(freed);
  }

  dropOwner(owner: string, frame: number): number {
    this.currentFrame = Math.max(this.currentFrame, frame);
    let freed = 0;
    const list = [...this.entries.values()].filter(e => e.owner === owner || e.holders.has(owner));
    for (const entry of list) {
      const held = entry.holders.get(owner) ?? 0;
      entry.holders.delete(owner);
      entry.refCount = Math.max(0, entry.refCount - held);
      const nextOwner = firstHolderOf(entry.holders);
      if (nextOwner !== undefined) {
        if (entry.owner === owner) this.transferOwner(entry, nextOwner, frame);
        if (entry.refCount === 0 && entry.pinned) this.setPinned(entry, false, frame);
      } else {
        freed += entry.bytes;
        this.removeEntry(entry, frame, false);
      }
    }
    return freed;
  }

  noteUploads(uploadedBytes: number, pendingBytes: number, pendingItems: number, frame: number): void {
    this.currentFrame = Math.max(this.currentFrame, frame);
    this.uploadedBytesThisFrame = uploadedBytes;
    this.pendingUploadBytes = pendingBytes;
    this.pendingUploadItems = pendingItems;
  }

  advanceFrame(frame: number): void {
    this.currentFrame = Math.max(this.currentFrame, frame);
    this.uploadedBytesThisFrame = 0;
    for (const track of this.owners.values()) {
      if (track.bytes > track.lastBytes) {
        track.growthFrames++;
      } else if (track.bytes < track.lastBytes) {
        track.growthFrames = 0;
        track.lastDecreasedFrame = frame;
      }
      track.lastBytes = track.bytes;
    }
  }

  snapshot(frame = this.currentFrame): MemorySnapshot {
    const atFrame = Math.max(frame, this.currentFrame);
    const byKind: KindAccounting[] = RESOURCE_KINDS.map(kind => {
      const st = this.kindState[kind];
      return {
        kind,
        bytes: st.bytes,
        capacityBytes: this.capacityBytes(kind),
        entries: st.entries,
        pinnedEntries: st.pinnedEntries,
        pinnedBytes: st.pinnedBytes,
        usedUnits: st.usedUnits,
        capacityUnits: this.capacityUnits(kind),
        evictions: st.evictions,
        dedupHits: st.dedupHits,
      };
    });

    const ownerMap = new Map<string, {
      bytes: number;
      entries: number;
      pinnedBytes: number;
      pinnedEntries: number;
      byKind: Record<ResourceKind, number>;
      oldestUnusedFrames: number;
    }>();
    const stuck: LeakCandidate[] = [];

    for (const entry of this.entries.values()) {
      let agg = ownerMap.get(entry.owner);
      if (!agg) {
        agg = {
          bytes: 0,
          entries: 0,
          pinnedBytes: 0,
          pinnedEntries: 0,
          byKind: { mesh: 0, instance: 0, brick: 0, page: 0, texture: 0 },
          oldestUnusedFrames: 0,
        };
        ownerMap.set(entry.owner, agg);
      }
      const unusedFrames = Math.max(0, atFrame - entry.lastUsedFrame);
      agg.bytes += entry.bytes;
      agg.entries++;
      agg.byKind[entry.kind] += entry.bytes;
      if (entry.pinned) {
        agg.pinnedBytes += entry.bytes;
        agg.pinnedEntries++;
      }
      if (unusedFrames > agg.oldestUnusedFrames) agg.oldestUnusedFrames = unusedFrames;

      if (entry.pinned && unusedFrames >= this.budget.stalePinFrames) {
        stuck.push({
          reason: 'stale-pin',
          owner: entry.owner,
          kind: entry.kind,
          key: entry.key,
          bytes: entry.bytes,
          ageFrames: unusedFrames,
        });
      } else if (!entry.pinned && entry.refCount > 0 && unusedFrames >= this.budget.stalePinFrames) {
        stuck.push({
          reason: 'orphan-ref',
          owner: entry.owner,
          kind: entry.kind,
          key: entry.key,
          bytes: entry.bytes,
          ageFrames: unusedFrames,
        });
      }
    }

    const owners: OwnerHolding[] = [];
    for (const [owner, agg] of ownerMap) {
      const track = this.owners.get(owner);
      const growthFrames = track?.growthFrames ?? 0;
      owners.push({
        owner,
        bytes: agg.bytes,
        entries: agg.entries,
        pinnedBytes: agg.pinnedBytes,
        pinnedEntries: agg.pinnedEntries,
        byKind: agg.byKind,
        oldestUnusedFrames: agg.oldestUnusedFrames,
        growthFrames,
      });
      if (growthFrames >= this.budget.leakWindowFrames) {
        stuck.push({
          reason: 'unreleased-growth',
          owner,
          bytes: agg.bytes,
          ageFrames: growthFrames,
        });
      }
    }
    owners.sort((a, b) => b.bytes - a.bytes || (a.owner < b.owner ? -1 : 1));
    stuck.sort((a, b) => b.bytes - a.bytes || b.ageFrames - a.ageFrames);

    return {
      frame: atFrame,
      totalBytes: this.usedBytes,
      budgetBytes: this.budget.totalBytes,
      peakBytes: this.peakBytes,
      utilisationShare: this.budget.totalBytes > 0 ? this.usedBytes / this.budget.totalBytes : 0,
      coarseBytes: this.coarseBytes,
      pinnedBytes: this.pinnedBytes,
      entries: this.entries.size,
      evictions: this.totalEvictions,
      reclaimedBytes: this.totalReclaimedBytes,
      dedupHits: this.totalDedupHits,
      uploadedBytesThisFrame: this.uploadedBytesThisFrame,
      pendingUploadBytes: this.pendingUploadBytes,
      pendingUploadItems: this.pendingUploadItems,
      byKind,
      owners,
      stuck,
    };
  }

  clear(): void {
    this.entries.clear();
    this.childCounts.clear();
    this.owners.clear();
    for (const kind of RESOURCE_KINDS) {
      this.primaryRanges[kind] = arenaRanges(this.capacityUnits(kind));
      this.kindState[kind] = { bytes: 0, entries: 0, pinnedEntries: 0, pinnedBytes: 0, usedUnits: 0, evictions: 0, dedupHits: 0 };
    }
    this.meshIndexRanges = arenaRanges(this.budget.meshIndexBytes);
    this.usedBytes = this.coarseBytes = this.pinnedBytes = 0;
    this.uploadedBytesThisFrame = this.pendingUploadBytes = this.pendingUploadItems = 0;
  }

  private unitsFor(spec: AllocationSpec): number {
    const raw = spec.units;
    switch (spec.kind) {
      case 'mesh': return alignWord(raw ?? spec.bytes);
      case 'instance': return alignWord(raw ?? spec.bytes);
      case 'brick': return raw ?? Math.max(1, Math.ceil(spec.bytes / this.budget.brickSlotBytes));
      case 'page': return raw ?? Math.max(1, Math.ceil(spec.bytes / this.budget.pageSlotBytes));
      case 'texture': return raw ?? Math.max(1, Math.ceil(spec.bytes / this.budget.textureSlotBytes));
    }
  }

  private transferOwner(entry: InternalEntry, nextOwner: string, frame: number): void {
    const oldTrack = this.owners.get(entry.owner);
    if (oldTrack) {
      oldTrack.bytes -= entry.bytes;
      oldTrack.entries -= 1;
      if (oldTrack.entries <= 0) this.owners.delete(entry.owner);
    }
    entry.owner = nextOwner;
    let nextTrack = this.owners.get(nextOwner);
    if (!nextTrack) {
      nextTrack = { bytes: 0, entries: 0, lastBytes: 0, growthFrames: 0, lastDecreasedFrame: frame };
      this.owners.set(nextOwner, nextTrack);
    }
    nextTrack.bytes += entry.bytes;
    nextTrack.entries += 1;
  }

  private setPinned(entry: InternalEntry, pinned: boolean, frame: number): void {
    if (entry.pinned === pinned) return;
    const sign = pinned ? 1 : -1;
    entry.pinned = pinned;
    entry.pinnedSinceFrame = pinned ? frame : null;
    this.pinnedBytes += sign * entry.bytes;
    this.kindState[entry.kind].pinnedBytes += sign * entry.bytes;
    this.kindState[entry.kind].pinnedEntries += sign;
  }

  private account(entry: InternalEntry, sign: 1 | -1, frame: number): void {
    this.usedBytes += sign * entry.bytes;
    if (this.usedBytes > this.peakBytes) this.peakBytes = this.usedBytes;
    if (entry.coarse) this.coarseBytes += sign * entry.bytes;
    if (entry.pinned) this.pinnedBytes += sign * entry.bytes;
    const st = this.kindState[entry.kind];
    st.bytes += sign * entry.bytes;
    st.entries += sign;
    st.usedUnits += sign * entry.units;
    if (entry.pinned) {
      st.pinnedBytes += sign * entry.bytes;
      st.pinnedEntries += sign;
    }
    if (entry.parentFullKey) {
      const next = (this.childCounts.get(entry.parentFullKey) ?? 0) + sign;
      if (next > 0) this.childCounts.set(entry.parentFullKey, next);
      else this.childCounts.delete(entry.parentFullKey);
    }
    let track = this.owners.get(entry.owner);
    if (!track && sign > 0) {
      track = { bytes: 0, entries: 0, lastBytes: 0, growthFrames: 0, lastDecreasedFrame: frame };
      this.owners.set(entry.owner, track);
    }
    if (track) {
      track.bytes += sign * entry.bytes;
      track.entries += sign;
      if (track.entries <= 0) this.owners.delete(entry.owner);
    }
  }

  private removeEntry(entry: InternalEntry, frame: number, evicted: boolean): void {
    this.entries.delete(entry.fullKey);
    this.primaryRanges[entry.kind].give(entry.offset, entry.units);
    if (entry.kind === 'mesh' && entry.secondaryUnits > 0) {
      this.meshIndexRanges.give(entry.secondaryOffset, entry.secondaryUnits);
    }
    this.account(entry, -1, frame);
    if (evicted) {
      this.totalEvictions++;
      this.totalReclaimedBytes += entry.bytes;
      this.kindState[entry.kind].evictions++;
      const handle = toHandle(entry);
      this.onEvict?.(handle);
      for (const listener of this.evictListeners) listener(handle);
    }
  }

  private fitsArena(kind: ResourceKind, units: number, secondaryUnits: number): boolean {
    if (!this.primaryRanges[kind].fits(units, this.capacityUnits(kind))) return false;
    if (kind === 'mesh' && secondaryUnits > 0 && !this.meshIndexRanges.fits(secondaryUnits, this.budget.meshIndexBytes)) {
      return false;
    }
    return true;
  }

  private budgetExceeded(resourceKind: ResourceKind, key: string, requestedBytes: number): Result<AllocationHandle, StoreFault> {
    return failed({
      kind: 'budget-exceeded',
      resourceKind,
      key,
      requestedBytes,
      availableBytes: Math.max(0, this.budget.totalBytes - this.usedBytes),
      totalBytes: this.budget.totalBytes,
    });
  }

  private isCoarseReserved(entry: InternalEntry): boolean {
    return entry.coarse && this.coarseBytes - entry.bytes < this.budget.totalBytes * this.budget.coarseReserveShare;
  }

  private makeRoom(
    needKind: ResourceKind,
    needBytes: number,
    needUnits: number,
    needSecondaryUnits: number,
    frame: number,
    protectedKey?: string,
    incomingCoarse = false,
  ): boolean {
    const needsTotal = () => this.usedBytes + needBytes > this.budget.totalBytes;
    const needsArena = () => !this.fitsArena(needKind, needUnits, needSecondaryUnits);
    if (!needsTotal() && !needsArena()) return true;

    const passes = incomingCoarse ? 2 : 1;
    for (let pass = 0; pass < passes; pass++) {
      const allowCoarse = pass === 1;
      while (needsTotal() || needsArena()) {
        const onlyKind = !needsTotal() && needsArena();
        let victim: InternalEntry | undefined;
        let worstScore = Infinity;
        for (const entry of this.entries.values()) {
          if (entry.pinned) continue;
          if (entry.fullKey === protectedKey) continue;
          if (this.childCounts.has(entry.fullKey)) continue;
          if (onlyKind && entry.kind !== needKind) continue;
          if (!allowCoarse && this.isCoarseReserved(entry)) continue;
          // source: src/engine/run/memory/usage.ts expected remake time per byte with exponential decay.
          const age = Math.max(0, frame - entry.lastUsedFrame) / Math.max(1, this.budget.evictionHalfLifeFrames);
          const score = (entry.remakeMs * pow2(-age)) / entry.bytes;
          if (score < worstScore || (score === worstScore && victim && entry.lastUsedFrame < victim.lastUsedFrame)) {
            worstScore = score;
            victim = entry;
          }
        }
        if (!victim) break;
        this.removeEntry(victim, frame, true);
      }
      if (!needsTotal() && !needsArena()) return true;
    }
    return !needsTotal() && !needsArena();
  }
}
