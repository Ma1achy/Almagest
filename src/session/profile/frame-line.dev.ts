import { failed, succeeded, type Result } from '../../core/result';
import { AFTER, BEFORE, frameRing, type FrameRow } from '../../engine/run/profile/frame-ring.dev';
import { linesOf } from '../../engine/run/profile/line.dev';
import { causeOf, costOf } from '../../engine/run/profile/spike-cause.dev';
import { spanLog } from '../../engine/run/profile/span-log.dev';
import { traceOf } from '../../engine/run/profile/trace-file.dev';
import type { VerbFault } from '../plug/contract';

const refused = (say: string): Result<never, VerbFault> => failed({ kind: 'usage', say });
const round = (ms: number) => Math.round(ms * 1000) / 1000;

function rowsFor(frame: number | undefined): FrameRow[] {
  const rows = frameRing.rows();
  if (frame !== undefined) {
    const spike = frameRing.spikes.find(k => k.frame === frame);
    const at = rows.findIndex(r => r.frame === frame);
    return spike?.rows ?? (at < 0 ? [] : rows.slice(Math.max(0, at - BEFORE), at + 1 + AFTER));
  }
  const replied = rows.flatMap((r, i) => r.answerMs > 0 ? [i] : []), answered = replied.at(-1) ?? -1, before = replied.at(-2) ?? -1;
  return answered < 0 ? rows.slice(-1) : rows.slice(Math.max(before + 1, answered - BEFORE), answered + 1);
}

export function frameLine([action, at]: readonly string[]): Result<object, VerbFault> {
  if (action !== 'frame') return refused('profile ' + (action ?? '') + ' is taken by the tool: node tools/cli/almagest.mjs profile ' + (action ?? 'cpu'));
  const rows = rowsFor(at === undefined ? undefined : Number(at));
  if (!rows.length) return refused(at === undefined ? 'No frame has been made yet. Ask again' : 'No frame ' + at + ' is kept. Run spikes for those that are');
  const lanes = linesOf(rows, spanLog.since(0).spans), worst = rows.reduce((a, b) => costOf(b) > costOf(a) ? b : a);
  return succeeded({
    summary: `${rows.length} frames, the dearest is ${worst.frame} with ${round(costOf(worst))} ms, ${causeOf(worst, '')}`,
    chip: rows.some(r => r.chipMs) ? 'timestamp query, the browser rounds it' : 'not measured: no timestamp-query here, or its answer has not come',
    lanes: lanes.map(l => {
      const longest = l.spans.reduce((a, b) => b.ms > a.ms ? b : a);
      return { lane: l.name, spans: l.spans.length, ms: round(l.spans.reduce((n, k) => n + k.ms, 0)), longest: longest.name, longestMs: round(longest.ms) };
    }),
    trace: traceOf(lanes),
  });
}
