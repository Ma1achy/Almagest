import type { DearWork } from '../../../core/tape/dear';
import { dearWork, handMarks, makerMs, workedFromMs } from './measure';
import { jobTimes } from '../profile/job-times';
import { pieceBytes, toldBytes } from '../memory/usage';
import { noteFault, resolveFault, spawn } from '../../../core/workers/spawn';
import { attempt, broken } from '../../../core/result';
import { deadlineAction } from '../../../core/workers/deadline-action';
import { pieceBegins, piecePart } from '../../../core/tape/pieces';
import { mark } from '../../../core/tape/start';
import { profileMs } from '../../../core/tape/profile';
import { handCount } from '../../../core/workers/cores';
import { arraysToGive, SHORT_MS, type Crew, type JobSource, type Opened, type Slice } from './queue';
import { isKeptHere, keepHere } from '../../../core/memory/kept';
import { AHEAD_MS } from '../level/forecast';

export { AHEAD_MS };


export interface CrewCall { shared?: string; id: number; source: string; job: string; data: unknown; slices?: boolean; through?: boolean }
export interface CrewStep { id: number; step: 'resume' | 'drop' }
export interface Paused { id: number; paused: true; part?: object }
export interface Fetching { id: number; fetching: boolean }
export interface Waiting { id: number; waits: boolean }
export const READY = { id: 0, ready: true } as const;
// source: OURS, a job that no one may put off still lets short work in within half a frame of sixty a second
export const THROUGH_MS = 8;
// source: an unlisted shore in the twin, pieces of the far web of 60 to 90 ms kept every hand full for 1.35 s before the record of the galaxy
const LEAD_WAITS_MS = 100;
export interface CrewNews { topic: string; value: unknown }
export type CrewReply = { id: number; made: object; ms?: number; atMs?: number; workedFromMs?: number; receivedMs?: number; madeAtMs?: number; bytes?: number; dear?: readonly DearWork[] } | { id: number; error: string };
interface Call {
  through?: (stop: () => void) => void;
  unbroken?: boolean;
  lacked?: () => boolean;
  first?: boolean;
  givenMs?: number;
  behind?: boolean;
  shared?: string;
  lost?: number;
  sentPart?: boolean;
  hungMs?: number;
  sector?: number;
  source: string;
  job: string;
  data: unknown;
  estimateMs: number;
  alone?: string;
  move?: ArrayBuffer[];
  pause?: (slice: Slice, part?: object) => void;
  yes: (made: object) => void;
  no: (e: Error) => void }
export type CrewMessage = CrewReply | Paused | Fetching | Waiting | typeof READY;
export interface CrewPort {
  terminate(): void;
  postMessage(message: CrewCall | CrewStep | CrewNews, move?: Transferable[]): void;
  onmessage?: ((event: MessageEvent<CrewMessage>) => void) | null;
  onmessageerror?: ((event: MessageEvent) => void) | null;
  onerror?: ((event: ErrorEvent) => void) | null;
}
interface Hand {
  number: number;
  worker: CrewPort;
  paused: Map<number, { call: Call; slice: Slice }>;
  calls: Map<number, Call>;
  waiting: Map<number, { call: Call; limit: ReturnType<typeof deadlineAction> }>;
  holds: Set<string>;
  knows: Set<string>;
  input?: object;
  ready?: boolean;
  fetching: Map<number, { name: string; sinceMs: number }>;
  gone?: boolean;
  deadline: ReturnType<typeof deadlineAction> }

const codeOf = ({ source, job }: Pick<Call, 'source' | 'job'>) => source + ' ' + job;
const nameOf = (call?: Call) => call ? codeOf(call) : '';
const EACH = 2;
const MOST_LOST = 3;
const LONGEST_MS = 20000;
const START_MS = 120000;
const LATE_MS = 1000;
// source: OURS, a longer pause of whoever holds the queue is one of its own and not of its frames
const MOST_AWAY_MS = 500;

// source: an arrival at a shore on the twin (1 January 2027): five of the page's own six hands made 2.7 s of work in 26 s, and one 10.7 s; whatever shows on the ground came from the crew of the frame worker
const PAGE_HANDS = 2;
export type CrewOwner = 'page' | 'frame worker';
export function handsOf(owner: CrewOwner, both = handCount()): number {
  const page = both > PAGE_HANDS + 1 ? PAGE_HANDS : 1;
  return owner === 'page' ? page : Math.max(1, both - page);
}

