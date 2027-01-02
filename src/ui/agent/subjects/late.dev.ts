import { failed, succeeded, type Result } from '../../../core/result';
import { frameRing, type FrameRow } from '../../../engine/run/profile/frame-ring.dev';
import { KEPT_SPANS, spanLog, type Span } from '../../../engine/run/profile/span-log.dev';
import type { VerbFault } from '../../../session/plug/contract';
import type { InspectionAsk } from '../../inspect/inspection.dev';
import { QuestionLog, questionLogs, type QuestionTime } from './question-log.dev';

// source: the 16 ms page-thread budget in the joining-tools job
const OVER_MS = 16;
const openingOf = (row: QuestionTime) => ({ maker: row.maker, address: row.address, asked: row.asked });

export function pageCosts(questions: readonly QuestionTime[], spans: readonly Span[], frames: readonly FrameRow[]) {
  const during = (startMs: number, durationMs: number) => questions.filter(row => row.startMs < startMs + durationMs && startMs < row.startMs + row.elapsedMs).map(openingOf);
  const observed = spans.filter(span => span.lane === 'long tasks' && span.ms > OVER_MS).map(span => ({
    kind: 'browser task', name: span.name, startMs: span.startMs, durationMs: span.ms, overlappingQuestions: during(span.startMs, span.ms), next: 'profile frame',
  }));
  const commands = questions.flatMap(row => row.synchronousStartMs !== null && row.synchronousMs !== null && row.synchronousMs > OVER_MS
    ? [{ kind: 'question call', startMs: row.synchronousStartMs, durationMs: row.synchronousMs, ...openingOf(row), next: row.asked }] : []);
  const rendering = frames.filter(frame => frame.pageMs > OVER_MS).map(frame => ({
    kind: 'frame on page', frame: frame.frame, startMs: frame.atMs - frame.pageMs, durationMs: frame.pageMs,
    overlappingQuestions: during(frame.atMs - frame.pageMs, frame.pageMs), next: `profile frame ${frame.frame}`,
  }));
  const blocks = [...observed, ...commands, ...rendering].sort((a, b) => b.durationMs - a.durationMs);
  const slowest = [...questions].sort((a, b) => b.elapsedMs - a.elapsedMs || a.startMs - b.startMs);
  return { blocks, slowest };
}

function readings(log: QuestionLog) {
  const { questions, omitted, pending } = log.readings(), { spans, seen } = spanLog.since(log.fromSpan);
  const fromFrame = Math.max(log.fromFrame, frameRing.frames - frameRing.rows().length);
  const { blocks, slowest } = pageCosts(questions, spans, frameRing.rows(fromFrame));
  return { blocks, slowest, summary: { questions: questions.length, blocks: blocks.length, pending, omittedQuestions: omitted,
    omittedSpans: Math.max(0, seen - log.fromSpan - KEPT_SPANS), omittedFrames: fromFrame - log.fromFrame } };
}

const stopped = new WeakMap<QuestionLog, ReturnType<typeof readings>>();

export function late(ask: InspectionAsk): Result<unknown, VerbFault> {
  const { inspection, flags, args } = ask;
  if (!inspection) return failed({ kind: 'usage', say: 'Open a visit and use late start.' });
  const { visit } = inspection, action = args[0];
  if (action === 'start') {
    if (questionLogs.get(visit)?.active) return failed({ kind: 'usage', say: 'A recording is already running. Read late or use late stop.' });
    questionLogs.set(visit, new QuestionLog(spanLog.count, frameRing.frames, () => performance.now()));
    return succeeded({ state: 'recording', next: 'late --full' });
  }
  const log = questionLogs.get(visit);
  if (!log) return failed({ kind: 'usage', say: 'Use late start before asking the questions to measure.' });
  const data = stopped.get(log) ?? readings(log);
  if (action === 'stop' && log.active) { log.active = false; stopped.set(log, data); }
  const { blocks, slowest, summary } = data;
  const short = <T>(rows: T[]) => flags.full ? rows : rows.slice(0, 8);
  const observed = typeof PerformanceObserver === 'function' && PerformanceObserver.supportedEntryTypes.includes('longtask');
  return succeeded({ state: log.active ? 'recording' : 'stopped', overMs: OVER_MS,
    summary,
    blocks: short(blocks), questions: short(slowest),
    units: { startMs: 'ms since page start', durationMs: 'ms', elapsedMs: 'ms', synchronousMs: 'ms', requestBytes: 'UTF-8 bytes', answerBytes: 'UTF-8 bytes' },
    coverage: observed ? 'Browser task reports start at 50 ms. Question calls and frames also report measured parts over 16 ms.'
      : 'Browser task reports are not in yet on this device. Question calls and frames report measured parts over 16 ms.',
    next: 'late --full',
  });
}
