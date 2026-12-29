// Search off the main thread. One question at a time: a new one stops the last.
import { openCatalogue } from '../universe/catalogue';
import type { Where } from '../names/where';
import type { StarAt } from '../names/where';
import type { AskFar } from './far-worker';
import { Finder, type AskOptions, type Far, type Count, type Hit, type Look, type SceneEntry, type Told } from './find';

export type ToSearch = { do: 'open'; seed?: number } | { do: 'scenes'; list: SceneEntry[] } | { do: 'move'; to: Look } | { do: 'ask'; id: number; text: string; options?: Omit<AskOptions, 'signal'> } | { do: 'count'; id: number; texts: string[] } | { do: 'stop' } | { do: 'about'; id: number; where: Where };
/** `done`: no more for this question. */
export type FromSearch = { id: number; hits: (Hit | Told)[]; count?: Count | null; done: boolean; error?: string };

/** Asks the worker that makes other galaxies' star fields. One question at a time, as the search itself. */
let helper: Worker | undefined, before: Promise<unknown> = Promise.resolve();
const far = (universe: number): Far | undefined => typeof Worker === 'undefined' ? undefined : (galaxy, star, how) => {
  const mine = before.then(() => new Promise<StarAt | null>(yes => {
    helper ??= new Worker(new URL('./far-worker.ts', import.meta.url), { type: 'module' });
    const w = helper, end = (s: StarAt | null) => { w.onmessage = w.onerror = null; yes(s); };
    w.onmessage = (e: MessageEvent<StarAt | null>) => end(e.data); w.onerror = () => { helper = undefined; w.terminate(); end(null); };
    w.postMessage({ universe, how, galaxy, star } satisfies AskFar);
  }));
  before = mine; return mine;
};
export function serveSearch(post: (m: FromSearch) => void) {
  let finder = new Finder(null), stop: AbortController | undefined, counting: AbortController | undefined;
  return async (m: ToSearch) => {
    const id = 'id' in m ? m.id : 0;
    try {
      switch (m.do) {
        case 'open': finder = new Finder(openCatalogue({ seed: m.seed }), m.seed, far(m.seed ?? 1)); return;
        case 'scenes': finder.setScenes(m.list); return;
        case 'move': finder.move(m.to); return;
        case 'stop': stop?.abort(); return;
        // Counting stops for a question, which somebody waits for.
        case 'count': { counting?.abort(); const mine = counting = new AbortController(); post({ id, hits: [], count: await finder.count(m.texts, mine.signal), done: true }); return; }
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
  about(where: Where) { return new Promise<Hit | null>(yes => { const id = this.next++; this.waits.set(id, m => yes((m.hits[0] as Hit | undefined) ?? null)); this.send({ do: 'about', id, where }); }); }
  /** How many of each kind there are round here; null when that cannot be said, or a question came first. */
  count(texts: string[]) { return new Promise<Count | null>(yes => { const id = this.next++; this.waits.set(id, m => yes(m.count ?? null)); this.send({ do: 'count', id, texts }); }); }
  stop() { this.send({ do: 'stop' }); this.now?.push({ id: this.now.id, hits: [], done: true }); }
  close() { this.stop(); this.port.terminate?.(); }
  async *ask(text: string, options?: Omit<AskOptions, 'signal'>): AsyncGenerator<Hit | Told> {
    this.now?.push({ id: this.now.id, hits: [], done: true });
    const id = this.next++, queue: FromSearch[] = []; let wake: (() => void) | undefined;
    this.now = { id, push: m => { queue.push(m); wake?.(); } };
    this.send({ do: 'ask', id, text, options });
    try {
      for (;;) {
        while (!queue.length) await new Promise<void>(r => { wake = r; });
        const m = queue.shift()!;
        yield* m.hits;
        if (m.error) throw new Error(m.error);
        if (m.done) return;
      }
    } finally { if (this.now?.id === id) { this.now = undefined; this.send({ do: 'stop' }); } }
  }
}
const here = globalThis as unknown as { WorkerGlobalScope?: unknown; postMessage(m: unknown): void; onmessage: ((e: { data: ToSearch }) => void) | null };
if (here.WorkerGlobalScope) { const answer = serveSearch(m => here.postMessage(m)); here.onmessage = e => { answer(e.data).catch((x: unknown) => here.postMessage({ id: (e.data as { id?: number } | null)?.id ?? 0, hits: [], done: true, error: x instanceof Error ? x.message : String(x) })); }; }
