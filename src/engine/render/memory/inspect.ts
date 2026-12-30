import { failed, succeeded, type Result } from '../../../core/result';
import type { AnswerFault } from '../../../universe/address/faces';
import { defaultStoreBudget, MemoryLedger } from './ledger';
import type { MemorySnapshot } from './types';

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
}

let activeReader: LiveMemoryReader | undefined;

export function attachMemoryReader(reader: LiveMemoryReader | undefined): void {
  activeReader = reader;
}

export function readChipMemory(): MemorySnapshot | undefined {
  return activeReader?.snapshot();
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

export function answerChipMemory(ask: MemoryVerbAsk, reader: LiveMemoryReader | undefined = activeReader): Result<unknown, MemoryVerbFault> {
  const action = ask.args[0] ?? 'status';
  if (!['status', 'owners', 'leaks', 'why', 'budget'].includes(action)) {
    return failed({ kind: 'usage', say: 'Use chip-memory [status|owners|leaks|why|budget].' });
  }
  const live = reader?.snapshot();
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
  return succeeded({ attached: true, ...live, units });
}

export function checkChipMemory(reader: LiveMemoryReader | undefined = activeReader): MemoryDoctorLine {
  const live = reader?.snapshot();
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