export function workerCrew(make: () => CrewPort, hands = handCount(), nowMs = profileMs, replay?: ReadonlyMap<string, number>): Crew {
  for (const limit of replay?.values() ?? []) {
    if (!Number.isSafeInteger(limit) || limit < 1) broken('Keep at least one news item per worker topic.');
  }
  const all: Hand[] = [], news: { topic: string; name: string; value: unknown }[] = [];
  let next = 1, started = 0;
  const mayRestart = (call: Call) => !call.move?.length && !call.sentPart;
  const waitsOver = (h: Hand) => [...h.waiting].map(([id, { call, limit }]) => { limit.cancel(); h.waiting.delete(id); return call; });
  // source: OURS, a first form that has stood behind other work on a hand for as long as it takes to make is given anew to the first hand that is free; the old hand may still make it, and is not heard. What is alone keeps its hand, for its place would be opened a second time
  const isOverdue = (c: Call) => !!c.first && c.alone === undefined && mayRestart(c) && c.givenMs !== undefined && nowMs() - c.givenMs >= costMs(c.source, c.job, c.estimateMs);
  const relieve = (free: Hand) => {
    if (free.gone || free.calls.size) return;
    for (const h of all) for (const [id, c] of [...h.calls].slice(1)) {
      if (!isOverdue(c) || c.unbroken && isKept(free)) continue;
      h.calls.delete(id);
      give(c, free);
      return;
    }
  };
  const waits = (h: Hand, { id, waits: begins }: Waiting) => {
    const call = h.calls.get(id), before = h.waiting.get(id);
    if (begins && call) {
      const limit = deadlineAction(nowMs);
      h.calls.delete(id);
      call.givenMs = undefined;
      h.waiting.set(id, { call, limit });
      limit.at(nowMs() + START_MS, () => {
        h.waiting.delete(id);
        h.worker.postMessage({ id, step: 'drop' } satisfies CrewStep);
        call.no(new Error(`${call.source} ${call.job}: what it waits for did not come in ${START_MS} ms`));
      });
    } else if (!begins && before) {
      before.limit.cancel();
      h.waiting.delete(id);
      h.calls.set(id, before.call);
    }
    watch(h);
    relieve(h);
  };
  const lose = (h: Hand, why: string) => {
    if (h.gone) return;
    h.deadline.cancel(); h.worker.terminate(); h.gone = true;
    const at = all.indexOf(h); if (at >= 0) all.splice(at, 1);
    const [first, ...rest] = [...h.calls.values(), ...waitsOver(h)];
    h.calls.clear();
    for (const [id, { call }] of h.paused) {
      if (mayRestart(call)) continue;
      h.paused.delete(id);
      call.no(new Error(why));
    }
    if (first) {
      first.lost = (first.lost ?? 0) + 1;
      if (first.lost < MOST_LOST && mayRestart(first)) {
        noteFault('A worker stopped. Trying the work again.', `${first.source} ${first.job}: ${why}`);
        give(first);
      }
      else first.no(new Error(why));
    }
    for (const call of rest) {
      if (mayRestart(call)) give(call);
      else call.no(new Error(why));
    }
  };
  const watch = (h: Hand) => {
    h.deadline.cancel();
    const c = h.calls.values().next().value, works = h.ready && !h.fetching.size;
    if (!c && h.ready) return;
    const ms = works ? c!.hungMs ?? Math.max(LONGEST_MS, 20 * c!.estimateMs) : START_MS, due = nowMs() + ms;
    h.deadline.at(due, () => {
      if (nowMs() - due > LATE_MS) watch(h);
      else lose(h, works ? `no answer after ${ms} ms` : h.ready ? `its code did not come in ${ms} ms` : `the worker did not start in ${ms} ms`);
    });
  };
  const start = (): Hand => {
    let h!: Hand;
    const worker = spawn('maker worker', make, why => lose(h, why));
    h = { number: ++started, worker, deadline: deadlineAction(nowMs), paused: new Map(), calls: new Map(), waiting: new Map(), holds: new Set(), knows: new Set(), fetching: new Map() };
    h.worker.onmessage = ({ data: r }: MessageEvent<CrewMessage>) => {
      pieceBegins(`word of a hand, ${'ready' in r ? 'ready' : 'made' in r ? 'made' : 'paused' in r ? 'paused' : 'other'} ${nameOf(h.calls.get(r.id))}`);
      const first = !h.ready;
      h.ready = true;
      if ('ready' in r) { if (first) { mark(`hand ${h.number} ready`); watch(h); } return; }
      if ('waits' in r) { waits(h, r); return; }
      if ('fetching' in r) {
        const call = h.calls.get(r.id) ?? h.waiting.get(r.id)?.call, began = h.fetching.get(r.id);
        if (r.fetching && call) h.fetching.set(r.id, { name: codeOf(call), sinceMs: nowMs() });
        else if (began) { h.fetching.delete(r.id); codeMs.set(began.name, nowMs() - began.sinceMs); }
        watch(h);
        return;
      }
      const c = h.calls.get(r.id);
      if (c && ('made' in r || 'paused' in r)) h.knows.add(codeOf(c));
      h.calls.delete(r.id); watch(h);
      relieve(h);
      if (!c) return;
      if (c && 'made' in r) for (const system of (r.made as Opened).systems ?? []) h.knows.add(system);
      for (const scene of ('made' in r ? r.made as Opened : 'paused' in r ? r.part as Opened | undefined : undefined)?.opened ?? []) h.holds.add(scene);
      if ('paused' in r && c.pause) {
        const id = r.id;
        c.sentPart ||= r.part !== undefined;
        const send = (step: CrewStep['step']) => {
          if (!h.paused.delete(id)) return;
          if (step === 'drop') c.no(new DOMException('Work cancelled', 'AbortError'));
          if (h.gone) { if (step === 'resume') give(c); return; }
          if (step === 'resume') { h.calls.set(id, c); watch(h); }
          try { h.worker.postMessage({ id, step } satisfies CrewStep); }
          catch (error) { lose(h, String(error)); }
        };
        const slice: Slice = { ready: () => !h.calls.size, resume: () => send('resume'), drop: () => send('drop') };
        h.paused.set(id, { call: c, slice });
        c.pause(slice, r.part);
      } else if ('made' in r) {
        if (c.lost) resolveFault('A worker stopped. Trying the work again.');
        if (r.ms !== undefined && c.estimateMs <= SHORT_MS) took.set(c.source + '|' + c.job, (3 * costMs(c.source, c.job, c.estimateMs) + r.ms) / 4);
        if (r.atMs !== undefined && r.ms !== undefined) jobTimes.log?.note({ lane: 'maker worker ' + h.number, name: c.source + ' ' + c.job, startMs: r.atMs, ms: r.ms });
        if (r.ms !== undefined) makerMs.set(r.made, r.ms);
        if (r.workedFromMs !== undefined) workedFromMs.set(r.made, r.workedFromMs - performance.timeOrigin);
        if (r.receivedMs !== undefined && r.madeAtMs !== undefined) handMarks.set(r.made, { receivedMs: r.receivedMs - performance.timeOrigin, madeMs: r.madeAtMs - performance.timeOrigin });
        if (r.bytes) toldBytes.set(r.made, r.bytes);
        if (r.dear) dearWork.set(r.made, r.dear);
        if (r.ms !== undefined && r.atMs !== undefined) heard(r.atMs + r.ms);
        c.yes(r.made);
      }
      else c.no(new Error('error' in r ? r.error : 'Unexpected pause'));
    };
    all.push(h); watch(h);
    for (const { topic, value } of news) h.worker.postMessage({ topic, value } satisfies CrewNews);
    return h;
  };
  const took = new Map<string, number>();
  // source: an arrival at the Moon on the chip (2 January 2027), three pages of its ground went to hands that had yet to fetch 5 MB of code for them, and came 4.5 s later, while another hand had that code. What no hand has fetched yet costs the same everywhere
  const codeMs = new Map<string, number>();
  const fetchMs = (h: Hand, c: Call) => {
    const name = codeOf(c);
    let ms = h.knows.has(name) || h.knows.has(c.source) ? 0 : codeMs.get(name) ?? 0;
    for (const other of h.fetching.values()) {
      const soFarMs = nowMs() - other.sinceMs, wholeMs = codeMs.get(other.name);
      // source: OURS, what has never been fetched to its end is taken to last as long again as it has lasted
      ms = Math.max(ms, wholeMs === undefined ? soFarMs : wholeMs - soFarMs);
    }
    return ms;
  };
  let awayMs = 0;
  const heard = (endedMs: number) => { const ms = Math.min(MOST_AWAY_MS, Math.max(0, performance.timeOrigin + profileMs() - endedMs)); awayMs = Math.max(ms, (7 * awayMs + ms) / 8); };
  const costMs = (source: string, job: string, estimateMs: number) => took.get(source + '|' + job) ?? estimateMs;
  const cost = (h: Hand, counts: (c: Call) => boolean) => { let ms = 0; for (const c of h.calls.values()) if (counts(c)) ms += costMs(c.source, c.job, c.estimateMs); return ms; };
  // source: a cold jump to Mars on the twin (1 January 2027), the widest pages of the ground stood 2.4 s behind the record of a galaxy, which is made in one piece, while another hand had nothing to do
  const letsIn = (c: Call) => !!c.through && !c.unbroken;
  // source: slices.ts, short work on a hand that makes one of the longest ways waits until that lets it in
  const load = (h: Hand) => cost(h, c => !letsIn(c)) + ([...h.calls.values()].some(letsIn) ? THROUGH_MS : 0), whole = (h: Hand) => cost(h, () => true);
  // source: a cold jump to Mars on the twin (1 January 2027), the first page of the ground rested between two slices when a galaxy of 14.8 s took its hand, and what has begun on a hand goes on only there; one to the meadow, where the galaxy was laid behind the first piece of the sky and took the hand for 6.6 s in its first pause
  const isKept = (h: Hand) => [...h.calls.values()].some(c => c.estimateMs > SHORT_MS && c.lacked?.()) || [...h.paused.values()].some(({ call }) => call.lacked?.());
  let shortHands = hands;
  const isLong = (c: Call) => c.estimateMs > SHORT_MS && !letsIn(c);
  const forShort = () => {
    const free = all.filter(h => ![...h.calls.values()].some(isLong)), held = free.filter(h => [...h.calls.values()].some(c => !letsIn(c)));
    return held.length < shortHands ? free : held.slice(0, shortHands);
  };
  const isLate = (h: Hand) => h.calls.size > 0 && load(h) <= awayMs;
  const preferred = (sector?: number) => sector === undefined ? undefined : all[Math.floor(sector * hands)];
  const give = (c: Call, hand?: Hand) => {
    try {
      const own = c.alone === undefined ? undefined : all.find(x => x.holds.has(c.alone!));
      const long = isLong(c) || !!c.through, weight = long ? whole : load, local = preferred(c.sector), at = long ? all : forShort(), some = at.length ? at : all, open = c.unbroken ? some.filter(x => !isKept(x)) : some;
      const more = all.length < hands && (long || at.filter(x => x.calls.size).length < shortHands), from = open.length || more ? open : some;
      const fetches = from.map(x => fetchMs(x, c)), soonest = Math.min(...fetches), apart = from.length > 0 && fetches.some(ms => ms - soonest > SHORT_MS);
      const ready = apart ? from.reduce((a, b) => weight(b) + fetchMs(b, c) < weight(a) + fetchMs(a, c) ? b : a) : undefined;
      const h = hand ?? own ?? ready ?? (c.behind ? all.filter(isLate).sort((a, b) => load(a) - load(b))[0] : undefined) ?? (local && !local.calls.size ? local : undefined) ?? from.find(x => x.ready && !x.calls.size) ?? from.find(x => !x.calls.size)
        ?? (more || !from.length ? start() : from.reduce((a, b) => weight(b) < weight(a) ? b : a)),
        id = next++;
      // source: the same page of 2 January 2027, a question without data broke here after the hand had it in its list: nobody answered, and a sound hand was ended for it every 20 s
      const { shared } = c, given = shared !== undefined && typeof c.data === 'object' && c.data ? c.data as Record<string, object | undefined> : undefined;
      const input = given?.[shared!];
      let data = c.data;
      if (input && h.input === input) {
        const { [shared!]: omitted, ...rest } = given!;
        data = rest;
      }
      if (c.alone !== undefined) h.holds.add(c.alone);
      h.calls.set(id, c);
      if (c.first && h.calls.size > 1) {
        c.givenMs = nowMs();
        deadlineAction(nowMs).at(c.givenMs + costMs(c.source, c.job, c.estimateMs), () => {
          const free = h.calls.has(id) ? all.find(x => x.ready && !x.calls.size) : undefined;
          if (free) relieve(free);
        });
      }
      if (h.ready && h.calls.size === 1) watch(h);
      const sent = attempt(() => h.worker.postMessage({
        id, source: c.source, job: c.job, data, ...input && { shared }, ...c.through ? { through: true } : c.pause && { slices: true },
      } satisfies CrewCall, c.move ?? []), cause => ({ kind: 'send', cause } as const));
      c.through?.(() => { if (h.calls.has(id) || h.waiting.has(id)) h.worker.postMessage({ id, step: 'drop' } satisfies CrewStep); });
      if (sent.ok && input) h.input = input;
      if (!sent.ok) {
        h.calls.delete(id);
        watch(h);
        const { cause } = sent.error;
        c.no(cause instanceof Error ? cause : new Error(String(cause)));
      }
    } catch (e) { c.no(e instanceof Error ? e : new Error(String(e))); }
  };
  return {
    size: hands * EACH, hands,
    open: () => { while (all.length < hands) start(); },
    get buffers() { return [news, ...all.map(hand => hand.calls)]; },
    each: (source, job) => Promise.all(all.map(hand => new Promise<object>((yes, no) =>
      give({ source, job, data: null, estimateMs: 0, yes, no }, hand)))),
    available: (alone, sector, leads, unbroken) => {
      const own = alone === undefined ? undefined : all.find(h => h.holds.has(alone));
      // source: half of AHEAD_MS, so that a hand which alone keeps a place has its next short piece at hand and does not wait for whoever holds the queue
      if (own) return !own.calls.size || load(own) < AHEAD_MS / 2 + awayMs;
      const local = preferred(sector);
      const open = unbroken ? all.filter(h => !isKept(h)) : all;
      if (leads && open.some(h => ![...h.calls.values()].some(isLong) && load(h) <= LEAD_WAITS_MS)) return true;
      return local && open.includes(local) ? !local.calls.size : all.length < hands || open.some(h => !h.calls.size);
    },
    behind: () => all.some(isLate),
    spare: most => { shortHands = Math.max(1, most); },
    ahead: (source, job, estimateMs) => {
      const ms = costMs(source, job, estimateMs), at = forShort();
      return at.some(h => !h.calls.size || load(h) + ms <= AHEAD_MS + awayMs) || all.length < hands && at.filter(h => h.calls.size).length < shortHands;
    },
    know: (topic, name, value) => {
      if (news.some(n => n.topic === topic && n.name === name)) return;
      const old = news.filter(n => n.topic === topic);
      const limit = replay?.get(topic) ?? 2;
      if (old.length >= limit) news.splice(news.indexOf(old[0]!), 1);
      news.push({ topic, name, value });
      const tellMs = profileMs();
      for (const h of all) h.worker.postMessage({ topic, value } satisfies CrewNews);
      piecePart('told to all hands', profileMs() - tellMs);
    },
    run: (source, job, data, estimateMs, alone, sector, move, pause, hungMs, shared, behind, through, unbroken, first, lacked) => new Promise((yes, no) => give({ first, unbroken, lacked, sector, source, job, data, estimateMs, hungMs, alone, move, pause, shared, behind, through, yes, no })),
    stop: () => {
      for (const h of all.splice(0)) {
        h.deadline.cancel();
        h.worker.onmessage = h.worker.onerror = h.worker.onmessageerror = null;
        h.worker.terminate();
        for (const c of [...h.calls.values(), ...[...h.paused.values()].map(({ call }) => call), ...waitsOver(h)]) c.no(new DOMException('Crew stopped', 'AbortError'));
        h.calls.clear(); h.paused.clear();
      }
      news.length = 0;
    },
  };
}

