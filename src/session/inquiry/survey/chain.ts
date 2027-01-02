import { CODE, type DearWork } from '../../../core/tape/dear';
import type { AtWork, TimelineRow, TimelineSpan } from '../../../engine/run/jobs/timeline';

export interface Link { readonly maker: string; readonly key: string; readonly askedMs: number; readonly begunMs: number; readonly doneMs: number; readonly waitedMs: number; readonly because: 'the first' | 'its parent' | 'a hand' | 'asked after' }

// source: OURS, a shorter wait is the turn of the queue itself
const TURN_MS = 5;

export function longestChain(spans: readonly TimelineSpan[]): Link[] {
  const byKey = new Map(spans.map(span => [span.key, span])), done = [...spans].sort((a, b) => a.doneMs - b.doneMs), links: Link[] = [], seen = new Set<TimelineSpan>();
  const before = (atMs: number) => {
    let low = 0, high = done.length;
    while (low < high) { const mid = low + high >> 1; if (done[mid]!.doneMs <= atMs) low = mid + 1; else high = mid; }
    return low;
  };
  for (let at = done.at(-1); at && !seen.has(at);) {
    seen.add(at);
    const { maker, key, askedMs, begunMs, doneMs, parent } = at, waitedMs = begunMs - askedMs, above = parent === undefined ? undefined : byKey.get(parent);
    let next: TimelineSpan | undefined, because: Link['because'] = 'the first';
    if (above && above.doneMs <= begunMs && above.doneMs >= askedMs) { next = above; because = 'its parent'; }
    else {
      // source: queue.ts end(), work that waits begins in the turn in which other work ends
      const freed = done[before(begunMs) - 1];
      if (waitedMs > TURN_MS && freed && freed !== at && freed.doneMs >= askedMs) { next = freed; because = 'a hand'; }
      else {
        const earlier = done[before(askedMs) - 1];
        if (earlier && earlier !== at) { next = earlier; because = 'asked after'; }
      }
    }
    links.push({ maker, key, askedMs, begunMs, doneMs, waitedMs, because });
    at = next;
  }
  return links.reverse();
}

const SAYS: Record<Link['because'], (link: Link) => string> = { 'the first': () => '', 'its parent': () => ', after its parent above', 'asked after': () => ', next asked after the piece above was done; nothing tells that it waited for it', 'a hand': ({ waitedMs }) => `, after ${Math.round(waitedMs)} ms for a hand that the piece above held` };
export function chainSays(links: readonly Link[]): string[] {
  const runs: Link[][] = [];
  for (const link of links) {
    const run = runs.at(-1);
    if (run && run[0]!.maker === link.maker && link.because !== 'its parent') run.push(link); else runs.push([link]);
  }
  return runs.map(run => `${Math.round(run[0]!.begunMs)} to ${Math.round(run.at(-1)!.doneMs)} ms ${run[0]!.maker}${run.length > 1 ? `, ${run.length} pieces one after another, ${Math.round(run.reduce((ms, link) => ms + link.doneMs - link.begunMs, 0))} ms at a worker` : ''}${SAYS[run[0]!.because](run[0]!)}`);
}

// source: OURS, only a parent that is written down and a hand that came free are known to have been waited for
export function knownChain(links: readonly Link[]): readonly Link[] {
  const from = links.map(({ because }) => because).lastIndexOf('asked after');
  return links.slice(Math.max(0, from));
}

export function codeSays(dear: readonly (DearWork & { readonly by: string })[]): string[] {
  const rows = new Map<string, { bytes: number; ms: number; longestMs: number; times: number; beside: Set<string> }>();
  for (const { what, key, ms, bytes = 0, by } of dear) if (what === CODE) {
    const row = rows.get(by) ?? { bytes: 0, ms: 0, longestMs: 0, times: 0, beside: new Set<string>() };
    if (key) row.beside.add(key);
    rows.set(by, { ...row, bytes: row.bytes + bytes, ms: row.ms + ms, longestMs: Math.max(row.longestMs, ms), times: row.times + 1 });
  }
  return [...rows].sort(([, a], [, b]) => b.ms - a.ms).map(([by, { bytes, ms, longestMs, times, beside }]) =>
    `code fetched inside ${by}: ${(bytes / 1e6).toFixed(1)} MB in ${Math.round(ms)} ms, ${times} times, longest ${Math.round(longestMs)} ms${beside.size ? `; begun in the same hand and perhaps the one that asked: ${[...beside].join(', ')}` : ''}`);
}

