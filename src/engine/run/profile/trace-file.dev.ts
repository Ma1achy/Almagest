import type { Lane } from './line.dev';

// source: Trace Event Format (Google), "JSON Object Format", "Complete Events" (ph X, ts and dur in microseconds) and "Metadata Events" (thread_name)
export function traceOf(lanes: readonly Lane[]) {
  const events: object[] = [];
  lanes.forEach((lane, i) => {
    events.push({ name: 'thread_name', ph: 'M', pid: 1, tid: i + 1, args: { name: lane.name } });
    for (const s of lane.spans) events.push({ name: s.name, cat: 'almagest', ph: 'X', pid: 1, tid: i + 1, ts: Math.round(s.startMs * 1000), dur: Math.round(s.ms * 1000),
      ...s.about && { args: { about: s.about } } });
  });
  return { traceEvents: events, displayTimeUnit: 'ms' };
}