export function weighed(made: object): { bytes?: number } {
  if (made instanceof Promise) return {};
  const size = pieceBytes(made);
  return size.ok ? { bytes: size.value } : {};
}

export function answer(
  sources: readonly JobSource[],
  prepared?: (source: JobSource, job: string, data: unknown) => object | undefined
): (call: CrewCall) => { reply: CrewReply; move: Transferable[] } {
  return ({ id, source, job, data }) => {
    try {
      const owner = sources.find(k => k.id === source), work = owner?.jobs?.[job];
      if (!work) return { reply: { id, error: `No job '${job}' of '${source}'` }, move: [] };
      const start = profileMs(), made = prepared?.(owner!, job, data) ?? work.run(data);
      return { reply: { id, made, ms: profileMs() - start, atMs: performance.timeOrigin + start, workedFromMs: performance.timeOrigin + start, ...weighed(made) }, move: arraysToGive(made) };
    } catch (e) { return { reply: { id, error: e instanceof Error ? e.stack ?? e.message : String(e) }, move: [] }; }
  };
}

export function answerJobs(sources: readonly JobSource[], prepared?: Parameters<typeof answer>[1]) {
  const run = answer(sources, prepared);
  return async (call: CrewCall) => {
    const start = profileMs(), result = run(call), { reply } = result;
    if ('made' in reply && reply.made instanceof Promise) {
      try {
        const made: object = await reply.made;
        if (isKeptHere(reply.made)) keepHere(made);
        reply.made = made;
        reply.ms = profileMs() - start;
        Object.assign(reply, weighed(reply.made));
        result.move = arraysToGive(reply.made);
      } catch (error) {
        return { reply: { id: call.id, error: String(error) }, move: [] };
      }
    }
    return result;
  };
}

export function sharedInput() {
  let input: object | undefined;
  return ({ shared, data }: CrewCall) => {
    if (!shared) return;
    const local = data as Record<string, object>;
    if (shared in local) input = local[shared];
    else if (input) local[shared] = input;
    else broken('Send the shared input before the first job that reads it.');
  };
}
