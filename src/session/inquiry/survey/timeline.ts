import { succeeded } from '../../../core/result';
import { inquired, liveIn, type Answer } from '../../agent-tools/answer';
import type { VerbAsk } from '../../plug/contract';
import type { Waiting } from '../aside';
import { homeSays } from './homes';
import { barsOf, chainSays, longestChain, waitsBetween } from './chain';

const SHOWN = 12;

export async function timelineAsked(ask: VerbAsk): Answer {
  const live = liveIn(ask), start = ask.args[0] === 'start';
  if (!live.ok) return live;
  const asked = await inquired<Waiting>(live.value, { of: 'late', ...start && { restart: true, spans: true } });
  if (!asked.ok) return asked;
  const { arrival, late, room, homes, nowMs } = asked.value;
  if (start) return succeeded({ started: true, next: 'go PLACE --arrive, then timeline' });
  if (!arrival) return succeeded({ says: 'No work has been asked for yet', rows: [] });
  const { rows, sinceMs, spans, spansDropped } = arrival, chain = longestChain(spans ?? []), waits = waitsBetween(spans ?? []).slice(0, SHOWN);
  const first = chain[0], last = chain.at(-1), workMs = chain.reduce((sum, { begunMs, doneMs }) => sum + doneMs - begunMs, 0);
  const says = first && last ? `The last piece, ${last.maker}, was done after ${Math.round(last.doneMs)} ms by a chain of ${chain.length} pieces, ${Math.round(workMs)} ms at a worker` : spans ? 'Nothing was made since the start' : 'Who waited for whom is kept from timeline start on';
  const fromMs = nowMs - sinceMs, moves = (room?.moves ?? []).filter(({ atMs }) => atMs >= fromMs).map(({ atMs, ...move }) => ({ ...move, atMs: atMs - fromMs }));
  const homeMoves = homes.filter(({ atMs }) => atMs >= fromMs).map(({ atMs, ...move }) => ({ ...move, atMs: atMs - fromMs }));
  const marks = [...homeMoves.map(move => ({ atMs: move.atMs, says: homeSays(move, `at ${Math.round(move.atMs)} ms`) })), ...moves.map(({ atMs, things, placed, dropped, errorPx, bytes }) => ({ atMs, says: `${Math.round(atMs)} ms: ${things} things of ${placed} copies, ${dropped} left out, forms wrong by up to ${Number(errorPx.toPrecision(3))} px, ${Math.round(bytes / 1e6)} MB` }))].sort((a, b) => a.atMs - b.atMs);
  return succeeded({ says,
    lines: [says, ...marks.map(mark => mark.says),
      ...barsOf(rows, sinceMs), ...chainSays(chain),
      ...waits.map(({ waiting, heldBy, ms, times }) => `${waiting} waited beside ${heldBy} at work, ${Math.round(ms)} ms in ${times} times`)],
    sinceMs, homeMoves, moves, rows, late, chain, waits, spansDropped, units: { sinceMs: 'ms', askedMs: 'ms', begunMs: 'ms', doneMs: 'ms', waitedMs: 'ms' } });
}
