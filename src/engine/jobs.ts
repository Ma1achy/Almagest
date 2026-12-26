/**
 * Work off the page's thread: one queue for everybody. Asked anew each frame, so what nobody wants any more is never begun; the largest error on the
 * screen goes first. What is made is kept by its record: the same stone asked for twice is made once.
 */

import type { Shelf } from './shelf';

/** One sort of work. `run` sees the record only, and must end by itself. What it hands back is a plain object; its typed arrays are moved, not copied. */
export interface Job<R = any, M extends object = object> { estimateMs: number; run(r: R): M; /** Long work, to be kept between visits (shelf.ts): the version of what makes it. */ keep?: string;
  /** For a maker that holds so much memory that one worker is enough: all jobs with the same word go to the same one. */ alone?(r: R): string | undefined }
/** Whoever has work done: a kind, or the ground. The workers find it by its id in their own list (src/kinds/worker.ts). */
export interface JobSource { id: string; revision?: number; jobs?: Readonly<Record<string, Job>> }
/** Who does the work: the browser's workers (crew.ts), or a test. `size`: how many jobs it takes at once. */
export interface Crew { readonly size: number; readonly hands?: number; available?(alone?: string, sector?: number): boolean;
  /** Everything it holds, for a count of bytes. */ readonly buffers?: unknown;
  /** One job of every worker there is. */ each?(source: string, job: string): Promise<object[]>;
  /** What later jobs need and is too large to go with each: every worker gets it once, before its next job. The last two under a `topic` are kept. */ know?(topic: string, name: string, value: unknown): void;
  run(source: string, job: string, data: unknown, estimateMs: number, alone?: string, sector?: number): Promise<object>; stop(): void }
export interface Done<M extends object = object> { key: string; made: M }
interface Wish { key: string; source: JobSource; job: string; data: unknown; priority: number; sector?: number }

const texts = new WeakMap<object, string>();
/** A record in words, worked out once: records do not change, a changed one is another object. */
export function recordText(data: unknown): string {
  if (typeof data !== 'object' || !data) return JSON.stringify(data);
  let t = texts.get(data);
  if (t === undefined) texts.set(data, t = JSON.stringify(data));
  return t;
}
export const jobKey = (source: JobSource, job: string, data: unknown): string =>
  import.meta.env.DEV && source.revision ? `${source.id}|${job}@${source.revision}|${recordText(data)}` : `${source.id}|${job}|${recordText(data)}`;
/** The memory of the typed arrays of a result. */
export const arraysOf = (made: object): ArrayBuffer[] => [...new Set(Object.values(made).filter(v => ArrayBuffer.isView(v)).map(v => (v as ArrayBufferView).buffer as ArrayBuffer))];
export const madeBytes = (made: object): number => arraysOf(made).reduce((a, b) => a + b.byteLength, 0);

export class Jobs {
  /** Of the frame that is asking now; and what is left of the wishes of the frame before. */
  private asked = new Map<string, Wish>(); private list: Wish[] = [];
  /** Name of a job under way, and whose it is. */
  private running = new Map<string, string>();
  private readonly wanted = new Map<string, ReadonlySet<string>>();
  private readonly failed = new Set<string>();
  private readonly done = new Map<string, Done[]>();
  private readonly hear = new Set<() => void>();
  readonly count = { made: 0, failed: 0 };

  constructor(private readonly crew: Crew, private readonly say: (text: string, error: unknown) => void = (t, e) => console.error(t, e), private readonly shelf?: Shelf) {}

  each(source: JobSource, job: string) { return this.crew.each?.(source.id, job); }

  /** Calls `f` whenever something has come. Returns how to stop that. */
  onDone(f: () => void): () => void { this.hear.add(f); return () => { this.hear.delete(f); }; }

