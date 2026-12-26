import type { Shelf } from './shelf';
import type { Memory } from './memory';
import { madeBytes } from './buffers';
export { arraysOf, madeBytes } from './buffers';

export interface JobPlan<R = any> {
  estimateMs: number;
  keep?: string;
  remember?: boolean;
  alone?(r: R): string | undefined;
  key?(r: R): string;
  move?(r: R): ArrayBuffer[];
}
export interface Job<R = any, M extends object = object> extends JobPlan<R> { run(r: R): M; steps?(r: R): Generator<void, M> }
export interface Plan { id: string; revision?: number; jobs?: Readonly<Record<string, JobPlan>> }
export interface JobSource extends Plan { jobs?: Readonly<Record<string, Job>> }
export interface Slice { ready(): boolean; resume(): void; drop(): void }
export interface Crew {
  readonly size: number;
  readonly hands?: number;
  available?(alone?: string, sector?: number): boolean;
  /** Everything it holds, for a count of bytes. */ readonly buffers?: unknown;
  /** One job of every worker there is. */ each?(source: string, job: string): Promise<object[]>;
  know?(topic: string, name: string, value: unknown): void;
  run(source: string, job: string, data: unknown, estimateMs: number, alone?: string, sector?: number, move?: ArrayBuffer[], pause?: (slice: Slice) => void): Promise<object>;
  stop(): void;
}
export interface Done<M extends object = object> { key: string; made: M }
const urgency = { standing: 6, screen: 5, going: 4, sheet: 3, marked: 2, preview: 1, perhaps: 0 };
export type Reason = keyof typeof urgency;
interface Waiter { reason: Reason; errorPx: number; done(made: object): void; fail(error: unknown): void }
interface Wish {
  key: string; source: Plan; job: string; data: unknown; plan: JobPlan; alone?: string;
  sector?: number; slice?: Slice; priority?: number; waiters: Set<Waiter>;
}
const needed = (w: Wish) => w.priority !== undefined || w.waiters.size > 0;
function rank(w: Wish): number {
  let order = w.priority === undefined ? -1 : w.priority >= 1 ? urgency.screen : urgency.going;
  for (const a of w.waiters) order = Math.max(order, urgency[a.reason]);
  return order;
}
/** Error on the screen without it, px. */
const lack = (w: Wish) => [...w.waiters].reduce((most, { errorPx }) => Math.max(most, errorPx), w.priority ?? 0);
const compare = (a: Wish, b: Wish) => rank(b) - rank(a) || lack(b) - lack(a)
  || a.plan.estimateMs - b.plan.estimateMs || (a.key < b.key ? -1 : 1);

const texts = new WeakMap<object, string>();
export function recordText(data: unknown): string {
  if (typeof data !== 'object' || !data) return JSON.stringify(data);
  let t = texts.get(data);
  if (t === undefined) texts.set(data, t = JSON.stringify(data));
  return t;
}
export function jobKey(source: Plan, job: string, data: unknown): string {
  const version = import.meta.env.DEV && source.revision ? `@${source.revision}` : '';
  return `${source.id}|${job}${version}|${source.jobs?.[job]?.key?.(data) ?? recordText(data)}`;
}
const cancelled = () => new DOMException('Work cancelled', 'AbortError');

export class Jobs {
  private readonly asked = new Map<string, Wish>();
  private readonly pending = new Map<string, Wish>();
  private order?: Wish[];
  private readonly running = new Map<string, Wish>();
  private readonly wanted = new Map<string, ReadonlySet<string>>();
  private readonly failed = new Set<string>();
  private readonly done = new Map<string, Done[]>();
  private readonly hear = new Set<() => void>();
  private stopped = false;
  readonly count = { made: 0, failed: 0 };
  readonly hands: number;

  constructor(private readonly crew: Crew, private readonly say: (text: string, error: unknown) => void = (t, e) => console.error(t, e),
    private readonly shelf?: Shelf, private readonly memory?: Memory) {
    this.hands = crew.hands ?? crew.size;
  }

  /** One job of every worker there is. */
  each(source: Plan, job: string) { return this.crew.each?.(source.id, job); }

