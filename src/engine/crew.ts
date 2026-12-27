/** Workers for jobs.ts. Each holds two jobs, so that it need not wait for the page between them; one that hangs is stopped and replaced, and another does its work. */
import { isMobile } from '../core/browser';
import { arraysOf, SHORT_MS, type Crew, type JobSource, type Slice } from './jobs';
import { spanLog } from './profile/span-log';

export interface CrewCall { id: number; source: string; job: string; data: unknown; slices?: boolean }
export interface CrewStep { id: number; step: 'resume' | 'drop' }
export interface Paused { id: number; paused: true; part?: object }
/** The first word of a worker: it has loaded and begins with what lies there. */
export const READY = { id: 0, ready: true } as const;
/** Something to know, in place of a call. */
export interface CrewNews { topic: string; value: unknown }
export type CrewReply = { id: number; made: object; /** How long it took. */ ms?: number; atMs?: number } | { id: number; error: string };
interface Call { /** Workers lost over it. */ lost?: number; hungMs?: number; sector?: number; source: string; job: string; data: unknown; estimateMs: number; alone?: string; move?: ArrayBuffer[]; pause?: (slice: Slice, part?: object) => void; yes: (made: object) => void; no: (e: Error) => void }
interface Hand { number: number; worker: Worker; paused: Map<number, Call>; calls: Map<number, Call>; /** Whose jobs all come here (Job.alone). */ holds: Set<string>; ready?: boolean; gone?: boolean; timer?: ReturnType<typeof setTimeout> }

const EACH = 2;
/** Work that a worker may have waiting behind what it does, ms. source: tools/perf/filling.test.ts, a slow frame of whoever holds the queue: until it is over nobody hands on the next job. */
export const AHEAD_MS = 100;
/** So many workers may be lost over one job: a worker is lost to a busy machine as well as to the job it does. */
const MOST_LOST = 3;
/** Longer than this, or than twenty times its own estimate, and a job is taken for hung. */
const LONGEST_MS = 20000;
/** A worker first loads all makers: over a slow line, or on a busy machine, that takes longer than any job. */
const START_MS = 120000;
/** So late, and it was this thread that stood still; answers may lie there unread. */
const LATE_MS = 1000;

export function handCount(cores = globalThis.navigator?.hardwareConcurrency ?? 4, mobile = isMobile()): number {
  const pageThreads = cores > 8 ? 4 : mobile || cores > 4 ? 2 : 1;
  return Math.max(1, cores - pageThreads);
}

