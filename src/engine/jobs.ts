import { Setbacks } from './jobs/setbacks';
import type { Shelf } from './memory/shelf';
import type { Memory } from './memory/usage';
import { madeBytes } from './memory/buffers';
export { arraysOf, madeBytes } from './memory/buffers';

export interface JobPlan<R = any> {
  estimateMs: number;
  hungMs?: number;
  keep?: string;
  remember?: boolean;
  alone?(r: R): string | undefined;
  key?(r: R): string;
  sector?(r: R): number;
  move?(r: R): ArrayBuffer[];
}
export interface Job<R = any, M extends object = object> extends JobPlan<R> { run(r: R): M; steps?(r: R): Generator<void | object, M> }
export interface Plan { id: string; revision?: number; jobs?: Readonly<Record<string, JobPlan>>;
  /** Work that a worker of its own does, in this queue's order. */ run?(job: string, data: unknown): Promise<object> }
export interface JobSource extends Plan { jobs?: Readonly<Record<string, Job>> }
export interface Slice { ready(): boolean; resume(): void; drop(): void }
export interface Crew {
  readonly size: number;
  readonly hands?: number;
  available?(alone?: string, sector?: number): boolean;
  /** Everything it holds, for a count of bytes. */ readonly buffers?: unknown;
  /** One job of every worker there is. */ each?(source: string, job: string): Promise<object[]>;
  /** Short jobs may lie at so many hands. */ spare?(hands: number): void;
  /** Whether a worker can take so short a job behind what it does. */ ahead?(source: string, job: string, estimateMs: number): boolean;
  know?(topic: string, name: string, value: unknown): void;
  /** Starts all workers now, so that none has to load when its first job is due. */
  open?(): void;
  run(source: string, job: string, data: unknown, estimateMs: number, alone?: string, sector?: number, move?: ArrayBuffer[], pause?: (slice: Slice, part?: object) => void, hungMs?: number): Promise<object>;
  stop(): void;
}
export interface AskedJob { source: string; job: string; state: 'running' | 'waiting'; why: string; errorPx: number; estimateMs: number }
export interface Done<M extends object = object> { key: string; made: M; part?: true }
const urgency = { standing: 6, screen: 5, going: 4, sheet: 3, marked: 2, preview: 1, perhaps: 0 };
export type Reason = keyof typeof urgency;
interface Waiter { reason: Reason; errorPx(): number; done(made: object): void; fail(error: unknown): void }
interface Wish {
  key: string; source: Plan; job: string; data: unknown; plan: JobPlan; alone?: string;
  sector?: number; slice?: Slice; priority?: number; waiters: Set<Waiter>;
  late?: boolean;
  /** It may wait at a worker behind others. */ short: boolean;
  since?: number;
}
/** Jobs of at most so many ms are handed out ahead, to wait at the workers. */
export const SHORT_MS = 10;
const needed = (w: Wish) => w.priority !== undefined || w.waiters.size > 0;
/** Below this error, px, a job is for an eye that has not come yet. */
export const PERHAPS_PX = 0.05;
function rank(w: Wish): number {
  let order = w.priority === undefined ? -1 : w.priority >= 1 ? urgency.screen : w.priority >= PERHAPS_PX ? urgency.going : urgency.perhaps;
  for (const a of w.waiters) order = Math.max(order, urgency[a.reason]);
  return order;
}
/** Error on the screen without it, px. */
const lack = (w: Wish) => [...w.waiters].reduce((most, { errorPx }) => Math.max(most, errorPx()), w.priority ?? 0);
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

const SHORTS_SHARE = 4;

