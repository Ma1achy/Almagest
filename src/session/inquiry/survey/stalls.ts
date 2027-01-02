import { timedOn } from '../../../core/runtime/build';
import { succeeded } from '../../../core/result';
import { tellPieces, watchPieces } from '../../../core/tape/pieces-watch';
import { startPictures, tellPictures } from '../../../core/tape/visitor';
import { profileMs } from '../../../core/tape/profile';
import { programs } from '../../../engine/render/gpu/pipelines.gpu';
import { inquired, liveIn, type Answer } from '../../agent-tools/answer';
import type { VerbAsk } from '../../plug/contract';
import type { Waiting } from '../aside';

type Told = NonNullable<ReturnType<typeof tellPieces>>;

// source: OURS, the lines of a thread that a reader takes in, and the kinds of its work
const LINES = 60, KINDS = 14;
const SLOW_MS = 50;

export function pieceLines(thread: string, { fromMs, nowMs, sums, rows }: Told, atMs: (ms: number) => number): string[] {
  const allMs = nowMs - fromMs, busyMs = sums.reduce((sum, { ms }) => sum + ms, 0) + rows.reduce((sum, { what, ms }) => sum + (what === 'not named' ? ms : 0), 0);
  return [`${thread}: busy ${Math.round(busyMs)} of ${Math.round(allMs)} ms, ${rows.length} pieces over ${SLOW_MS} ms`,
    ...sums.slice(0, KINDS).map(({ what, times, ms, mostMs }) => `${thread}, ${what}: ${times} times, ${Math.round(ms)} ms in all, longest ${Math.round(mostMs)}`),
    ...[...rows].sort((a, b) => b.ms - a.ms).slice(0, LINES).sort((a, b) => a.startMs - b.startMs)
      .map(({ what, startMs, ms, parts }) => `at ${Math.round(atMs(startMs))} ms ${thread} ${Math.round(ms)} ms, ${what}${parts.length ? ': ' + parts.map(part => `${part.what} ${Math.round(part.ms)}`).join(', ') : ''}`)];
}

export function programLines(all: typeof programs, nowMs: number): string[] {
  return all.filter(({ askedMs, readyMs }) => (readyMs ?? nowMs) - askedMs >= SLOW_MS).map(({ label, askedMs, begunMs, readyMs, refused }) =>
    `program ${label}: asked ${Math.round(askedMs)}, ${begunMs === undefined ? 'not begun' : `begun ${Math.round(begunMs)}`}, ${readyMs === undefined ? 'not ready' : `${refused ? 'refused' : 'ready'} ${Math.round(readyMs)}, ${Math.round(readyMs - askedMs)} ms`}`);
}

export async function stallsAsked(ask: VerbAsk): Answer {
  const live = liveIn(ask), start = ask.args[0] === 'start';
  if (!live.ok) return live;
  const asked = await inquired<Waiting>(live.value, { of: 'late', ...start && { restart: true } });
  if (!asked.ok) return asked;
  if (start) { watchPieces(); startPictures(); return succeeded({ started: true, next: 'go PLACE --arrive, then stalls' }); }
  const { pieces, startedMs } = asked.value, own = tellPieces();
  const lines = [
    ...tellPictures() ?? [],
    ...own ? pieceLines('page', own, ms => ms) : ['The page has not been watched. Use stalls start, or timeline start'],
    ...pieces ? pieceLines('frame worker', pieces, ms => ms + startedMs - performance.timeOrigin) : ['The frame worker has not been watched. Use stalls start, or timeline start'],
    ...programLines(programs, profileMs()),
  ];
  return succeeded({ page: timedOn(), units: 'ms since the page opened', lines });
}
