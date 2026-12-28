import type { FrameRow } from '../../../engine/run/profile/frame-ring.dev';
import { causeOf, costOf } from '../../../engine/run/profile/spike-cause.dev';
import type { Span } from '../../../engine/run/profile/span-log.dev';
import type { Transfer } from './memory/transfers.gpu';
import { round } from './stats.dev';

export interface Observation {
  row: FrameRow;
  drew: boolean;
  intervalMs: number;
  allocatedHeapBytes: number | null;
  reclaimedHeapBytes: number | null;
  heapChangeBytes: number | null;
  transfers: Transfer[];
  arrivals: string[];
  spans: Span[];
  missingSpans: number;
}

export function observations(samples: Observation[], overMs: number, stamps: Map<number, number>, fields?: string[]) {
  const causes = new Map<string, { cause: string; count: number; totalMs: number; worstMs: number }>();
  const repeated = new Map<string, { operation: string; name: string; count: number; frames: number; last: number }>();
  let pictures = 0, late = 0, totalMs = 0, worstMs = 0, missingSpans = 0, missingStamps = 0;
  const rows = samples.map((sample, index) => {
    const { row, transfers, arrivals, spans, intervalMs, allocatedHeapBytes, heapChangeBytes, reclaimedHeapBytes } = sample;
    const chipMs = sample.drew ? stamps.get(row.frame) : undefined;
    if (sample.drew) pictures++;
    if (sample.drew && chipMs === undefined) missingStamps++;
    if (chipMs !== undefined) row.chipMs = chipMs;
    missingSpans += sample.missingSpans;
    for (const { operation, name } of transfers) {
      const key = operation + ' ' + name;
      const times = repeated.get(key) ?? { operation, name, count: 0, frames: 0, last: -1 };
      times.count++;
      if (times.last !== index) times.frames++;
      times.last = index;
      repeated.set(key, times);
    }
    const workMs = costOf(row), costMs = Math.max(intervalMs, workMs);
    const values: Record<string, number | null> = { ...row, drew: Number(sample.drew), chipMs: chipMs ?? null, intervalMs, costMs, allocatedHeapBytes, heapChangeBytes, reclaimedHeapBytes };
    const selected = fields ? Object.fromEntries(fields.map(key => [key, values[key]!])) : values;
    if (costMs <= overMs) return { index, values: selected };
    const jobs = spans.filter(s => s.lane.startsWith('maker ')).sort((a, b) => b.ms - a.ms);
    const pipelines = spans.filter(s => s.lane === 'compiling');
    const cause = workMs < costMs / 2 ? row.waitedChip ? 'waiting on the chip' : 'between frames, cause unknown' : causeOf(row, jobs[0]?.name ?? '');
    const tally = causes.get(cause) ?? { cause, count: 0, totalMs: 0, worstMs: 0 };
    tally.count++;
    tally.totalMs += costMs;
    tally.worstMs = Math.max(tally.worstMs, costMs);
    causes.set(cause, tally);
    late++;
    totalMs += costMs;
    worstMs = Math.max(worstMs, costMs);
    const waits = { chipBackpressure: !!row.waitedChip, replyMs: row.answerMs, outsideWorkerMs: Math.max(0, row.answerMs - row.workerMs),
      pageLongTaskMs: row.longTaskMs as number | null, collectionMs: row.collectionMs as number | null };
    return { index, values: selected, detail: { drew: sample.drew, frame: row.frame, atMs: row.atMs, costMs, cause, jobs, pipelines, transfers, arrivals,
      waits, heapChangeBytes, allocatedHeapBytes, reclaimedHeapBytes, missingSpans: sample.missingSpans } };
  });
  const common = [...causes.values()].sort((a, b) => b.count - a.count || b.totalMs - a.totalMs).slice(0, 3);
  const recurring = [...repeated.values()].filter(t => t.frames > 1).map(({ last, ...t }) => t);
  const paceMs = samples.map(s => s.intervalMs).sort((a, b) => a - b)[samples.length >> 1] ?? 0;
  const lines = [late + ' of ' + rows.length + ' page frames over ' + overMs + ' ms (' + pictures + ' pictures), summed costs ' + round(totalMs) + ' ms, worst ' + round(worstMs) + ' ms',
    ...common.map(c => c.cause + ' in ' + c.count + ' frames, ' + round(c.totalMs) + ' ms'),
    ...recurring.filter(t => t.frames === rows.length && t.operation.startsWith('made')).map(t => t.operation + ' ' + t.name + ' every frame'),
    ...overMs < paceMs ? ['The limit of ' + overMs + ' ms lies under the usual ' + round(paceMs) + ' ms from picture to picture. Give a larger --over to find late frames'] : []];
  const summary = { paceMs, frames: rows.length, pictures, late, share: late / rows.length, totalMs, worstMs, missingSpans, missingStamps };
  return { kind: 'metrics', source: 'page frames', overMs, summary, causes: common, recurring, rows, lines };
}