export class Jobs {
  private readonly asked = new Map<string, Wish>();
  private readonly pending = new Map<string, Wish>();
  /** Pending ones in order: those that need a worker to themselves, and the short ones. */
  private longs?: Wish[]; private shorts?: Wish[];
  private waiting = 0; private long = 0;
  private readonly running = new Map<string, Wish>();
  private readonly wanted = new Map<string, ReadonlySet<string>>();
  private readonly setbacks = new Setbacks();
  private readonly due = new Set<ReturnType<typeof setTimeout>>();
  private readonly done = new Map<string, Done[]>();
  private readonly hear = new Set<() => void>();
  private stopped = false;
  private nowMs?: number;
  /** Whether any short job was ever asked for. */
  private short = false;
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
    const alone = plan.alone?.(data), short = !!this.crew.ahead && plan.estimateMs <= SHORT_MS && alone === undefined;
    this.short ||= short;
    return { key, source, job, data, plan, alone, short, sector: plan.sector?.(data), waiters: new Set(), since: this.nowMs };
  }

  peek<T extends object>(source: Plan, job: string, data: unknown): T | undefined {
    return this.memory?.get(jobKey(source, job, data)) as T | undefined;
  }

  request<T extends object>(source: Plan, job: string, data: unknown, reason: Reason, signal?: AbortSignal, errorPx = () => 0): Promise<T> {
    if (signal?.aborted || this.stopped) return Promise.reject(cancelled());
    const key = jobKey(source, job, data);
    const made = this.memory?.get(key) ?? this.done.get(source.id)?.find(d => d.key === key && !d.part)?.made;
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
        this.reorder(w);
        if (!needed(w)) { this.unpend(w); w.slice?.drop(); }
        reject(cancelled());
      };
      const waiter: Waiter = {
        reason, errorPx, done: value => { leave(); resolve(value as T); }, fail: error => { leave(); reject(error); },
      };
      signal?.addEventListener('abort', abort, { once: true });
      w.waiters.add(waiter);
      if (!active) this.pend(w);
      // A short one more makes no room for a long one.
      if (w.short) this.startShort(); else this.next();
    });
  }

  ask(source: JobSource, job: string, data: unknown, priority: number, sector?: number, late = false): string {
    const key = jobKey(source, job, data);
    if (this.stopped || this.setbacks.waits(key) || this.done.get(source.id)?.some(d => d.key === key && !d.part)) return key;
    const w = this.asked.get(key) ?? this.wish(key, source, job, data);
    w.priority = Math.max(w.priority ?? -Infinity, priority);
    w.late = late;
    if (sector !== undefined) w.sector = sector;
    this.asked.set(key, w);
    return key;
  }

  retain(source: JobSource, keys: ReadonlySet<string>): void {
    this.wanted.set(source.id, keys);
    this.done.set(source.id, (this.done.get(source.id) ?? []).filter(d => keys.has(d.key)));
    for (const [key, w] of this.pending) if (w.source.id === source.id && !keys.has(key)) {
      w.priority = undefined;
      if (!needed(w)) { this.unpend(w); w.slice?.drop(); }
    }
  }

  begin(...sources: readonly JobSource[]): void {
    const ids = new Set(sources.map(s => s.id));
    this.longs = this.shorts = undefined;
    for (const w of this.running.values()) if (ids.has(w.source.id) && !this.asked.has(w.key) && 'steps' in w.plan) w.priority = undefined;
    for (const [key, w] of this.pending) if (ids.has(w.source.id) && !this.asked.has(key)) {
      w.priority = undefined;
      if (!needed(w)) { this.unpend(w); w.slice?.drop(); }
    }
    for (const [key, w] of this.asked) if (ids.has(w.source.id)) {
      this.asked.delete(key);
      const had = this.running.get(key) ?? this.pending.get(key);
      if (had) { had.priority = w.priority; had.late = w.late; if (w.sector !== undefined) had.sector = w.sector; }
      else this.pend(w);
    }
    this.next();
  }

  private pend(w: Wish): void {
    if (this.pending.get(w.key) !== w) { this.pending.set(w.key, w); if (w.short) this.waiting++; }
    else if (w.short) this.shorts = this.shorts?.filter(x => x !== w); else this.longs = this.longs?.filter(x => x !== w);
    const list = w.short ? this.shorts : this.longs;
    if (!list) return;
    let low = 0, high = list.length;
    while (low < high) { const mid = low + high >> 1; if (compare(list[mid]!, w) <= 0) low = mid + 1; else high = mid; }
    list.splice(low, 0, w);
  }
  private unpend(w: Wish): void {
    if (this.pending.get(w.key) !== w) return;
    this.pending.delete(w.key);
    if (w.short) this.waiting--;
    this.reorder(w);
  }
  private reorder(w: Wish): void { if (w.short) this.shorts = undefined; else this.longs = undefined; }
  turned() { this.shorts = this.longs = undefined; }
  private rest(w: Wish): void {
    if (this.running.get(w.key) !== w) return;
    this.running.delete(w.key);
    if (!w.short) this.long--;
  }
  private pendingOf(short: boolean): Wish[] { return [...this.pending.values()].filter(w => w.short === short).sort(compare); }

  private next(): void { this.startLong(); this.startShort(); }

  private startLong(): void {
    if (this.stopped || this.pending.size === this.waiting) return;
    const list = this.longs ??= this.pendingOf(false);
    while (list.length && this.busy < this.hands) {
      const i = this.turn(list);
      if (i < 0 || this.hands === 1 && this.outranked(list[i]!)) break;
      this.start(list.splice(i, 1)[0]!);
    }
    this.crew.spare?.(this.hands - this.long - this.longNext());
  }
  private outranked(w: Wish): boolean {
    if (this.shortsDue <= 0) return false;
    const [first] = this.shorts ??= this.pendingOf(true);
    return !!first && compare(first, w) < 0;
  }
  private shortsDue = 0;
  private startShort(): void {
    if (this.stopped || !this.waiting) return;
    const list = this.shorts ??= this.pendingOf(true);
    for (;;) {
      const i = list.findIndex(w => this.crew.ahead!(w.source.id, w.job, w.plan.estimateMs));
      if (i < 0) return;
      this.start(list.splice(i, 1)[0]!);
    }
  }

  private start(w: Wish): void {
    const id = w.source.id, { keep, estimateMs, hungMs, move } = w.plan;
    this.pending.delete(w.key);
    if (w.short) { this.waiting--; this.shortsDue -= estimateMs; } else { this.long++; this.shortsDue = SHORTS_SHARE * ('steps' in w.plan ? Math.min(estimateMs, SHORT_MS) : estimateMs); }
    this.running.set(w.key, w);
    if (w.slice) {
      const slice = w.slice;
      w.slice = undefined;
      slice.resume();
      return;
    }
    const end = () => {
      this.unpend(w);
      this.rest(w);
      // The worker is free for a long one only if nothing else lies with it.
      if (!w.short || this.crew.available?.() !== false) this.startLong();
      this.startShort();
      if (w.priority !== undefined) for (const f of this.hear) f();
    };
    const pause = (slice: Slice, part?: object) => {
      this.rest(w);
      if (part && w.priority !== undefined && !this.stopped && this.wanted.get(id)?.has(w.key) !== false) {
        const all = this.done.get(id) ?? [];
        all.push({ key: w.key, made: part, part: true }); this.done.set(id, all);
        for (const f of this.hear) f();
      }
      if (needed(w) && !this.stopped) {
        w.slice = slice;
        this.pend(w);
      } else slice.drop();
      this.next();
    };
    const run = () => needed(w) && !this.stopped
      ? w.source.run?.(w.job, w.data) ?? this.crew.run(id, w.job, w.data, estimateMs, w.alone, w.sector, move?.(w.data), pause, hungMs) : Promise.reject(cancelled());
    const cached = this.memory?.get(w.key);
    const result = cached ? Promise.resolve(cached) : keep && this.shelf ? this.shelf.through(`${keep}|${w.key}`, run) : run();
    result.then(made => {
      if (this.stopped) return;
      if (!cached && w.plan.remember) this.memory?.put(w.key, made);
      if (w.priority !== undefined && this.wanted.get(id)?.has(w.key) !== false) {
        const all = this.done.get(id) ?? [];
        all.push({ key: w.key, made }); this.done.set(id, all);
        this.setbacks.over(w.key);
      }
      this.count.made++;
      for (const a of w.waiters) a.done(made);
      end();
    }, (error: unknown) => {
      if (this.stopped) return;
      if (needed(w)) this.count.failed++;
      if (w.priority !== undefined) {
        const again = setTimeout(() => { this.due.delete(again); for (const f of this.hear) f(); }, this.setbacks.add(w.key, String(error)) + 1);
        this.due.add(again);
        this.say(`The work '${w.job}' for '${id}' failed; it stays at a coarser level until another try.`, error);
      }
      for (const a of w.waiters) a.fail(error);
      end();
    });
  }

  /** Hands that are taken. Where short jobs wait at the workers those do not count, and one hand is kept for them once there have been any, half of all while one waits here: a long job would hold them up. */
  private get busy(): number {
    return this.long + (this.short ? Math.min(this.waiting ? Math.floor(this.hands / 2) : 1, this.hands - 1) : 0);
  }
  private perhapsLeft(): number {
    // What may never be seen takes no more than half of them: a long job is not taken back.
    let left = Math.floor(this.hands / 2);
    for (const w of this.running.values()) if (rank(w) === urgency.perhaps) left--;
    return left;
  }
  /** Long jobs that `turn` would hand out now if every hand were empty. */
  private longNext(): number {
    const room = this.hands - this.busy;
    let perhaps = this.perhapsLeft(), late = this.lateLeft(), next = 0;
    for (const w of this.pending.values()) {
      if (next >= room) break;
      if (w.short || rank(w) === urgency.perhaps && perhaps-- <= 0 || this.isLate(w) && late-- <= 0) continue;
      next++;
    }
    return next;
  }

  private isLate(w: Wish): boolean { return !!w.late && !w.waiters.size; }
  private lateLeft(): number {
    let left = this.hands > 1 ? this.hands - 1 : 1;
    for (const w of this.running.values()) if (this.isLate(w)) left--;
    return left;
  }

  private turn(list: Wish[]): number {
    const held = new Map<string, number>(), most = Math.max(1, Math.floor(0.75 * this.hands));
    for (const w of this.running.values()) held.set(w.source.id, (held.get(w.source.id) ?? 0) + 1);
    const perhaps = this.perhapsLeft(), late = this.hands > 1 ? this.lateLeft() : 1;
    const last = this.hands > 1 && this.busy === this.hands - 1;
    let first = -1, local = -1, steal = -1;
    for (let i = 0; i < list.length; i++) {
      const w = list[i]!;
      if (w.slice ? !w.slice.ready() : this.crew.available?.(w.alone) === false) continue;
      if (last && rank(w) <= urgency.marked && !(this.short && rank(w) === urgency.perhaps)) continue;
      if (this.hands > 1 && perhaps <= 0 && rank(w) === urgency.perhaps) continue;
      if (late <= 0 && this.isLate(w)) continue;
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
  /** It failed, and is not tried again yet. */
  hopeless(key: string): boolean { return this.setbacks.waits(key); }
  /** What goes on failing. */
  get faults() { return this.setbacks.told; }
  get active(): number { return this.running.size + this.pending.size; }
  stamp(nowMs: number) {
    this.nowMs = nowMs;
    for (const map of [this.running, this.pending]) for (const w of map.values()) w.since ??= nowMs;
  }
  *wishes() {
    const now = this.nowMs ?? 0;
    for (const [running, map] of [[true, this.running], [false, this.pending]] as const) for (const w of map.values())
      yield { key: w.key, short: w.short, source: w.source.id, job: w.job, data: w.data, waitedMs: now - (w.since ?? now), askedPx: lack(w), askedBy: [...w.waiters].map(a => a.reason),
        state: running ? 'at a worker' : !w.slice ? 'waiting for a hand' : w.slice.ready() ? 'resting, its worker free' : 'resting, its worker busy' };
  }
  get retries() { return this.setbacks.retries; }
  status() {
    return { waiting: this.pending.size, running: this.running.size, requested: this.asked.size, ...this.count };
  }
  list(): AskedJob[] {
    const say = (wish: Wish, state: AskedJob['state']): AskedJob => {
      const reasons = Array.from(wish.waiters, w => w.reason).sort((a, b) => urgency[b] - urgency[a]);
      return { source: wish.source.id, job: wish.job, state, why: reasons[0] ?? 'soon', errorPx: lack(wish), estimateMs: wish.plan.estimateMs };
    };
    return [...Array.from(this.running.values(), w => say(w, 'running')), ...Array.from(this.pending.values(), w => say(w, 'waiting'))];
  }
  idle(source: JobSource): boolean {
    return ![...this.pending.values(), ...this.running.values()].some(w => w.source.id === source.id) && !this.done.get(source.id)?.length;
  }
  know(topic: string, name: string, value: unknown): void { this.crew.know?.(topic, name, value); }
  open(): void { this.crew.open?.(); }
  stop(): void {
    this.stopped = true;
    for (const t of this.due) clearTimeout(t);
    for (const w of [...this.pending.values(), ...this.running.values()]) for (const a of w.waiters) a.fail(cancelled());
    this.longs = this.shorts = undefined; this.waiting = this.long = 0;
    this.pending.clear(); this.running.clear(); this.asked.clear(); this.done.clear(); this.wanted.clear(); this.setbacks.clear(); this.hear.clear(); this.memory?.clear(); this.crew.stop();
  }
}