  /** Once a frame, for everything a picture lacks. `priority`: its error on the screen now, px; below 1 for what is not seen yet, more the sooner it will be. */
  ask(source: JobSource, job: string, data: unknown, priority: number, sector?: number): string {
    const key = jobKey(source, job, data), had = this.asked.get(key);
    if (this.running.has(key) || this.failed.has(key) || this.done.get(source.id)?.some(d => d.key === key)) return key;
    if (had) had.priority = Math.max(had.priority, priority); else this.asked.set(key, { key, source, job, data, priority, sector });
    return key;
  }
  retain(source: JobSource, keys: ReadonlySet<string>): void {
    this.wanted.set(source.id, keys);
    this.done.set(source.id, (this.done.get(source.id) ?? []).filter(d => keys.has(d.key)));
    this.list = this.list.filter(w => w.source.id !== source.id || keys.has(w.key));
  }
  /** Ends the asking of `sources` for this frame: their older wishes are forgotten, the new ones join the list. */
  begin(...sources: readonly JobSource[]): void {
    const ids = new Set(sources.map(s => s.id)), mine = (w: Wish) => ids.has(w.source.id), all = [...this.asked.values()];
    this.list = [...this.list.filter(w => !mine(w)), ...all.filter(mine)].sort((a, b) => b.priority - a.priority || (a.key < b.key ? -1 : 1));
    for (const w of all) if (mine(w)) this.asked.delete(w.key);
    this.next();
  }
  /** As many as the crew takes. Also when one ends, from the last wishes, without waiting for a frame. */
  private next(): void {
    while (this.list.length && this.running.size < this.crew.size) {
      const turn = this.turn();
      if (turn < 0) break;
      const w = this.list.splice(turn, 1)[0]!, id = w.source.id;
      const running = this.running;
      running.set(w.key, id);
      const end = () => { this.running.delete(w.key); this.next(); for (const f of this.hear) f(); };
      const { estimateMs, keep, alone } = w.source.jobs![w.job]!;
      const run = () => running === this.running
        ? this.crew.run(id, w.job, w.data, estimateMs, alone?.(w.data), w.sector)
        : Promise.reject(new Error('Work stopped'));
      (keep && this.shelf ? this.shelf.through(`${keep}|${w.key}`, run) : run()).then(made => {
        if (running !== this.running) return;
        if (this.wanted.get(id)?.has(w.key) !== false) {
          let done = this.done.get(id);
          if (!done) this.done.set(id, done = []);
          done.push({ key: w.key, made });
        }
        this.count.made++;
        end();
      }, (error: unknown) => {
        if (running !== this.running) return;
        // The coarser level goes on being drawn. Asked again it would only fail again.
        this.failed.add(w.key); this.count.failed++;
        this.say(`The work '${w.job}' for '${id}' failed; it stays at a coarser level.`, error);
        end();
      });
    }
  }
  /** Whose turn it is: the first of the list, unless its asker holds three quarters of the places and somebody else is waiting. */
  private turn(): number {
    if (this.crew.available?.() === false) return -1;
    const held = new Map<string, number>(), most = Math.max(1, Math.floor(0.75 * (this.crew.hands ?? this.crew.size)));
    for (const id of this.running.values()) held.set(id, (held.get(id) ?? 0) + 1);
    let first = -1, local = -1, steal = -1;
    for (const [i, w] of this.list.entries()) {
      const alone = w.source.jobs![w.job]!.alone?.(w.data);
      if (this.crew.available?.(alone) === false) continue;
      if (first < 0) first = i;
      if ((held.get(w.source.id) ?? 0) >= most) {
        if (local < 0 && this.crew.available?.(alone, w.sector) !== false) local = i;
        continue;
      }
      if (steal >= 0 && this.list[steal]!.source !== w.source) return steal;
      if (this.crew.available?.(alone, w.sector) !== false) return i;
      if (steal < 0) steal = i;
    }
    return steal >= 0 ? steal : local >= 0 ? local : first;
  }
  /** What has come for one asker, up to so many bytes, at least one: in the order of names, so that nothing depends on who was first. */
  take<M extends object = object>(source: JobSource, maxBytes: number): Done<M>[] {
    const all = this.done.get(source.id) ?? [];
    all.sort((a, b) => a.key < b.key ? -1 : 1);
    let n = 0, bytes = 0;
    while (n < all.length && (n === 0 || bytes + madeBytes(all[n]!.made) <= maxBytes)) bytes += madeBytes(all[n++]!.made);
    return all.splice(0, n) as Done<M>[];
  }
  hopeless(key: string): boolean { return this.failed.has(key); }
  get pending() { return this.running.size + this.list.length; }
  /** Nothing this asker wants is still to come. */
  idle(source: JobSource): boolean { return !this.list.some(w => w.source.id === source.id) && ![...this.running.values()].includes(source.id) && !this.done.get(source.id)?.length; }
  /** Tells every worker something once (Crew.know). */
  know(topic: string, name: string, value: unknown): void { this.crew.know?.(topic, name, value); }
  stop(): void {
    this.list = [];
    this.running.clear();
    this.running = new Map();
    this.asked.clear();
    this.done.clear();
    this.wanted.clear();
    this.failed.clear();
    this.hear.clear();
    this.crew.stop();
  }
}
