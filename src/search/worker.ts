// Search off the main thread. One question at a time: a new one stops the last.
import { openCatalogue } from '../universe/catalogue';
import type { Where } from '../names/place/where';
import type { StarAt } from '../names/place/where';
import type { FieldRequest, fieldService } from './field/service';
import type { FieldPage } from './field/page';
import type { AskFar } from './far-worker';
import { galaxiesOf, sameSky, NONE } from '../universe/common';
import { Tagged, type Asked, type Found, type Open, type Reach, type Rings } from './tagged';
import { Finder, type AskOptions, type Far, type Count, type Hit, type Look, type SceneEntry, type Told } from './find';

export type ToSearch = { do: 'field'; id: number; request: FieldRequest } | { do: 'open'; seed?: number } | { do: 'scenes'; list: SceneEntry[] } | { do: 'move'; to: Look } | { do: 'ask'; id: number; text: string; options?: Omit<AskOptions, 'signal'> } | { do: 'count'; id: number; texts: string[] } | { do: 'stop' } | { do: 'find'; id: number; question: Asked; max?: number } | { do: 'tags'; id: number; question: Asked } | { do: 'about'; id: number; where: Where };
/** `done`: no more for this question. */
export type FromSearch = { page?: FieldPage; id: number; hits: (Hit | Told)[]; count?: Count | null; found?: Found[]; reach?: Reach; open?: Open; done: boolean; error?: string };

