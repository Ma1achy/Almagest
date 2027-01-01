import { readWorkerFaults } from '../../../core/workers/spawn';
import type { JobQueueCounts } from '../../../engine/render/frame/choice';
import type { BareRenderer, MemoryByKind } from '../../../engine/render/frame/render.gpu';
import type { Refusal } from '../../../engine/render/gpu/recovery/faults';
import { readChipMemory } from '../../../engine/render/memory/inspect';
import { existingWork } from '../../../engine/run/jobs/index';
import type { BareSession } from '../../../session/index';
import { usage } from '../../verbs.mjs';
import { sayRefusal } from '../settled';

export interface StatusLightProgress {
  readonly mode: string | null;
  readonly active: boolean;
  readonly settled: boolean;
  readonly waiting: boolean;
  readonly rounds: number;
  readonly stride: number;
  readonly exact: boolean;
  readonly raysSent: number;
  readonly sweepsSent: number;
  readonly pixels: number;
  readonly entries: number;
  readonly entriesLost: number;
  readonly pointsLost: number;
  readonly raySamples: number;
  readonly maxRaySamples: number;
  readonly referenceWm2Sr: number;
  readonly rayMs: number;
  readonly longestMs: number;
  readonly settledMs: number;
  readonly restarts: number;
}

export interface StatusJobs {
  readonly waiting: number;
  readonly running: number;
  readonly requested: number;
  readonly made: number;
  readonly failed: number;
}

export interface StatusBytes {
  readonly chipBytes: number;
  readonly writtenBytes: number;
  readonly allocatedRowBytes: number;
  readonly workerBytes: number;
  readonly pageBytes: number;
  readonly chipLedgerBytes: number | null;
  readonly byKind: MemoryByKind | null;
  readonly byOwner: Readonly<Record<string, number>> | null;
}

export interface StatusSnapshot {
  readonly systems: Readonly<Record<string, number>>;
  readonly systemCount: number;
  readonly totalChosen: number;
  readonly light: StatusLightProgress;
  readonly jobs: StatusJobs;
  readonly bytes: StatusBytes;
  readonly faults: readonly string[];
  readonly pastFaults: readonly string[];
  readonly late: number;
  readonly coming: number;
  readonly leftOut: number;
  readonly frame: number;
  readonly units: Readonly<Record<string, string>>;
}

function jobsFrom(flat: BareRenderer): { readonly jobs: StatusJobs; readonly workerCacheBytes: number } {
  const fromAnswer = flat.answer?.jobs;
  if (fromAnswer) {
    return {
      jobs: {
        waiting: fromAnswer.waiting,
        running: fromAnswer.running,
        requested: fromAnswer.requested,
        made: fromAnswer.made,
        failed: fromAnswer.failed,
      },
      workerCacheBytes: fromAnswer.memoryBytes ?? 0,
    };
  }
  const fromQueue = flat.answer?.queue as (JobQueueCounts & { readonly ahead?: { readonly memory?: { readonly bytes?: number } } }) | undefined;
  if (fromQueue && typeof fromQueue.waiting === 'number' && typeof fromQueue.running === 'number') {
    return {
      jobs: {
        waiting: fromQueue.waiting,
        running: fromQueue.running,
        requested: fromQueue.requested ?? 0,
        made: fromQueue.made ?? 0,
        failed: fromQueue.failed ?? 0,
      },
      workerCacheBytes: fromQueue.ahead?.memory?.bytes ?? 0,
    };
  }
  const live = existingWork()?.status();
  if (live) {
    return {
      jobs: {
        waiting: live.waiting,
        running: live.running,
        requested: live.requested,
        made: live.made,
        failed: live.failed,
      },
      workerCacheBytes: live.ahead.memory?.bytes ?? 0,
    };
  }
  return { jobs: { waiting: 0, running: 0, requested: 0, made: 0, failed: 0 }, workerCacheBytes: 0 };
}

function sumFinite(memory: Readonly<Record<string, number>> | undefined): number {
  if (!memory) return 0;
  let sum = 0;
  for (const bytes of Object.values(memory)) {
    if (Number.isFinite(bytes)) sum += bytes;
  }
  return sum;
}

export interface FrameFaults {
  readonly standing: readonly string[];
  readonly past: readonly string[];
}

export function faultsOf(flat?: Pick<BareRenderer, 'numbers' | 'answer'>, refusal?: Refusal): FrameFaults {
  const standing = new Set<string>();
  if (refusal) standing.add(sayRefusal(refusal));
  if (flat?.numbers.error) for (const line of flat.numbers.error.split('\n')) if (line) standing.add(line);
  for (const line of flat?.answer?.reading.faults ?? []) if (line) standing.add(line);
  const worker = readWorkerFaults();
  for (const line of worker.standing) standing.add(line);
  const past = worker.past.filter(line => !standing.has(line));
  return { standing: [...standing], past };
}

