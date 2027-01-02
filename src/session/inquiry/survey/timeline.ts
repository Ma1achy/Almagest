import { succeeded } from '../../../core/result';
import { watchPieces } from '../../../core/tape/pieces-watch';
import { startPictures, tellPictures } from '../../../core/tape/visitor';
import { inquired, liveIn, type Answer } from '../../agent-tools/answer';
import type { VerbAsk } from '../../plug/contract';
import type { Waiting } from '../aside';
import { timedOn } from '../../../core/runtime/build';
import { homeSays } from './homes';
import { atWorkSays, barsOf, chainSays, codeSays, knownChain, longestChain, waitsBetween, waysSay } from './chain';

const SHOWN = 12;

export async function timelineAsked(ask: VerbAsk): Answer {
  const live = liveIn(ask), start = ask.args[0] === 'start';
  if (!live.ok) return live;
  const asked = await inquired<Waiting>(live.value, { of: 'late', ...start && { restart: true, spans: true } });
  if (!asked.ok) return asked;
  const { arrival, late, room, homes, nowMs } = asked.value;
  if (start) { watchPieces(); startPictures(); return succeeded({ started: true, next: 'go PLACE --arrive, then timeline or stalls' }); }
  if (!arrival) return succeeded({ says: 'No work has been asked for yet', rows: [] });
  const { rows, sinceMs, spans, spansDropped } = arrival, chain = longestChain(spans ?? []), known = knownChain(chain), waits = waitsBetween(spans ?? []).slice(0, SHOWN);
  const first = known[0], last = known.at(-1), workMs = known.reduce((sum, { begunMs, doneMs }) => sum + doneMs - begunMs, 0);
  const says = first && last ? `The last piece, ${last.maker}, was done after ${Math.round(last.doneMs)} ms and ${known.length === 1 ? 'nothing is known that it waited for' : `waited for ${known.length - 1} pieces that are known`}, ${Math.round(workMs)} ms at a worker in all` : spans ? 'Nothing was made since the start' : 'Who waited for whom is kept from timeline start on';
  const fromMs = nowMs - sinceMs, moves = (room?.moves ?? []).filter(({ atMs }) => atMs >= fromMs).map(({ atMs, ...move }) => ({ ...move, atMs: atMs - fromMs }));
  const homeMoves = homes.filter(({ atMs }) => atMs >= fromMs).map(({ atMs, ...move }) => ({ ...move, atMs: atMs - fromMs }));
  const marks = [...homeMoves.map(move => ({ atMs: move.atMs, says: homeSays(move, `at ${Math.round(move.atMs)} ms`) })), ...moves.map(({ atMs, things, placed, dropped, errorPx, bytes }) => ({ atMs, says: `${Math.round(atMs)} ms: ${things} things of ${placed} copies, ${dropped} left out, forms wrong by up to ${Number(errorPx.toPrecision(3))} px, ${Math.round(bytes / 1e6)} MB` }))].sort((a, b) => a.atMs - b.atMs);
  const page = timedOn(), onPage = (line: string) => /\d ms\b/.test(line) ? `[${page}] ${line}` : line;
  return succeeded({ page, says: onPage(says),
    lines: [says, ...tellPictures() ?? [], ...marks.map(mark => mark.says),
      ...barsOf(rows, sinceMs), ...atWorkSays(arrival.atWork ?? []), ...codeSays(arrival.dear), ...waysSay(spans ?? [], arrival.dear), ...chainSays(chain),
      ...waits.map(({ waiting, heldBy, ms, times }) => `${waiting} waited beside ${heldBy} at work, ${Math.round(ms)} ms in ${times} times`)].map(onPage),
    sinceMs, homeMoves, moves, rows, late, chain, waits, spansDropped, units: Object.fromEntries(['sinceMs', 'askedMs', 'begunMs', 'doneMs', 'waitedMs'].map(name => [name, 'ms, ' + page])) });
}