/** Asks the worker that makes other galaxies' star fields. One question at a time, as the search itself. */
let helper: Worker | undefined, before: Promise<unknown> = Promise.resolve();
const askFar = <T>(q: AskFar): Promise<T | null> => {
  const mine = before.then(() => new Promise<T | null>(yes => {
    helper ??= new Worker(new URL('./far-worker.ts', import.meta.url), { type: 'module' });
    const w = helper, end = (s: T | null) => { w.onmessage = w.onerror = null; yes(s); };
    w.onmessage = (e: MessageEvent<T | null>) => end(e.data); w.onerror = () => { helper = undefined; w.terminate(); end(null); };
    w.postMessage(q);
  }));
  before = mine; return mine;
};
const far = (universe: number): Far | undefined => typeof Worker === 'undefined' ? undefined : (galaxy, star, how, now) => askFar<StarAt>({ universe, how, now, galaxy, star });
const rings = (universe: number): Rings | undefined => typeof Worker === 'undefined' ? undefined : (l, k) => askFar<StarAt[]>({ universe, how: l.how ?? NONE, now: l.now, galaxy: l.galaxy, ring: { at: l.at, k, ...l.params && { params: l.params } } });
/** `outside`: who has the stars that are not in the picture; else it is asked in a worker of its own. */
export function serveSearch(post: (m: FromSearch) => void, outside?: Rings) {
  let pages: Promise<ReturnType<typeof fieldService>> | undefined;
  let finder = new Finder(null), more = outside, stop: AbortController | undefined, counting: AbortController | undefined;
  let scenes: SceneEntry[] = [];
  return async (m: ToSearch) => {
    const id = 'id' in m ? m.id : 0;
    try {
      switch (m.do) {
        case 'field': {
          pages ??= import('./field/service').then(m => m.fieldService());
          const page = (await pages)(m.request);
          post({ id, hits: [], page, done: true });
          return;
        }
        case 'open': finder = new Finder(openCatalogue({ seed: m.seed }), m.seed, far(m.seed ?? 1)); more = outside ?? rings(m.seed ?? 1); return;
        case 'scenes': scenes = m.list; finder.setScenes(scenes); return;
        case 'move': {
          const how = m.to.how ?? NONE;
          if (!sameSky(how, finder.look?.how ?? NONE)) {
            const seed = finder.seed;
            finder = new Finder(openCatalogue({ seed, causes: galaxiesOf(how) }), seed, far(seed));
            finder.setScenes(scenes);
          }
          finder.move(m.to);
          return;
        }
        case 'stop': stop?.abort(); return;
        // Counting stops for a question, which somebody waits for.
        case 'count': { counting?.abort(); const mine = counting = new AbortController(); post({ id, hits: [], count: await finder.count(m.texts, mine.signal), done: true }); return; }
        // Goes on until it is told to stop, has enough or has looked at all there is. What it found is sent some thirty times a second, the first at once.
        case 'find': {
          stop?.abort(); counting?.abort();
          const mine = stop = new AbortController(), most = Math.min(1e4, Math.max(1, m.max ?? 100)), tagged = new Tagged(finder), look = finder.look, on = !!more && !!look && tagged.inside(m.question); let found: Found[] = [], n = 0, rested = performance.now(), reach: Reach | undefined;
          const tell = (done: boolean) => { post({ id, hits: [], found, ...reach && { reach }, done }); found = []; };
          /** False when it is over: told to stop, or enough. */
          const go = async (all: Iterable<Found | Reach | null>): Promise<boolean> => {
            for (const x of all) {
              if (x && 'id' in x) { found.push(x); if (!n++ || n >= most) tell(false); if (n >= most) return false; } else if (x) reach = x;
              if (performance.now() - rested > 30) { if (found.length || reach) tell(false); await new Promise(r => setTimeout(r, 0)); rested = performance.now(); if (mine.signal.aborted) return false; }
            }
            return true;
          };
          // First the stars of the picture, which are at hand; then ring by ring those that are not, by the same names and seeds.
          if (await go(tagged.find(m.question, on)) && on) for (let k = 0; ; k++) { const stars = await more!(look!, k); if (mine.signal.aborted) break; if (!stars || !await go(tagged.ring(m.question, stars, k))) { if (!stars && reach) reach = { ...reach, done: true }; break; } if (reach?.done) break; }
          tell(true); return;
        }
        case 'tags': {
          counting?.abort(); const mine = counting = new AbortController(), g = new Tagged(finder).open(m.question); let rested = performance.now();
          for (;;) { const x = g.next(); if (x.done) { post({ id, hits: [], open: x.value, done: true }); return; } if (performance.now() - rested > 8) { await new Promise(r => setTimeout(r, 0)); rested = performance.now(); if (mine.signal.aborted) { post({ id, hits: [], done: true }); return; } } }
        }
        case 'about': { const h = finder.about(m.where); post({ id, hits: h ? [h] : [], done: true }); return; }
        case 'ask': {
          stop?.abort(); counting?.abort();
          const mine = stop = new AbortController();
          for await (const h of finder.ask(m.text, { ...m.options, signal: mine.signal })) { if (mine.signal.aborted) break; post({ id, hits: [h], done: false }); }
          post({ id, hits: [], done: true });
        }
      }
    } catch (e) { post({ id, hits: [], done: true, error: e instanceof Error ? e.message : String(e) }); }
  };
}
export interface Port { postMessage(m: unknown): void; onmessage: ((e: { data: FromSearch }) => void) | null; terminate?(): void }
/** The page's side: `for await (const hit of client.ask('ringed planet'))`. Asking again ends the question before. */
export class SearchClient {
  private next = 1; private now: { id: number; push(m: FromSearch): void } | undefined; private waits = new Map<number, (m: FromSearch) => void>();
  constructor(private readonly port: Port, seed = 1) {
    port.onmessage = ({ data }) => { const w = this.waits.get(data.id); if (w) { this.waits.delete(data.id); w(data); } else if (this.now?.id === data.id) this.now.push(data); };
    this.send({ do: 'open', seed });
  }
  private send(m: ToSearch) { this.port.postMessage(m); }
  scenes(list: SceneEntry[]) { this.send({ do: 'scenes', list }); }
  move(to: Look) { this.send({ do: 'move', to }); }
  field(request: FieldRequest) {
    return new Promise<FieldPage>((yes, no) => {
      const id = this.next++;
      this.waits.set(id, m => m.page ? yes(m.page) : no(new Error(m.error)));
      this.send({ do: 'field', id, request });
    });
  }
  about(where: Where) { return new Promise<Hit | null>(yes => { const id = this.next++; this.waits.set(id, m => yes((m.hits[0] as Hit | undefined) ?? null)); this.send({ do: 'about', id, where }); }); }
  /** How many of each kind there are round here; null when that cannot be said, or a question came first. */
  count(texts: string[]) { return new Promise<Count | null>(yes => { const id = this.next++; this.waits.set(id, m => yes(m.count ?? null)); this.send({ do: 'count', id, texts }); }); }
  /** What each tag would still show; null when a question came first. */
  open(question: Asked) { return new Promise<Open | null>(yes => { const id = this.next++; this.waits.set(id, m => yes(m.open ?? null)); this.send({ do: 'tags', id, question }); }); }
  stop() { this.send({ do: 'stop' }); this.now?.push({ id: this.now.id, hits: [], done: true }); }
  close() { this.stop(); this.port.terminate?.(); }
  async *ask(text: string, options?: Omit<AskOptions, 'signal'>): AsyncGenerator<Hit | Told> { for await (const m of this.stream(id => ({ do: 'ask', id, text, options }))) yield* m.hits; }
  /** Things with these tags, the nearest of each sort first, and how far it has looked. Without `max` it ends at a hundred. */
  async *find(question: Asked, options: { max?: number } = {}): AsyncGenerator<Found | { reach: Reach }> { for await (const m of this.stream(id => ({ do: 'find', id, question, ...options }))) { yield* m.found ?? []; if (m.reach) yield { reach: m.reach }; } }
  private async *stream(ask: (id: number) => ToSearch): AsyncGenerator<FromSearch> {
    this.now?.push({ id: this.now.id, hits: [], done: true });
    const id = this.next++, queue: FromSearch[] = []; let wake: (() => void) | undefined;
    this.now = { id, push: m => { queue.push(m); wake?.(); } };
    this.send(ask(id));
    try {
      for (;;) {
        while (!queue.length) await new Promise<void>(r => { wake = r; });
        const m = queue.shift()!;
        yield m;
        if (m.error) throw new Error(m.error);
        if (m.done) return;
      }
    } finally { if (this.now?.id === id) { this.now = undefined; this.send({ do: 'stop' }); } }
  }
}
const here = globalThis as unknown as { WorkerGlobalScope?: unknown; postMessage(m: unknown, transfer?: Transferable[]): void; onmessage: ((e: { data: ToSearch }) => void) | null };
if (here.WorkerGlobalScope) { const answer = serveSearch(m => {
  const p = m.page;
  here.postMessage(m, p ? [p.positions.buffer, p.values.buffer, p.rgba.buffer] : []);
}); here.onmessage = e => { answer(e.data).catch((x: unknown) => here.postMessage({ id: (e.data as { id?: number } | null)?.id ?? 0, hits: [], done: true, error: x instanceof Error ? x.message : String(x) })); }; }
