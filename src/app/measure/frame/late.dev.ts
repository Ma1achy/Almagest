import { chipTimes } from '../../../engine/render/debug-picture/time.gpu';
import { shaders } from '../../../engine/render/gpu/pipelines.gpu';
import { frameRing, type Column } from '../../../engine/run/profile/frame-ring.dev';
import { spanLog } from '../../../engine/run/profile/span-log.dev';
import type { BareSession } from '../../../session/index';

// source: W3C Long Tasks API (longtask, Chrome) and Node's perf_hooks (gc): what this thread can see of itself
const SEEN = { longtask: ['long tasks', 'longTaskMs'], gc: ['collection', 'collectionMs'] } as const;

export const frameReports: { observed?(row: number, drew: boolean): void } = {};

export function watchFrames(session: BareSession) {
  const since = { replies: 0, frame: 0, compiled: 0, spans: 0, atMs: 0, heap: 0, wanted: false, waited: false };
  const stalled = { longTaskMs: 0, collectionMs: 0 };
  const types = typeof PerformanceObserver === 'function' ? PerformanceObserver.supportedEntryTypes : [];
  for (const type of Object.keys(SEEN) as (keyof typeof SEEN)[]) if (types.includes(type)) {
    const [lane, column] = SEEN[type];
    new PerformanceObserver(list => {
      for (const e of list.getEntries()) {
        stalled[column] += e.duration;
        spanLog.note({ lane, name: e.name, startMs: e.startTime, ms: e.duration });
      }
    }).observe({ type });
  }
  chipTimes.onChipTime = (frame, ms) => { frameRing.chip(frame, ms); };
  const compiling = new Map<string, number>();
  shaders.onShaderProgress = (label, made) => {
    if (!made) { compiling.set(label, performance.now()); return; }
    const began = compiling.get(label);
    if (began !== undefined) spanLog.note({ lane: 'compiling', name: label, startMs: began, ms: performance.now() - began });
    compiling.delete(label);
  };

  return (made: boolean) => {
    const flat = session.flat;
    if (!flat) return;
    const { numbers, host: { stats } } = flat;
    if (!made) { since.waited ||= session.wantsFrame() && flat.saturated; return; }
    const atMs = performance.now(), row = frameRing.open(), set = (column: Column, value: number) => { frameRing.set(row, column, value); };
    const drew = stats.frame !== since.frame, answered = numbers.replies !== since.replies;
    set('frame', stats.frame);
    set('atMs', atMs);
    set('gapMs', since.wanted ? atMs - since.atMs : 0);
    for (const name of ['pageMs', 'advanceMs', 'prepareMs', 'chooseMs', 'receiveMs'] as const) set(name, numbers[name]);
    if (drew) {
      set('viewMs', stats.viewMs);
      set('submitMs', stats.submitMs);
      set('writtenBytes', stats.written);
      if (stats.written) set('uploadMs', stats.uploadMs);
    }
    if (answered) {
      set('answeredAtMs', numbers.answeredAtMs);
      set('answerMs', numbers.answerMs);
      set('workerMs', numbers.workerMs);
      const ms = flat.answer?.reading.ms;
      if (ms) { set('askMs', ms.ask); set('pickMs', ms.choose); set('makeMs', ms.make); }
    }
    set('compiling', shaders.asked - shaders.made);
    set('compiled', shaders.made - since.compiled);
    set('longTaskMs', stalled.longTaskMs);
    set('collectionMs', stalled.collectionMs);
    // source: Chrome's performance.memory, not in any standard; absent elsewhere
    const heap = (performance as { memory?: { usedJSHeapSize: number } }).memory?.usedJSHeapSize ?? 0;
    set('heapFellBytes', Math.max(0, since.heap - heap));
    const noted = spanLog.count === since.spans ? undefined : spanLog.since(since.spans);
    let jobs = 0, jobsMs = 0, longestMs = 0, longest = '';
    for (const span of noted?.spans ?? []) if (span.lane.startsWith('maker ')) {
      jobs++;
      jobsMs += span.ms;
      if (span.ms > longestMs) { longestMs = span.ms; longest = span.name; }
    }
    set('jobs', jobs);
    set('jobsMs', jobsMs);
    set('longestJobMs', longestMs);
    frameRing.name(row, longest);
    set('late', numbers.late);
    set('waitedChip', Number(since.waited));

    since.replies = numbers.replies;
    since.frame = stats.frame;
    since.compiled = shaders.made;
    since.spans = spanLog.count;
    since.atMs = atMs;
    since.heap = heap;
    since.wanted = numbers.late > 0;
    since.waited = false;
    stalled.longTaskMs = stalled.collectionMs = 0;
    frameReports.observed?.(row, drew);
  };
}