  onDone(f: () => void): () => void { this.hear.add(f); return () => { this.hear.delete(f); }; }

  private wish(key: string, source: Plan, job: string, data: unknown): Wish {
    const plan = source.jobs![job]!;
    return { key, source, job, data, plan, alone: plan.alone?.(data), waiters: new Set() };
  }

  peek<T extends object>(source: Plan, job: string, data: unknown): T | undefined {
    return this.memory?.get(jobKey(source, job, data)) as T | undefined;
  }

  request<T extends object>(source: Plan, job: string, data: unknown, reason: Reason, signal?: AbortSignal, errorPx = 0): Promise<T> {
    if (signal?.aborted || this.stopped) return Promise.reject(cancelled());
    const key = jobKey(source, job, data);
    const made = this.memory?.get(key) ?? this.done.get(source.id)?.find(d => d.key === key)?.made;
    if (made) return Promise.resolve(made as T);
    const active = this.running.get(key);
    const w = active ?? this.pending.get(key) ?? this.wish(key, source, job, data);
    return new Promise<T>((resolve, reject) => {
      const leave = () => {
        signal?.removeEventListener('abort', abort);
        w.waiters.delete(waiter);
      };
      const abort = () => {
        leave();
        this.order = undefined;
        if (!needed(w)) { this.pending.delete(key); w.slice?.drop(); }
        reject(cancelled());
      };
      const waiter: Waiter = {
        reason, errorPx, done: value => { leave(); resolve(value as T); }, fail: error => { leave(); reject(error); },
      };
      signal?.addEventListener('abort', abort, { once: true });
      w.waiters.add(waiter);
      if (!active) { this.pending.set(key, w); this.order = undefined; }
      this.next();
    });
  }

  ask(source: JobSource, job: string, data: unknown, priority: number, sector?: number): string {
    const key = jobKey(source, job, data);
    if (this.stopped || this.failed.has(key) || this.done.get(source.id)?.some(d => d.key === key)) return key;
    const w = this.asked.get(key) ?? this.wish(key, source, job, data);
    w.priority = Math.max(w.priority ?? -Infinity, priority);
    if (sector !== undefined) w.sector = sector;
    this.asked.set(key, w);
    return key;
  }

  retain(source: JobSource, keys: ReadonlySet<string>): void {
    this.wanted.set(source.id, keys);
    this.done.set(source.id, (this.done.get(source.id) ?? []).filter(d => keys.has(d.key)));
    for (const [key, w] of this.pending) if (w.source.id === source.id && !keys.has(key)) {
      w.priority = undefined;
      if (!needed(w)) { this.pending.delete(key); w.slice?.drop(); this.order = undefined; }
    }
  }

  begin(...sources: readonly JobSource[]): void {
    const ids = new Set(sources.map(s => s.id));
    this.order = undefined;
    for (const w of this.running.values()) if (ids.has(w.source.id) && !this.asked.has(w.key) && 'steps' in w.plan) w.priority = undefined;
    for (const [key, w] of this.pending) if (ids.has(w.source.id) && !this.asked.has(key)) {
      w.priority = undefined;
      if (!needed(w)) { this.pending.delete(key); w.slice?.drop(); }
    }
    for (const [key, w] of this.asked) if (ids.has(w.source.id)) {
      this.asked.delete(key);
      const had = this.running.get(key) ?? this.pending.get(key);
      if (had) { had.priority = w.priority; if (w.sector !== undefined) had.sector = w.sector; }
      else this.pending.set(key, w);
    }
    this.next();
  }

