import type { FrameRow } from './frame-ring.dev';
import type { Span } from './span-log.dev';

export interface Lane { name: string; spans: { name: string; startMs: number; ms: number; about?: string }[] }

export function linesOf(rows: readonly FrameRow[], spans: readonly Span[]): Lane[] {
  const lanes = new Map<string, Lane>();
  const put = (lane: string, name: string, startMs: number, ms: number, about?: string) => {
    if (!(ms > 0)) return;
    let held = lanes.get(lane);
    if (!held) lanes.set(lane, held = { name: lane, spans: [] });
    held.spans.push({ name, startMs, ms, ...about && { about } });
  };
  for (const row of rows) {
    const began = row.atMs - row.pageMs;
    put('page', 'frame ' + row.frame, began, row.pageMs);
    let next = began;
    for (const part of ['advance', 'prepare', 'receive', 'choose', 'view', 'upload', 'submit'] as const) {
      const ms = row[`${part}Ms`];
      put('page parts', part, next, ms, 'laid in the order the code runs');
      next += Math.max(0, ms);
    }
    if (row.writtenBytes) put('uploads', row.writtenBytes + ' bytes', next - row.submitMs - row.uploadMs, row.uploadMs, 'rows written to the chip');
    if (row.workerMs && row.answerMs) {
      const workerAt = row.answeredAtMs - row.workerMs;
      put('waiting', 'for the worker', row.answeredAtMs - row.answerMs, row.answerMs - row.workerMs);
      put('address worker', 'answer', workerAt, row.workerMs, 'placed to end where the reply arrived');
      let from = workerAt;
      for (const part of ['ask', 'pick', 'make'] as const) {
        put('address worker parts', part === 'pick' ? 'choose' : part, from, row[`${part}Ms`], 'laid in order');
        from += Math.max(0, row[`${part}Ms`]);
      }
    }
    put('chip', 'frame ' + row.frame, row.atMs, row.chipMs, 'measured by timestamp query; its start on this line is not');
  }
  if (rows.length) {
    const first = Math.min(...rows.map(r => Math.min(r.atMs - r.pageMs, r.answerMs ? r.answeredAtMs - r.answerMs : Infinity)));
    const last = Math.max(...rows.map(r => r.atMs + r.chipMs));
    for (const s of spans) if (s.startMs + s.ms >= first && s.startMs <= last) put(s.lane, s.name, s.startMs, s.ms);
  }
  return [...lanes.values()];
}