export function workerCrew(make: () => Worker, hands = handCount()): Crew {
  const all: Hand[] = [], news: { topic: string; name: string; value: unknown }[] = [];
  let next = 1, started = 0;
  const lose = (h: Hand, why: string) => {
    clearTimeout(h.timer); h.worker.terminate(); h.gone = true;
    const at = all.indexOf(h); if (at >= 0) all.splice(at, 1);
    const [first, ...rest] = h.calls.values();
    h.calls.clear();
    if (first) {
      first.lost = (first.lost ?? 0) + 1;
      // What was handed over with a job went with the worker.
      if (first.lost < MOST_LOST && !first.move?.length) give(first);
      else first.no(new Error(why));
    }
    // The one behind it did nothing wrong: another worker takes it.
    for (const c of rest) give(c);
  };
  // The one being worked on is the oldest; the other waits its turn.
  const watch = (h: Hand) => {
    clearTimeout(h.timer);
    const c = h.calls.values().next().value;
    if (!c && h.ready) return;
    const ms = h.ready ? c!.hungMs ?? Math.max(LONGEST_MS, 20 * c!.estimateMs) : START_MS, due = performance.now() + ms;
    h.timer = setTimeout(() => {
      if (performance.now() - due > LATE_MS) watch(h);
      else lose(h, h.ready ? `no answer after ${ms} ms` : `the worker did not start in ${ms} ms`);
    }, ms);
  };
  const start = (): Hand => {
    const h: Hand = { number: ++started, worker: make(), paused: new Map(), calls: new Map(), holds: new Set() };
    h.worker.onmessage = ({ data: r }: MessageEvent<CrewReply | Paused | typeof READY>) => {
      const first = !h.ready;
      h.ready = true;
      if ('ready' in r) { if (first) watch(h); return; }
      const c = h.calls.get(r.id);
      h.calls.delete(r.id); watch(h);
      if (!c) return;
      if ('paused' in r && c.pause) {
        const id = r.id;
        h.paused.set(id, c);
        const send = (step: CrewStep['step']) => {
          if (!h.paused.delete(id)) return;
          if (step === 'drop') c.no(new DOMException('Work cancelled', 'AbortError'));
          // Its half went with the worker; another begins it anew.
          if (h.gone) { if (step === 'resume') give(c); return; }
          if (step === 'resume') { h.calls.set(id, c); watch(h); }
          try { h.worker.postMessage({ id, step } satisfies CrewStep); }
          catch (error) { lose(h, String(error)); }
        };
        c.pause({ ready: () => !h.calls.size, resume: () => send('resume'), drop: () => send('drop') }, r.part);
      } else if ('made' in r) {
        if (r.ms !== undefined && c.estimateMs <= SHORT_MS) took.set(c.source + '|' + c.job, (3 * costMs(c.source, c.job, c.estimateMs) + r.ms) / 4);
        if (r.atMs !== undefined && r.ms !== undefined) spanLog.note({ lane: 'maker worker ' + h.number, name: c.source + ' ' + c.job, startMs: r.atMs, ms: r.ms });
        c.yes(r.made);
      }
      else c.no(new Error('error' in r ? r.error : 'Unexpected pause'));
    };
    h.worker.onerror = e => lose(h, e.message || 'the worker did not start');
    h.worker.onmessageerror = () => lose(h, 'the answer could not be read');
    all.push(h); watch(h);
    for (const { topic, value } of news) h.worker.postMessage({ topic, value } satisfies CrewNews);
    return h;
  };
  /** What each sort of short job took of late, ms: its own estimate is right for one world and four times off on another. */
  const took = new Map<string, number>();
  const costMs = (source: string, job: string, estimateMs: number) => took.get(source + '|' + job) ?? estimateMs;
  const load = (h: Hand) => { let ms = 0; for (const c of h.calls.values()) ms += costMs(c.source, c.job, c.estimateMs); return ms; };
  /** Hands that short jobs may lie at. The others run empty, so that a long job finds one. */
  let shortHands = hands;
  const isLong = (c: Call) => c.estimateMs > SHORT_MS;
  const forShort = () => {
    const free = all.filter(h => ![...h.calls.values()].some(isLong)), held = free.filter(h => h.calls.size);
    return held.length < shortHands ? free : held.slice(0, shortHands);
  };
  const preferred = (sector?: number) => sector === undefined ? undefined : all[Math.floor(sector * hands)];
  const give = (c: Call, hand?: Hand) => {
    try {
      const own = c.alone === undefined ? undefined : all.find(x => x.holds.has(c.alone!));
      const local = preferred(c.sector), at = isLong(c) ? all : forShort(), from = at.length ? at : all;
      const more = all.length < hands && (isLong(c) || at.filter(x => x.calls.size).length < shortHands);
      const h = hand ?? own ?? (local && !local.calls.size ? local : undefined) ?? from.find(x => x.ready && !x.calls.size) ?? from.find(x => !x.calls.size) ?? (more || !from.length ? start() : from.reduce((a, b) => load(b) < load(a) ? b : a)), id = next++;
      if (c.alone !== undefined) h.holds.add(c.alone);
      h.calls.set(id, c);
      if (h.ready && h.calls.size === 1) watch(h);
      try { h.worker.postMessage({ id, source: c.source, job: c.job, data: c.data, ...c.pause && { slices: true } } satisfies CrewCall, c.move ?? []); }
      catch (error) { h.calls.delete(id); watch(h); throw error; }
    } catch (e) { c.no(e instanceof Error ? e : new Error(String(e))); }
  };
  return {
    size: hands * EACH, hands,
    open: () => { while (all.length < hands) start(); },
    get buffers() { return [news, ...all.map(hand => hand.calls)]; },
    each: (source, job) => Promise.all(all.map(hand => new Promise<object>((yes, no) =>
      give({ source, job, data: null, estimateMs: 0, yes, no }, hand)))),
    available: (alone, sector) => {
      const own = alone === undefined ? undefined : all.find(h => h.holds.has(alone));
      if (own) return !own.calls.size;
      const local = preferred(sector);
      return local ? !local.calls.size : all.length < hands || all.some(h => !h.calls.size);
    },
    spare: most => { shortHands = Math.max(1, most); },
    ahead: (source, job, estimateMs) => {
      const ms = costMs(source, job, estimateMs), at = forShort();
      return at.some(h => !h.calls.size || load(h) + ms <= AHEAD_MS) || all.length < hands && at.filter(h => h.calls.size).length < shortHands;
    },
    know: (topic, name, value) => {
      if (news.some(n => n.topic === topic && n.name === name)) return;
      const old = news.filter(n => n.topic === topic); if (old.length > 1) news.splice(news.indexOf(old[0]!), 1);
      news.push({ topic, name, value });
      for (const h of all) h.worker.postMessage({ topic, value } satisfies CrewNews);
    },
    run: (source, job, data, estimateMs, alone, sector, move, pause, hungMs) => new Promise((yes, no) => give({ sector, source, job, data, estimateMs, hungMs, alone, move, pause, yes, no })),
    stop: () => {
      for (const h of all.splice(0)) {
        clearTimeout(h.timer);
        h.worker.onmessage = h.worker.onerror = h.worker.onmessageerror = null;
        h.worker.terminate();
        for (const c of [...h.calls.values(), ...h.paused.values()]) c.no(new DOMException('Crew stopped', 'AbortError'));
        h.calls.clear(); h.paused.clear();
      }
      news.length = 0;
    },
  };
}

/** The worker's side. The list of sources is handed in: the engine names none. */
export function answer(sources: readonly JobSource[], prepared?: (source: JobSource, job: string, data: unknown) => object | undefined): (call: CrewCall) => { reply: CrewReply; move: Transferable[] } {
  return ({ id, source, job, data }) => {
    try {
      const owner = sources.find(k => k.id === source), work = owner?.jobs?.[job];
      if (!work) throw new Error(`No job '${job}' of '${source}'`);
      const start = performance.now(), made = prepared?.(owner!, job, data) ?? work.run(data);
      return { reply: { id, made, ms: performance.now() - start, atMs: performance.timeOrigin + start }, move: arraysOf(made) };
    } catch (e) { return { reply: { id, error: e instanceof Error ? e.stack ?? e.message : String(e) }, move: [] }; }
  };
}

export function answerJobs(sources: readonly JobSource[], prepared?: Parameters<typeof answer>[1]) {
  const run = answer(sources, prepared);
  return async (call: CrewCall) => {
    const result = run(call), { reply } = result;
    if ('made' in reply && reply.made instanceof Promise) {
      try {
        reply.made = await reply.made;
        result.move = arraysOf(reply.made);
      } catch (error) {
        return { reply: { id: call.id, error: String(error) }, move: [] };
      }
    }
    return result;
  };
}