// source: a jump to Mars on the chip (2 January 2027), one hand worked for the whole arrival and no line said what held the others, for only pieces that had ended were told
export const atWorkSays = (running: readonly AtWork[]): string[] =>
  [...running].sort((a, b) => a.begunMs - b.begunMs).map(({ maker, level, begunMs }) => `still at work: ${maker}${level === null ? '' : ' ' + level}, begun at ${Math.round(begunMs)} ms`);

const WIDE = 60;
const at = (ms: number, allMs: number) => Math.min(WIDE, Math.max(0, Math.round(WIDE * ms / Math.max(1, allMs))));

export function barsOf(rows: readonly TimelineRow[], sinceMs: number): string[] {
  const names = rows.map(({ maker, level }) => maker + (level === null ? '' : ' ' + level)), wide = Math.max(0, ...names.map(name => name.length));
  const lastMs = Math.max(1, ...rows.map(row => Math.max(row.lastDoneMs ?? 0, row.firstSeenMs ?? 0))), allMs = Math.min(sinceMs, lastMs);
  return rows.map((row, i) => {
    const asked = at(row.firstAskedMs, allMs), begun = at(row.firstBegunMs ?? allMs, allMs), last = at(row.lastDoneMs ?? allMs, allMs);
    const bar = ' '.repeat(asked) + '.'.repeat(Math.max(0, begun - asked)) + '='.repeat(Math.max(1, last - begun));
    const drawn = row.firstSeenMs === undefined ? '' : `, drawn from ${Math.round(row.firstSeenMs)}`;
    return `${names[i]!.padEnd(wide)} |${bar.padEnd(WIDE + 1)}| ${row.done}/${row.asked}, ${Math.round(row.workMs)} ms of work, longest ${Math.round(row.longestMs)}, done ${row.firstDoneMs === undefined ? 'never' : `${Math.round(row.firstDoneMs)} to ${Math.round(row.lastDoneMs!)}`} ms${drawn}`;
  });
}

interface Waited { readonly waiting: string; readonly heldBy: string; ms: number; times: number }
export function waitsBetween(spans: readonly TimelineSpan[]): Waited[] {
  const pairs = new Map<string, Waited>(), begun = [...spans].sort((a, b) => a.begunMs - b.begunMs);
  for (const span of spans) {
    if (span.begunMs - span.askedMs <= TURN_MS) continue;
    for (const other of begun) {
      if (other.begunMs >= span.begunMs) break;
      const ms = Math.min(other.doneMs, span.begunMs) - Math.max(other.begunMs, span.askedMs);
      if (ms <= 0) continue;
      const key = `${span.maker} ${other.maker}`, row = pairs.get(key) ?? { waiting: span.maker, heldBy: other.maker, ms: 0, times: 0 };
      pairs.set(key, row);
      row.ms += ms;
      row.times++;
    }
  }
  return [...pairs.values()].sort((a, b) => b.ms - a.ms);
}

// source: OURS, the pieces that took longest, each from the question sent to the answer heard
const LONGEST = 8;
export function waysSay(spans: readonly TimelineSpan[], dear: readonly (DearWork & { readonly by: string })[]): string[] {
  const long = spans.filter(({ receivedMs, madeMs, workedFromMs }) => receivedMs !== undefined && madeMs !== undefined && workedFromMs !== undefined);
  return long.sort((a, b) => b.doneMs - b.begunMs - (a.doneMs - a.begunMs)).slice(0, LONGEST).map(({ maker, begunMs, receivedMs, workedFromMs, madeMs, doneMs, workMs }) => {
    const inside = dear.filter(({ by, what }) => by === maker && what !== CODE).map(({ what, ms }) => `${what} ${Math.round(ms)}`);
    return `${maker} sent at ${Math.round(begunMs)}: read by its hand after ${Math.round(receivedMs! - begunMs)} ms, begun after ${Math.round(workedFromMs! - receivedMs!)}, made after ${Math.round(madeMs! - workedFromMs!)} (${Math.round(workMs)} of work), heard after ${Math.round(doneMs - madeMs!)}${inside.length ? `; inside all of its kind: ${inside.join(', ')}` : ''}`;
  });
}