  private next(): void {
    if (this.stopped || !this.pending.size || this.running.size >= this.hands) return;
    const list = this.order ??= [...this.pending.values()].sort(compare);
    while (list.length && this.running.size < this.hands) {
      const i = this.turn(list);
      if (i < 0) return;
      const w = list.splice(i, 1)[0]!, id = w.source.id, { keep, estimateMs, move } = w.plan;
      this.pending.delete(w.key);
      this.running.set(w.key, w);
      if (w.slice) {
        const slice = w.slice;
        w.slice = undefined;
        slice.resume();
        continue;
      }
      const end = () => {
        if (this.pending.get(w.key) === w) { this.pending.delete(w.key); this.order = undefined; }
        if (this.running.get(w.key) === w) this.running.delete(w.key);
        this.next();
        if (w.priority !== undefined) for (const f of this.hear) f();
      };
      const pause = (slice: Slice) => {
        this.running.delete(w.key);
        if (needed(w) && !this.stopped) {
          w.slice = slice;
          this.order = undefined;
          this.pending.set(w.key, w);
        } else slice.drop();
        this.next();
      };
      const run = () => needed(w) && !this.stopped
        ? this.crew.run(id, w.job, w.data, estimateMs, w.alone, w.sector, move?.(w.data), pause) : Promise.reject(cancelled());
      const cached = this.memory?.get(w.key);
      const result = cached ? Promise.resolve(cached) : keep && this.shelf ? this.shelf.through(`${keep}|${w.key}`, run) : run();
      result.then(made => {
        if (this.stopped) return;
        if (!cached && needed(w) && w.plan.remember) this.memory?.put(w.key, made);
        if (w.priority !== undefined && this.wanted.get(id)?.has(w.key) !== false) {
          const all = this.done.get(id) ?? [];
          all.push({ key: w.key, made }); this.done.set(id, all);
        }
        this.count.made++;
        for (const a of w.waiters) a.done(made);
        end();
      }, (error: unknown) => {
        if (this.stopped) return;
        if (needed(w)) this.count.failed++;
        if (w.priority !== undefined) {
          this.failed.add(w.key);
          this.say(`The work '${w.job}' for '${id}' failed; it stays at a coarser level.`, error);
        }
        for (const a of w.waiters) a.fail(error);
        end();
      });
    }
  }

  private turn(list: Wish[]): number {
    const held = new Map<string, number>(), most = Math.max(1, Math.floor(0.75 * this.hands));
    for (const w of this.running.values()) held.set(w.source.id, (held.get(w.source.id) ?? 0) + 1);
    let first = -1, local = -1, steal = -1;
    for (let i = 0; i < list.length; i++) {
      const w = list[i]!;
      if (w.slice ? !w.slice.ready() : this.crew.available?.(w.alone) === false) continue;
      if (this.hands > 1 && this.running.size === this.hands - 1 && rank(w) <= urgency.marked) continue;
      if (first < 0) first = i;
      if (rank(w) < rank(list[first]!) && (w.waiters.size || list[first]!.waiters.size)) break;
      const match = w.slice || this.crew.available?.(w.alone, w.sector) !== false;
      if ((held.get(w.source.id) ?? 0) >= most) {
        if (local < 0 && match) local = i;
        continue;
      }
      if (steal >= 0 && list[steal]!.source.id !== w.source.id) return steal;
      if (match) return i;
      if (steal < 0) steal = i;
    }
    return steal >= 0 ? steal : local >= 0 ? local : first;
  }

  take<M extends object = object>(source: JobSource, maxBytes: number): Done<M>[] {
    const all = this.done.get(source.id) ?? [];
    all.sort((a, b) => a.key < b.key ? -1 : 1);
    let n = 0, bytes = 0;
    while (n < all.length && (n === 0 || bytes + madeBytes(all[n]!.made) <= maxBytes)) bytes += madeBytes(all[n++]!.made);
    return all.splice(0, n) as Done<M>[];
  }
  hopeless(key: string): boolean { return this.failed.has(key); }
  get active(): number { return this.running.size + this.pending.size; }
  status() {
    return { waiting: this.pending.size, running: this.running.size, requested: this.asked.size, ...this.count };
  }
  idle(source: JobSource): boolean {
    return ![...this.pending.values(), ...this.running.values()].some(w => w.source.id === source.id) && !this.done.get(source.id)?.length;
  }
  know(topic: string, name: string, value: unknown): void { this.crew.know?.(topic, name, value); }
  stop(): void {
    this.stopped = true;
    for (const w of [...this.pending.values(), ...this.running.values()]) for (const a of w.waiters) a.fail(cancelled());
    this.order = undefined;
    this.pending.clear(); this.running.clear(); this.asked.clear(); this.done.clear(); this.wanted.clear(); this.failed.clear(); this.hear.clear(); this.memory?.clear(); this.crew.stop();
  }
}