export function bareStatus(flat: BareRenderer, refusal?: Refusal): StatusSnapshot {
  const numbers = flat.numbers;
  const host = flat.host;
  const reading = flat.answer?.reading;
  const chosenEntries = Object.entries(reading?.chosen ?? {}).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const systems = Object.fromEntries(chosenEntries);
  const totalChosen = chosenEntries.reduce((sum, [, count]) => sum + count, 0);
  const { jobs, workerCacheBytes } = jobsFrom(flat);
  const chipLedger = readChipMemory();
  const { standing, past } = faultsOf(flat, refusal);
  return {
    systems,
    systemCount: chosenEntries.length,
    totalChosen,
    light: {
      mode: host.lightMode ?? null,
      active: !!host.lightMode,
      settled: numbers.lightSettled > 0,
      waiting: !!host.lightWaiting,
      rounds: numbers.lightRounds ?? 0,
      stride: numbers.lightStride ?? 1,
      exact: (numbers.lightExact ?? 0) > 0,
      raysSent: numbers.lightRaysSent ?? 0,
      sweepsSent: numbers.lightSweepsSent ?? 0,
      pixels: numbers.lightPixels ?? 0,
      entries: numbers.lightEntries ?? 0,
      entriesLost: numbers.lightEntriesLost ?? 0,
      pointsLost: numbers.lightPointsLost ?? 0,
      raySamples: numbers.raySamples ?? 0,
      maxRaySamples: numbers.maxRaySamples ?? 0,
      referenceWm2Sr: numbers.referenceWm2Sr ?? 0,
      rayMs: numbers.lightRayMs ?? 0,
      longestMs: numbers.lightLongestMs ?? 0,
      settledMs: numbers.lightSettledMs ?? 0,
      restarts: numbers.lightRestarts ?? 0,
    },
    jobs,
    bytes: {
      chipBytes: flat.memoryByKind ? sumFinite(flat.memoryByKind.chip) || (host.bytes ?? 0) : (host.bytes ?? 0),
      writtenBytes: host.stats.written ?? 0,
      allocatedRowBytes: reading?.allocatedRowBytes ?? 0,
      workerBytes: flat.memoryByKind ? sumFinite(flat.memoryByKind.worker) : workerCacheBytes,
      pageBytes: flat.memoryByKind ? sumFinite(flat.memoryByKind.page) : 0,
      chipLedgerBytes: chipLedger ? chipLedger.totalBytes : null,
      byKind: flat.memoryByKind
        ? { worker: { ...flat.memoryByKind.worker }, page: { ...flat.memoryByKind.page }, chip: { ...flat.memoryByKind.chip } }
        : null,
      byOwner: flat.memory ? { ...flat.memory } : null,
    },
    faults: standing,
    pastFaults: past,
    late: numbers.late ?? 0,
    coming: numbers.coming ?? 0,
    leftOut: reading?.leftOut ?? 0,
    frame: host.stats.frame ?? 0,
    units: {
      chipBytes: 'bytes',
      writtenBytes: 'bytes',
      allocatedRowBytes: 'bytes',
      workerBytes: 'bytes',
      pageBytes: 'bytes',
      chipLedgerBytes: 'bytes',
      rayMs: 'ms',
      longestMs: 'ms',
      settledMs: 'ms',
      referenceWm2Sr: 'W/(m^2*sr)',
    },
  };
}

export function statusOf(session: BareSession): StatusSnapshot {
  if (!session.flat) usage('The graphics device is not open yet. Ask again');
  return bareStatus(session.flat, session.gpu.faults.refusal);
}

export function formatStatusLines(current: StatusSnapshot): string[] {
  const systemList = Object.entries(current.systems).map(([name, count]) => `${name} ${count}`).join('   ');
  const lightLine = current.light.active
    ? `Light ${current.light.mode ?? 'plain'} ${current.light.settled ? 'settled' : current.light.waiting ? 'waiting' : 'building'}   rounds ${current.light.rounds}   stride ${current.light.stride}   rays ${current.light.raysSent}   ${current.light.rayMs.toFixed(1)} ms`
    : 'Light off';
  const jobsLine = `Jobs waiting ${current.jobs.waiting}   running ${current.jobs.running}   failed ${current.jobs.failed}   made ${current.jobs.made}`;
  const chipExtra = current.bytes.chipLedgerBytes !== null ? `   ledger ${current.bytes.chipLedgerBytes}` : '';
  const bytesLine = `Bytes chip ${current.bytes.chipBytes}${chipExtra}   workers ${current.bytes.workerBytes}   rows ${current.bytes.allocatedRowBytes}`;
  const faultsLine = current.faults.length
    ? `Faults (${current.faults.length}) ${current.faults.slice(0, 3).join('; ')}`
    : 'Faults none';
  const pastLine = current.pastFaults.length
    ? `Past faults (${current.pastFaults.length}) ${current.pastFaults.slice(0, 3).join('; ')}`
    : undefined;
  return [
    current.systemCount ? `Systems (${current.systemCount}) ${systemList}` : 'Systems none',
    lightLine,
    jobsLine,
    bytesLine,
    faultsLine,
    ...pastLine ? [pastLine] : [],
  ];
}
