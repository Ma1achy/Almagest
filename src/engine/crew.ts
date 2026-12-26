/** Workers for jobs.ts. Each holds two jobs, so that it need not wait for the page between them; one that hangs is stopped and replaced. */
import { arraysOf, type Crew, type JobSource } from './jobs';

export interface CrewCall { id: number; source: string; job: string; data: unknown }
/** Something to know, in place of a call. */
export interface CrewNews { topic: string; value: unknown }
export type CrewReply = { id: number; made: object } | { id: number; error: string };
interface Call { sector?: number; source: string; job: string; data: unknown; estimateMs: number; alone?: string | undefined; yes: (made: object) => void; no: (e: Error) => void }
interface Hand { worker: Worker; calls: Map<number, Call>; /** Whose jobs all come here (Job.alone). */ holds: Set<string>; timer?: ReturnType<typeof setTimeout> }

const EACH = 2;
/** Longer than this, or than twenty times its own estimate, and a job is taken for hung. */
const LONGEST_MS = 20000;

export function workerCrew(make: () => Worker, hands = Math.max(1, Math.min(4, (globalThis.navigator?.hardwareConcurrency ?? 4) - 3))): Crew {
  const all: Hand[] = [], news: { topic: string; name: string; value: unknown }[] = [];
  let next = 1;
  const lose = (h: Hand, why: string) => {
    clearTimeout(h.timer); h.worker.terminate();
    const at = all.indexOf(h); if (at >= 0) all.splice(at, 1);
    const [first, ...rest] = h.calls.values();
    h.calls.clear();
    first?.no(new Error(why));
    // The one behind it did nothing wrong: another worker takes it.
    for (const c of rest) give(c);
  };
  // The one being worked on is the oldest; the other waits its turn.
  const watch = (h: Hand) => {
    clearTimeout(h.timer);
    const c = h.calls.values().next().value;
    if (c) { const ms = Math.max(LONGEST_MS, 20 * c.estimateMs); h.timer = setTimeout(() => lose(h, `no answer after ${ms} ms`), ms); }
  };
  const start = (): Hand => {
    const h: Hand = { worker: make(), calls: new Map(), holds: new Set() };
    h.worker.onmessage = ({ data: r }: MessageEvent<CrewReply>) => {
      const c = h.calls.get(r.id);
      h.calls.delete(r.id); watch(h);
      if ('made' in r) c?.yes(r.made); else c?.no(new Error(r.error));
    };
    h.worker.onerror = e => lose(h, e.message || 'the worker did not start');
    all.push(h);
    for (const { topic, value } of news) h.worker.postMessage({ topic, value } satisfies CrewNews);
    return h;
  };
  const preferred = (sector?: number) => sector === undefined ? undefined : all[Math.floor(sector * hands)];
  const give = (c: Call, hand?: Hand) => {
    try {
      const own = c.alone === undefined ? undefined : all.find(x => x.holds.has(c.alone!));
      const local = preferred(c.sector);
      const h = hand ?? own ?? (local && !local.calls.size ? local : undefined) ?? all.find(x => !x.calls.size) ?? (all.length < hands ? start() : all.reduce((a, b) => b.calls.size < a.calls.size ? b : a)), id = next++;
      if (c.alone !== undefined) h.holds.add(c.alone);
      h.calls.set(id, c);
      if (h.calls.size === 1) watch(h);
      h.worker.postMessage({ id, source: c.source, job: c.job, data: c.data } satisfies CrewCall);
    } catch (e) { c.no(e instanceof Error ? e : new Error(String(e))); }
  };
  return {
    size: hands * EACH, hands,
    get buffers() { return [news, ...all.map(hand => hand.calls)]; },
    each: (source, job) => Promise.all(all.map(hand => new Promise<object>((yes, no) =>
      give({ source, job, data: null, estimateMs: 0, yes, no }, hand)))),
    available: (alone, sector) => {
      const own = alone === undefined ? undefined : all.find(h => h.holds.has(alone));
      if (own) return !own.calls.size;
      const local = preferred(sector);
      return local ? !local.calls.size : all.length < hands || all.some(h => !h.calls.size);
    },
    know: (topic, name, value) => {
      if (news.some(n => n.topic === topic && n.name === name)) return;
      const old = news.filter(n => n.topic === topic); if (old.length > 1) news.splice(news.indexOf(old[0]!), 1);
      news.push({ topic, name, value });
      for (const h of all) h.worker.postMessage({ topic, value } satisfies CrewNews);
    },
    run: (source, job, data, estimateMs, alone, sector) => new Promise((yes, no) => give({ sector, source, job, data, estimateMs, alone, yes, no })),
    stop: () => {
      news.length = 0;
      for (const h of all.splice(0)) {
        clearTimeout(h.timer);
        h.worker.onmessage = h.worker.onerror = null;
        h.worker.terminate();
        for (const c of h.calls.values()) c.no(new Error('Worker stopped'));
        h.calls.clear();
      }
    },
  };
}

/** The worker's side. The list of sources is handed in: the engine names none. */
export function answer(sources: readonly JobSource[]): (call: CrewCall) => { reply: CrewReply; move: Transferable[] } {
  return ({ id, source, job, data }) => {
    try {
      const work = sources.find(k => k.id === source)?.jobs?.[job];
      if (!work) throw new Error(`No job '${job}' of '${source}'`);
      const made = work.run(data);
      return { reply: { id, made }, move: arraysOf(made) };
    } catch (e) { return { reply: { id, error: e instanceof Error ? e.stack ?? e.message : String(e) }, move: [] }; }
  };
}
