import { profileMs } from '../../../core/tape/profile';
import { attemptAsync, succeeded } from '../../../core/result';
import { chipTimes } from '../../../engine/render/debug-picture/time.gpu';
import { COLUMNS, frameRing } from '../../../engine/run/profile/frame-ring.dev';
import { spanLog } from '../../../engine/run/profile/span-log.dev';
import { unusable, type Answer } from '../../../session/agent-tools/answer';
import type { PageAsk } from '../../../ui/page/verbs.dev';
import { arrivals } from './arrivals.dev';
import { measureHeap } from './memory/heap.dev';
import { frameReports } from './late.dev';
import { observations, type Observation } from './observations.dev';
import { round } from './stats.dev';
import { observeTransfers } from './memory/transfers.gpu';

export async function watch({ session, request: { live, flags } }: PageAsk): Answer {
  const { flat, gpu: { lease } } = session;
  if (!live || !flat || !lease || session.held || !session.ready) return unusable('Start the picture with run before watching');
  if (frameReports.observed) return unusable('Finish the current watch before starting another');
  const overMs = Number(flags.over ?? frameRing.overMs), seconds = Number(flags.seconds ?? 5);
  if (!Number.isFinite(overMs) || overMs < 0) return unusable('Give --over a non-negative number of milliseconds');
  if (flags.n && flags.seconds) return unusable('Choose --seconds or --n frames');
  const fields = flags.fields?.split(',').map(key => key.trim());
  const available = [...COLUMNS, 'drew', 'costMs', 'intervalMs', 'heapChangeBytes', 'allocatedHeapBytes', 'reclaimedHeapBytes'];
  if (fields?.some(key => !available.includes(key))) return unusable('Choose --fields from ' + available.join(', '));
  const start = profileMs(), observed = observeTransfers(lease.device);
  if (!observed.ok) return unusable('Could not observe device transfers. ' + String(observed.error.cause));
  const transfers = observed.value, worker = flat.start(), receive = worker.onmessage;
  const samples: Observation[] = [], stamps = new Map<number, number>(), previous = chipTimes.onChipTime;
  const frameCount = flags.n ? Number(flags.n) : Infinity;
  const durationMs = flags.n ? Infinity : seconds * 1000;
  let tiles: string[] = [], callbackMs = 0, seen = spanLog.count, previousMs = start;
  let finishHeap: ReturnType<typeof measureHeap> | undefined;
  const record = async (): Answer => {
    try {
      worker.onmessage = event => {
        const begin = profileMs();
        arrivals(event.data, tiles);
        callbackMs += profileMs() - begin;
        receive?.call(worker, event);
      };
      chipTimes.onChipTime = (frame, ms) => {
        previous?.(frame, ms);
        const begin = profileMs();
        stamps.set(frame, ms);
        callbackMs += profileMs() - begin;
      };
      frameReports.observed = (number, drew) => {
        if (samples.length >= frameCount) return;
        const begin = profileMs(), memory = finishHeap!();
        finishHeap = undefined;
        const row = frameRing.row(number), { spans, seen: next } = spanLog.since(seen);
        samples.push({ row, drew, intervalMs: row.atMs - previousMs, ...memory, transfers: transfers.take(),
          arrivals: tiles, spans, missingSpans: next - seen - spans.length });
        tiles = [];
        previousMs = row.atMs;
        seen = next;
        if (samples.length < frameCount) finishHeap = measureHeap(live);
        callbackMs += profileMs() - begin;
      };
      finishHeap = measureHeap(live);
      const began = previousMs = profileMs();
      const setupMs = began - start;
      let loopMs = 0;
      do {
        const before = profileMs(), turn = live.turn();
        loopMs += profileMs() - before;
        await turn;
        const check = profileMs();
        if (!session.ready || !lease.active || session.held || live.failure()) return unusable(live.failure() || 'The picture stopped during watch');
        loopMs += profileMs() - check;
      } while (samples.length < frameCount && profileMs() - began < durationMs);
      const elapsedMs = profileMs() - began;
      frameReports.observed = undefined;
      if (!samples.length) return unusable('No frames were recorded. Keep the page visible and give --seconds a longer duration');
      await flat.host.time?.pending;
      const after = profileMs();
      const result = observations(samples, overMs, stamps, fields);
      const unavailable = ['exact page blocking time'];
      if (result.summary.missingStamps) unavailable.push('some or all chip times');
      if (samples.every(s => s.allocatedHeapBytes === null)) unavailable.push('gross heap allocation and collection bytes');
      if (samples.every(s => s.heapChangeBytes === null)) unavailable.push('heap change');
      const types = typeof PerformanceObserver === 'function' ? PerformanceObserver.supportedEntryTypes : [];
      if (!types.includes('gc')) unavailable.push('collection duration');
      if (!types.includes('longtask')) unavailable.push('long tasks');
      for (const { values, detail } of result.rows) {
        for (const [type, key] of [['gc', 'collectionMs'], ['longtask', 'longTaskMs']] as const) {
          if (!types.includes(type) && key in values) values[key] = null;
        }
        if (detail) {
          if (!types.includes('gc')) detail.waits.collectionMs = null;
          if (!types.includes('longtask')) detail.waits.pageLongTaskMs = null;
        }
      }
      const units = Object.fromEntries(available.map(key => [key, key.endsWith('Ms') ? 'ms' : key.endsWith('Bytes') ? 'bytes' : 'count']));
      const reportMs = profileMs() - after;
      const activeMs = callbackMs + transfers.costMs + loopMs, perFrameMs = activeMs / samples.length;
      const overhead = { setupMs, activeMs, perFrameMs, reportMs, transferLogMs: transfers.costMs, callbackMs, loopMs };
      result.lines.push('Watch took ' + round(perFrameMs) + ' ms/frame plus ' + round(setupMs + reportMs) + ' ms setup and analysis',
        'Not told by this browser: ' + unavailable.join(', '));
      return succeeded({ ...result, units, unavailable, overhead, summary: { ...result.summary, elapsedMs, perFrameMs },
        note: 'A page frame can reuse a picture. Cost is the longer of the interval and the slowest observed stage. Replies can start before watch. Costs can overlap. Causes are estimates. Heap change is net. Twin allocation estimates include workers and watch.' });
    } finally {
      frameReports.observed = undefined;
      chipTimes.onChipTime = previous;
      worker.onmessage = receive;
      transfers.stop();
      finishHeap?.();
    }
  };
  const result = await attemptAsync(record, cause => ({ kind: 'usage', say: 'Watch failed. ' + String(cause) } as const));
  return result.ok ? result.value : result;
}
