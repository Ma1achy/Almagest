import { failed, succeeded, type Result } from '../../../core/result';
import type { AnswerFault } from '../../../universe/address/faces';
import { defaultStoreBudget, MemoryLedger } from './ledger';
import { RESOURCE_KINDS, type KindAccounting, type LeakCandidate, type MemorySnapshot, type OwnerHolding, type ResourceKind } from './types';

export type MemoryVerbFault = AnswerFault | { readonly kind: 'usage'; readonly say: string };

export interface MemoryVerbAsk {
  readonly args: readonly string[];
  readonly live?: { readonly numbers: () => Readonly<Record<string, number>> };
}

export interface MemoryDoctorLine {
  readonly of: string;
  readonly state: 'healthy' | 'late' | 'fails';
  readonly says: string;
  readonly next?: string;
}

export interface LiveMemoryReader {
  snapshot(): MemorySnapshot;
  allocations?(): object;
}

const activeReaders = new Set<LiveMemoryReader>();

export function attachMemoryReader(reader: LiveMemoryReader | undefined): void {
  if (!reader) {
    activeReaders.clear();
    return;
  }
  activeReaders.add(reader);
}

export function detachMemoryReader(reader: LiveMemoryReader): void {
  activeReaders.delete(reader);
}

function mergeSnapshots(snapshots: readonly MemorySnapshot[]): MemorySnapshot {
  const byKind = new Map<ResourceKind, {
    bytes: number; capacityBytes: number; entries: number; pinnedEntries: number; pinnedBytes: number;
    usedUnits: number; capacityUnits: number; evictions: number; dedupHits: number;
  }>();
  for (const kind of RESOURCE_KINDS) {
    byKind.set(kind, { bytes: 0, capacityBytes: 0, entries: 0, pinnedEntries: 0, pinnedBytes: 0, usedUnits: 0, capacityUnits: 0, evictions: 0, dedupHits: 0 });
  }
  const owners = new Map<string, {
    bytes: number; entries: number; pinnedBytes: number; pinnedEntries: number;
    byKind: Record<ResourceKind, number>; oldestUnusedFrames: number; growthFrames: number;
  }>();
  const stuck: LeakCandidate[] = [];
  let frame = 0, totalBytes = 0, budgetBytes = 0, peakBytes = 0, coarseBytes = 0, pinnedBytes = 0;
  let entries = 0, evictions = 0, reclaimedBytes = 0, dedupHits = 0;
  let uploadedBytesThisFrame = 0, pendingUploadBytes = 0, pendingUploadItems = 0;
  for (const snap of snapshots) {
    if (snap.frame > frame) frame = snap.frame;
    totalBytes += snap.totalBytes;
    budgetBytes += snap.budgetBytes;
    peakBytes += snap.peakBytes;
    coarseBytes += snap.coarseBytes;
    pinnedBytes += snap.pinnedBytes;
    entries += snap.entries;
    evictions += snap.evictions;
    reclaimedBytes += snap.reclaimedBytes;
    dedupHits += snap.dedupHits;
    uploadedBytesThisFrame += snap.uploadedBytesThisFrame;
    pendingUploadBytes += snap.pendingUploadBytes;
    pendingUploadItems += snap.pendingUploadItems;
    for (const row of snap.byKind) {
      const target = byKind.get(row.kind)!;
      target.bytes += row.bytes;
      target.capacityBytes += row.capacityBytes;
      target.entries += row.entries;
      target.pinnedEntries += row.pinnedEntries;
      target.pinnedBytes += row.pinnedBytes;
      target.usedUnits += row.usedUnits;
      target.capacityUnits += row.capacityUnits;
      target.evictions += row.evictions;
      target.dedupHits += row.dedupHits;
    }
    for (const owner of snap.owners) {
      let row = owners.get(owner.owner);
      if (!row) {
        row = {
          bytes: 0, entries: 0, pinnedBytes: 0, pinnedEntries: 0,
          byKind: { mesh: 0, instance: 0, brick: 0, page: 0, texture: 0 },
          oldestUnusedFrames: 0, growthFrames: 0,
        };
        owners.set(owner.owner, row);
      }
      row.bytes += owner.bytes;
      row.entries += owner.entries;
      row.pinnedBytes += owner.pinnedBytes;
      row.pinnedEntries += owner.pinnedEntries;
      for (const kind of RESOURCE_KINDS) row.byKind[kind] += owner.byKind[kind];
      if (owner.oldestUnusedFrames > row.oldestUnusedFrames) row.oldestUnusedFrames = owner.oldestUnusedFrames;
      if (owner.growthFrames > row.growthFrames) row.growthFrames = owner.growthFrames;
    }
    stuck.push(...snap.stuck);
  }
  const mergedKinds: KindAccounting[] = RESOURCE_KINDS.map(kind => ({ kind, ...byKind.get(kind)! }));
  const mergedOwners: OwnerHolding[] = [...owners.entries()]
    .map(([owner, row]) => ({ owner, ...row }))
    .sort((a, b) => b.bytes - a.bytes || (a.owner < b.owner ? -1 : a.owner > b.owner ? 1 : 0));
  return {
    frame, totalBytes, budgetBytes, peakBytes,
    utilisationShare: budgetBytes > 0 ? totalBytes / budgetBytes : 0,
    coarseBytes, pinnedBytes, entries, evictions, reclaimedBytes, dedupHits,
    uploadedBytesThisFrame, pendingUploadBytes, pendingUploadItems,
    byKind: mergedKinds, owners: mergedOwners, stuck,
  };
}

export function readChipMemory(): MemorySnapshot | undefined {
  if (!activeReaders.size) return undefined;
  const snapshots = [...activeReaders].map(reader => reader.snapshot());
  return snapshots.length === 1 ? snapshots[0] : mergeSnapshots(snapshots);
}

export function evaluateBudgetReport(): {
  readonly budget: ReturnType<typeof defaultStoreBudget>;
  readonly units: Readonly<Record<string, string>>;
} {
  return {
    budget: defaultStoreBudget(),
    units: {
      totalBytes: 'bytes',
      maxUploadBytesPerFrame: 'bytes/frame',
      coarseReserveShare: 'share',
      evictionHalfLifeFrames: 'frames',
      stalePinFrames: 'frames',
      leakWindowFrames: 'frames',
    },
  };
}

export function answerChipMemory(ask: MemoryVerbAsk, reader?: LiveMemoryReader): Result<unknown, MemoryVerbFault> {
  const action = ask.args[0] ?? 'status';
  if (!['status', 'owners', 'leaks', 'why', 'budget'].includes(action)) {
    return failed({ kind: 'usage', say: 'Use chip-memory [status|owners|leaks|why|budget].' });
  }
  const live = reader ? reader.snapshot() : readChipMemory();
  if (action === 'budget') {
    return succeeded(evaluateBudgetReport());
  }
  if (!live) {
    const plan = evaluateBudgetReport();
    if (action === 'why' || action === 'status') {
      const sample = new MemoryLedger(plan.budget).snapshot(0);
      return succeeded({
        attached: false,
        note: 'No live GPU store is open in this process; showing the unified budget plan.',
        ...plan,
        snapshot: sample,
      });
    }
    return failed({ kind: 'part-not-in-yet', what: 'live GPU chip memory store' });
  }
  const units = {
    totalBytes: 'bytes',
    budgetBytes: 'bytes',
    peakBytes: 'bytes',
    utilisationShare: 'share',
    ageFrames: 'frames',
  };
  if (action === 'owners') {
    return succeeded({ frame: live.frame, totalBytes: live.totalBytes, budgetBytes: live.budgetBytes, owners: live.owners, units });
  }
  if (action === 'leaks') {
    return succeeded({ frame: live.frame, stuckCount: live.stuck.length, stuck: live.stuck, units });
  }
  return succeeded({ attached: true, ...live, units, ...action === 'status' && reader?.allocations?.() });
}

export function checkChipMemory(reader?: LiveMemoryReader): MemoryDoctorLine {
  const live = reader ? reader.snapshot() : readChipMemory();
  if (!live) {
    const { budget } = evaluateBudgetReport();
    return {
      of: 'chip-memory',
      state: 'healthy',
      says: `Unified GPU store budget ${budget.totalBytes} bytes across 5 kinds; no live store attached yet`,
      next: 'chip-memory budget',
    };
  }
  if (live.totalBytes > live.budgetBytes) {
    return {
      of: 'chip-memory',
      state: 'fails',
      says: `Held ${live.totalBytes} bytes exceeds budget ${live.budgetBytes} bytes`,
      next: 'chip-memory owners',
    };
  }
  if (live.stuck.length > 0) {
    return {
      of: 'chip-memory',
      state: 'fails',
      says: `${live.stuck.length} allocations never let go (${live.stuck[0]!.owner}: ${live.stuck[0]!.reason})`,
      next: 'chip-memory leaks',
    };
  }
  return {
    of: 'chip-memory',
    state: 'healthy',
    says: `${live.totalBytes} / ${live.budgetBytes} bytes across ${live.entries} entries, ${live.owners.length} owners, 0 leaks`,
    next: 'chip-memory status',
  };
}

export function shareField(
  id: string,
  name: string,
  finest: string,
  cost: string,
  source: string,
  sample: () => number,
) {
  return {
    id,
    name,
    unit: 'share',
    scale: 'things' as const,
    family: 'generation' as const,
    range: [0, 1] as readonly [number, number],
    colour: 'linear' as const,
    shape: 'body' as const,
    finest,
    cost,
    state: 'used' as const,
    source,
    reads: [] as readonly string[],
    sample,
  };
}

export const chipMemoryField = shareField(
  'things.chip-memory',
  'Chip store utilisation',
  'live store',
  'one ledger read',
  'Unified GPU memory ledger across meshes, instances, bricks, pages and textures',
  () => readChipMemory()?.utilisationShare ?? 0,
);
