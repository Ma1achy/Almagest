import type { PlaceAsked, UniverseAsked } from '../../../universe/address/faces';
import { lawsOf } from '../../../core/runtime/build';
import { piecePart } from '../../../core/tape/pieces';
import { profileMs } from '../../../core/tape/profile';
import { canWait, givesWay, canStart, chance, compare, inTurn, isAhead, isFirstForm, lack, leads, pressed, needed, order, rank, roomForUnseen, roomToWait, unseen, reasonOf, SHORT_MS, urgency, type Errand, type Reason } from './priority';
export { PERHAPS_PX, SHORT_MS, type Reason } from './priority';
import { tellDear } from '../../../core/tape/dear';
import { dearWork, handMarks, makerMs, workedFromMs, WorkMeasures } from './measure';
import { noteFault } from '../../../core/workers/spawn';
import { Setbacks } from './setbacks';
import { Refusals } from './refusals';
import { WorkTimeline } from './timeline';
import type { WorkState } from '../memory/port';
import type { WorkShelf } from '../memory/shelf';
import { pieceBytes, type Memory } from '../memory/usage';
import { offeredName } from '../memory/offered';
import { madeBytes } from '../memory/buffers';
export { arraysOf, arraysToGive, madeBytes } from '../memory/buffers';

export interface Piece {
  level: number;
  parent?: string;
  span: string;
  inputs: readonly string[];
}
export interface Opened { readonly opened?: readonly string[]; readonly systems?: readonly string[] }
export interface WorldOf { readonly universe: UniverseAsked; readonly address: PlaceAsked['address']; readonly ticks: string }
export interface JobPlan<R = unknown> {
  world?(r: R): WorldOf | undefined;
  estimateMs: number;
  on?(r: R): object;
  openingMs?(data: R): number | undefined;
  hungMs?: number;
  opens?: number;
  // source: OURS, a plan without its maker says here that the work can be put aside, so that hands at rest may begin it
  inPieces?: true;
  atRest?: true;
  afterGround?: true;
  sliceMs?(data: R): number;
  // source: OURS, set for the cheap true form that a kind shows before its fine ones
  first?: true;
  // source: OURS, set instead where a kind makes its coarse and its fine forms by one job
  isFirst?(data: R): boolean;
  keep?: string;
  // source: OURS, work that leaves its hand ready and answers nothing else has nothing to keep
  readies?: true;
  // source: OURS, an answer about a few seconds that will not come back is not kept on disk; the plan says why, for how many seconds it holds and how many bytes it has at least, and tests/unit/engine/run/jobs/dear-work.test.ts holds it to that
  passes?: { readonly why: string; readonly holdsS: number; readonly leastBytes: number };
  // source: OURS, an answer whose key holds the eye is seldom asked for twice, and has a small share of the shelf to itself
  ofView?: true;
  into?: string;
  remember?: boolean;
  piece?(r: R): Piece;
  alone?(r: R): string | undefined;
  key?(r: R): string;
  sector?(r: R): number;
  shared?: string;
  move?(r: R): ArrayBuffer[];
  tells?(r: R, made: object): { readonly topic: string; readonly name: string; readonly value: unknown } | undefined;
  // source: OURS, a plan that comes with its maker tells here that the work is made in steps
  steps?(r: R): unknown;
}
export class Until { constructor(readonly end: Promise<unknown>) {} }
export type Steps<M> = Generator<void | object, M> | AsyncGenerator<void | object, M>;
export interface Job<R = unknown, M extends object = object> extends JobPlan<R> { run(r: R): M; steps?(r: R): Steps<M> }
export interface Plan { id: string; ground?: boolean; revision?: number; jobs?: Readonly<Record<string, JobPlan>>;
    run?(job: string, data: unknown, errorPx?: number): Promise<object> }
export interface JobSource extends Plan { jobs?: Readonly<Record<string, Job>> }
export interface Slice { ready(): boolean; resume(): void; drop(): void }
export interface Crew {
  readonly size: number;
  readonly hands?: number;
  available?(alone?: string, sector?: number, leads?: boolean, unbroken?: boolean): boolean;
    readonly buffers?: unknown;
    each?(source: string, job: string): Promise<object[]>;
    spare?(hands: number): void;
    ahead?(source: string, job: string, estimateMs: number): boolean;
    behind?(): boolean;
  know?(topic: string, name: string, value: unknown): void;
  open?(): void;
  run(
    source: string,
    job: string,
    data: unknown,
    estimateMs: number,
    alone?: string,
    sector?: number,
    move?: ArrayBuffer[],
    pause?: (slice: Slice, part?: object) => void,
    hungMs?: number,
    shared?: string,
    behind?: boolean,
    through?: (stop: () => void) => void,
    unbroken?: boolean,
    first?: boolean,
    // source: OURS, told for work that is made in slices: whether the picture still lacks it, so that nothing in one piece takes its hand in a pause
    lacked?: () => boolean
  ): Promise<object>;
  stop(): void;
}
export interface AskedJob { source: string; job: string; state: 'running' | 'waiting'; why: string; errorPx: number; estimateMs: number }
export interface Done<M extends object = object> { key: string; made: M; part?: true; priority?: number }
interface Waiter { reason: Reason; errorPx(): number; readonly ownPx?: () => number; done(made: object): void; fail(error: unknown): void }
export interface Wish {
  key: string; source: Plan; job: string; data: unknown; plan: JobPlan; alone?: string;
  sector?: number; slice?: Slice; priority?: number; waiters: Set<Waiter>;
  late?: boolean;
  screen?: boolean;
  short: boolean;
  apart?: boolean;
  behind?: boolean;
  stop?(): void;
  since?: number;
  askedMs?: number;
  begunMs?: number;
  startedMs?: number;
  spentMs?: number;
  store?: 'reading' | 'read';
  telling?: true;
  kind?: string;
}
const placeAsked = (data: unknown, errand: Errand): string | undefined => {
  const { address, question } = (typeof data === 'object' && data || {}) as { address?: unknown; question?: { address?: unknown } }, of = typeof errand === 'string' ? question?.address ?? address : errand.of;
  return typeof of === 'string' ? of : undefined;
};
const setAside = (w: Wish) => w.store === 'reading' || !!w.telling;
// source: OURS, a piece of a picture; what takes longer would hold up a more wanted one too long
const MOST_BEHIND_MS = 200;
const texts = new WeakMap<object, string>();
export function recordText(data: unknown): string {
  if (typeof data !== 'object' || !data) return JSON.stringify(data);
  let t = texts.get(data);
  if (t === undefined) texts.set(data, t = JSON.stringify(data));
  return t;
}
export function jobKey(source: Plan, job: string, data: unknown): string {
  const version = source.revision ? `@${source.revision}` : '';
  const plan = source.jobs?.[job], place = plan?.key?.(data) ?? recordText(data);
  const piece = plan?.piece?.(data);
  const key = piece ? JSON.stringify([place, piece.level, piece.span, piece.inputs, piece.parent]) : place;
  return `${source.id}|${job}${version}|${key}`;
}
const no = (answer: unknown) => !!answer && typeof answer === 'object' && 'ok' in answer && answer.ok === false;
const refused = (made: object) => no(made) || 'result' in made && no(made.result);
export const shelfName = (source: string, keep: string, key: string) => `${lawsOf(source)}|${offeredName(keep, key)}`;
const nameOnShelf = (source: Plan, { keep }: JobPlan, key: string) => shelfName(source.id, keep!, key);
const UNREAD = 'Saved work cannot be read. It will be made again.';
export const workCancelled = Object.freeze(new DOMException('Work cancelled', 'AbortError'));

const SHORTS_SHARE = 4;
// source: a read of the store and its copies take some 5 ms, a write three times that; what is made sooner is made again
export const DEAR_MS = 20;
// source: galaxyJobs.made, the longest that a guess may hold a worker that nobody can call back
const LONGEST_GUESS_MS = 5000;

// source: OURS, the longest way of work leaves a third of the hands to the ground that already shows
const LEADS_SHARE = 2 / 3;
// source: OURS, two batches of the chip, one at work and one to follow
const MOST_APART = 32;

const starPart = (address: string) => address.split('>', 2).join('>');

export class Jobs {
  private readonly asked = new Map<string, Wish>();
  private readonly pending = new Map<string, Wish>();
  private longs?: Wish[]; private shorts?: Wish[];
  private waiting = 0; private long = 0;
  private readonly running = new Map<string, Wish>();
  private readonly wanted = new Map<string, ReadonlySet<string>>();
  private readonly setbacks = new Setbacks();
  private readonly done = new Map<string, Done[]>();
  private readonly hear = new Set<() => void>();
  private stopped = false;
  private hidden = false;
  readonly measures = new WorkMeasures();
  readonly timeline = new WorkTimeline();
  readonly refusals = new Refusals();
  private nowMs?: number;
  private short = false;
  readonly count = { made: 0, failed: 0 };
  readonly hands: number;

  constructor(private readonly crew: Crew, private readonly say: (text: string, error: unknown) => void = (text, error) => noteFault(text, String(error)),
    public shelf?: Pick<WorkShelf, 'take' | 'give'>, readonly memory?: Memory, private readonly clockMs = () => profileMs()) {
    this.hands = crew.hands ?? crew.size;
  }

  each(source: Plan, job: string) { return this.crew.each?.(source.id, job); }

  onDone(f: () => void): () => void { this.hear.add(f); return () => { this.hear.delete(f); }; }

  restartTimeline(spans = false) { this.timeline.restart(this.clockMs(), spans); }
  drawn(made: object | string) { this.timeline.seen(made, this.clockMs()); }
  arrival() { this.timeline.dear('its own thread', tellDear()); return this.timeline.report(this.clockMs(), [...this.running.values()].map(w => { const [maker, level, nowMs] = this.lineOf(w); return { maker, level, begunMs: w.begunMs ?? nowMs }; })); }
  private lineOf(w: Wish): [string, number | null, number] {
    const { maker, level } = this.measures.row(w.source.id, w.job, w.data, w.plan.piece?.(w.data).level);
    return [maker, level, this.clockMs()];
  }

  private wish(key: string, source: Plan, job: string, data: unknown): Wish {
    const initial = source.jobs![job]!;
    const row = this.measures.row(source.id, job, data, initial.piece?.(data).level);
    const world = initial.on?.(data), measured = world ? this.measures.tookMs(row, world) ?? initial.estimateMs : row.plannedMs !== undefined && row.made && row.ms ? row.ms / row.made : initial.estimateMs;
    const sliceMs = initial.estimateMs <= SHORT_MS && measured > SHORT_MS ? initial.sliceMs?.(data) : undefined;
    const estimateMs = initial.openingMs?.(data) ?? (sliceMs ? Math.min(sliceMs, measured) : measured);
    const plan = estimateMs === initial.estimateMs ? initial : { ...initial, estimateMs };
    const alone = plan.alone?.(data), apart = !!source.run, short = !apart && !plan.afterGround && !!this.crew.ahead && plan.estimateMs <= SHORT_MS && alone === undefined;
    this.short ||= short;
    return { key, source, job, data, plan, alone, short, apart, sector: plan.sector?.(data), waiters: new Set(), since: this.nowMs };
  }

  peek<T extends object>(source: Plan, job: string, data: unknown): T | undefined {
    const made = this.memory?.get(jobKey(source, job, data));
    if (made) this.hit(source, job, data, made, true);
    return made as T | undefined;
  }

  async kept<T extends object>(source: Plan, job: string, data: unknown): Promise<T | undefined> {
    const plan = source.jobs?.[job], held = this.peek<T>(source, job, data);
    if (held || !plan?.keep || !this.shelf) return held;
    return this.shelf.take(nameOnShelf(source, plan, jobKey(source, job, data))).then(made => made as T | undefined, (why: unknown) => { this.say(UNREAD, why); return undefined; });
  }

  private hit(source: Plan, job: string, data: unknown, made: object, visible: boolean) {
    this.measures.row(source.id, job, data, source.jobs?.[job]?.piece?.(data).level).hits++;
    if (visible) this.measures.used(made);
  }

  tellWorld?: (world: WorldOf) => Promise<unknown> | undefined;

  // source: OURS, whatever is asked about a place that is only expected waits behind all that someone sees or has pressed, until the place itself is pressed
  private expected?: string;
  // source: OURS, a queue that works for this one hears of it too, for it cannot know who is only expected
  private alsoExpects?: (address: string | undefined) => void;
  tellExpected(tell: (address: string | undefined) => void): () => void {
    this.alsoExpects = tell;
    if (this.expected !== undefined) tell(this.expected);
    return () => { if (this.alsoExpects === tell) this.alsoExpects = undefined; };
  }
  expect(address: string): () => void {
    this.expected = address;
    this.alsoExpects?.(address);
    return () => { if (this.expected === address) this.pressed(); };
  }
  // source: OURS, a press elsewhere leaves an expected place behind, and only one on the same star lifts the work for it
  pressed(address = this.expected): void {
    if (this.expected === undefined || starPart(address!) !== starPart(this.expected)) return;
    this.expected = undefined;
    this.alsoExpects?.(undefined);
    this.turned();
    this.next();
  }
  private isExpected(data: unknown, errand: Errand): boolean {
    if (this.expected === undefined) return false;
    const of = placeAsked(data, errand);
    return !!of?.includes('>') && (of === this.expected || this.expected.startsWith(of + '>'));
  }
  // source: an arrival at the Moon on the chip (2 January 2027), the record of its land told no pixels and stood behind the matter of nine galaxies of the view that was left. Only the first forms of the place go before that view, for the rest can still be told by what it lacks
  private goal?: string;
  press(address: string): void {
    this.goal = address;
    this.turned();
    this.next();
  }
  private leadsToGoal(w: Wish, of: string | undefined): boolean {
    if (!of?.includes('>') || this.goal === undefined || !(w.plan.first ?? w.plan.isFirst?.(w.data))) return false;
    return of === this.goal || this.goal.startsWith(of + '>') || of.startsWith(this.goal + '>');
  }
  // source: a low jump to the Moon on the chip (2 January 2027), the crust of its world was asked for with no word of what it was for and stood 115 s behind the ground, while an air that lacked 1,053 px waited for that world
  private worldLacks(of: string): number {
    let px = 0;
    for (const { address, wishes } of this.tellings.values()) if (address === of || address.startsWith(of + '>')) for (const { priority, waiters } of wishes) px = Math.max(px, priority ?? 0, ...Array.from(waiters, ({ ownPx }) => ownPx?.() ?? 0));
    return px;
  }

  request<T extends object>(source: Plan, job: string, data: unknown, errand: Errand, signal?: AbortSignal, ownPx?: () => number): Promise<T> {
    if (signal?.aborted || this.stopped) return Promise.reject(workCancelled);
    const reason = reasonOf(errand);
    const key = jobKey(source, job, data);
    const made = this.memory?.get(key, urgency[reason] > urgency.perhaps) ?? this.done.get(source.id)?.find(d => d.key === key && !d.part)?.made;
    if (made) {
      this.hit(source, job, data, made, urgency[reason] >= urgency.screen);
      return Promise.resolve(made as T);
    }
    const active = this.running.get(key);
    const w = active ?? this.pending.get(key) ?? this.wish(key, source, job, data);
    if (!active) this.tell(w);
    return new Promise<T>((resolve, reject) => {
      const leave = () => {
        signal?.removeEventListener('abort', abort);
        w.waiters.delete(waiter);
      };
      const abort = () => {
        leave();
        if (needed(w)) { if (this.pending.get(w.key) === w) this.pend(w); }
        else { this.unpend(w); w.slice?.drop(); w.stop?.(); }
        reject(workCancelled);
      };
      const ahead = this.isExpected(data, errand), { expected } = this, of = placeAsked(data, errand), errorPx = ownPx ?? (() => of === undefined ? 0 : this.worldLacks(of));
      const still = () => this.expected === expected;
      const toGoal = () => urgency[reason] >= urgency.screen && this.leadsToGoal(w, of);
      const waiter: Waiter = {
        get reason() { return ahead && still() ? 'chosen' : toGoal() ? 'pressed' : reason; }, errorPx, ownPx, done: value => { leave(); resolve(value as T); }, fail: error => { leave(); reject(error); },
      };
      signal?.addEventListener('abort', abort, { once: true });
      w.waiters.add(waiter);
      if (!active) this.pend(w);
      if (!w.short) this.next(); else if (!this.shortsFull || this.mayBeShort(w, this.perhapsLeft(), new Map())) this.startShort();
    });
  }

  private isMade(source: string, key: string): boolean { return !!this.done.get(source)?.some(d => d.key === key && !d.part); }

  ask(source: JobSource, job: string, data: unknown, priority: number, sector?: number, late = false, screen = false): string {
    const key = jobKey(source, job, data);
    if (this.stopped || this.setbacks.waits(key) || this.isMade(source.id, key)) return key;
    const w = this.asked.get(key) ?? this.wish(key, source, job, data);
    w.screen ||= screen;
    w.priority = Math.max(w.priority ?? -Infinity, priority);
    if (!canStart(w) || this.hands === 1 && rank(w) === urgency.perhaps) return key;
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
    for (const w of this.running.values()) if (ids.has(w.source.id) && !this.asked.has(w.key) && w.plan.steps) w.priority = undefined;
    for (const [key, w] of this.pending) if (ids.has(w.source.id) && !this.asked.has(key)) {
      w.priority = undefined;
      if (!needed(w)) { this.unpend(w); w.slice?.drop(); }
    }
    for (const [key, w] of this.asked) if (ids.has(w.source.id)) {
      this.asked.delete(key);
      const had = this.running.get(key) ?? this.pending.get(key);
      // source: OURS, whoever asks in steps may have had the answer come between its asking and this
      if (!had) { if (!this.isMade(w.source.id, key)) this.pend(w); }
      else {
        if (this.pending.has(key) && !had.slice) {
          this.waiting += Number(w.short) - Number(had.short);
          had.plan = w.plan; had.kind = undefined;
          had.short = w.short;
        }
        had.priority = w.priority;
        had.screen = w.screen;
        had.late = w.late;
        if (w.sector !== undefined) had.sector = w.sector;
      }
    }
    this.next();
  }

  // source: OURS, the wish stands in the queue with its rank while the hands hear of its world, so that it is counted, can be dropped and can come from the shelf without that world
  private readonly tellings = new Map<Promise<unknown>, { readonly address: string; readonly wishes: Wish[] }>();
  private tell(w: Wish): void {
    const world = w.telling || w.slice ? undefined : w.plan.world?.(w.data), told = world && this.tellWorld?.(world);
    if (!told) return;
    w.telling = true;
    const others = this.tellings.get(told);
    if (others) { others.wishes.push(w); return; }
    const all = [w];
    this.tellings.set(told, { address: world!.address, wishes: all });
    const ready = () => {
      this.tellings.delete(told);
      for (const one of all) {
        one.telling = undefined;
        if (!this.stopped && this.pending.get(one.key) === one) this.pend(one);
      }
      this.next();
    };
    told.then(ready, (why: unknown) => { this.say('The hands could not be told of a world; each opens it by itself.', why); ready(); });
  }
  private read(w: Wish, shelf: Pick<WorkShelf, 'take'>): void {
    w.store = 'reading';
    const ready = (made?: object) => {
      w.store = 'read';
      if (this.stopped || this.pending.get(w.key) !== w) return;
      if (!made) this.pend(w);
      else {
        this.unpend(w);
        this.measures.row(w.source.id, w.job, w.data, w.plan.piece?.(w.data).level).kept++;
        this.finish(w, made, w.plan.estimateMs, rank(w) === urgency.perhaps);
        if (w.priority !== undefined) for (const f of this.hear) f();
      }
      this.next();
    };
    shelf.take(nameOnShelf(w.source, w.plan, w.key)).then(ready, (why: unknown) => { this.say(UNREAD, why); ready(); });
  }
  private pend(w: Wish): void {
    if (this.pending.get(w.key) !== w) { this.pending.set(w.key, w); if (w.short) this.waiting++; if (w.apart) this.aparts.add(w);
      if (w.askedMs === undefined) { const line = this.lineOf(w); w.askedMs = line[2]; this.timeline.asked(...line); }
      if (this.shelf && w.plan.keep && w.plan.estimateMs >= DEAR_MS && !w.store) this.read(w, this.shelf); }
    else if (w.short) this.shorts = this.shorts?.filter(x => x !== w); else this.longs = this.longs?.filter(x => x !== w);
    const list = w.short ? this.shorts : this.longs;
    if (!list || w.apart || setAside(w)) return;
    let low = 0, high = list.length;
    while (low < high) { const mid = low + high >> 1; if (compare(list[mid]!, w) <= 0) low = mid + 1; else high = mid; }
    list.splice(low, 0, w);
  }
  private unpend(w: Wish): void {
    if (this.pending.get(w.key) !== w) return;
    this.pending.delete(w.key);
    this.aparts.delete(w);
    if (w.short) this.waiting--;
    const list = w.short ? this.shorts : this.longs, at = list?.indexOf(w) ?? -1;
    if (at >= 0) list!.splice(at, 1);
    if (!needed(w)) this.timeline.dropped(...this.lineOf(w));
  }
  turned() { this.shorts = this.longs = undefined; }
  private rest(w: Wish): void {
    if (this.running.get(w.key) !== w) return;
    this.running.delete(w.key);
    if (!w.short && !w.behind && !w.apart) this.long--;
  }
  private pendingOf(short: boolean): Wish[] { return inTurn([...this.pending.values()].filter(w => !w.apart && w.short === short && !setAside(w))); }

  control(state: WorkState) {
    if (state === 'pressure') { this.memory?.pressure(); return; }
    this.hidden = state === 'hidden';
    if (this.hidden) {
      this.memory?.background();
      this.measures.shown([]);
    } else {
      this.memory?.restore();
      this.next();
    }
  }

  private next(): void { this.startApart(); this.startLong(); this.startShort(); }

  private readonly aparts = new Set<Wish>();
  private startApart(): void {
    if (this.hidden || this.stopped) return;
    if (!this.aparts.size) return;
    const waiting = [...this.aparts].filter(w => !setAside(w));
    if (!waiting.length) return;
    let room = MOST_APART;
    for (const w of this.running.values()) if (w.apart) room--;
    for (const w of inTurn(waiting).slice(0, Math.max(0, room))) this.start(w);
  }

  private startLong(): void {
    if (this.hidden || this.stopped || this.pending.size === this.waiting) return;
    const list = this.longs ??= this.pendingOf(false);
    while (list.length) {
      let i = this.busy < this.hands || this.long < this.hands && this.turnOfLead(list) ? this.turn(list) : -1;
      if (i >= 0 && !this.hasRoomBesideShort(list[i]!)) i = -1;
      const behind = i < 0 && !this.waiting && !!this.crew.behind?.() && !list.some(leads);
      if (behind) i = list.findIndex(w => this.mayLieBehind(w));
      if (i < 0 || this.hands === 1 && this.outranked(list[i]!)) break;
      list[i]!.behind = behind;
      this.start(list.splice(i, 1)[0]!);
    }
    this.crew.spare?.(this.hands - this.long - this.longNext());
  }
  private turnOfLead(list: readonly Wish[]): boolean {
    const first = list.find(w => !w.slice || w.slice.ready());
    return !!first && isAhead(first);
  }
  // source: a jump to Mars on the chip (2 January 2027), 15 tiles and galaxies of the far web took the last hand one after another for 1.7 s while the pressed ground waited: a longer way at the head of the line, whose own hand was taken, had opened it for whatever stood behind it
  private hasRoomBesideShort(w: Wish): boolean {
    if (this.busy < this.hands || leads(w) && givesWay(w)) return true;
    if (!isAhead(w)) return false;
    const [short] = this.shorts ??= this.pendingOf(true);
    return !short || unseen(short) || compare(w, short) < 0;
  }
  private mayLieBehind(w: Wish): boolean {
    return !w.plan.afterGround && canStart(w) && !this.isLate(w) && !w.slice && w.alone === undefined && !w.plan.steps && w.plan.estimateMs <= MOST_BEHIND_MS;
  }
  private outranked(w: Wish): boolean {
    if (this.shortsDue <= 0) return false;
    const perhaps = this.perhapsLeft(), first = (this.shorts ??= this.pendingOf(true)).find(short => rank(short) !== urgency.perhaps || perhaps > 0);
    return !!first && compare(first, w) < 0;
  }
  private shortsDue = Infinity;
  // source: an arrival on the twin (1 January 2027), each of 256 pages asked for in one choice went through all that waited; where none of those found a hand only the new one can
  private shortsFull = false;
  private mayBeShort(w: Wish, perhaps: number, room: Map<string, boolean>): boolean {
    const asked = (name: string, has: () => boolean) => { let known = room.get(name); if (known === undefined) room.set(name, known = has()); return known; };
    if (unseen(w) && !asked('', () => roomForUnseen(this.hands, this.running, this.pending)) || rank(w) === urgency.perhaps && perhaps <= 0) return false;
    const { source: { id }, job, plan: { estimateMs } } = w;
    return asked(w.kind ??= `${id}|${job}|${estimateMs}`, () => this.crew.ahead!(id, job, estimateMs));
  }
  private startShort(): void {
    if (this.hidden || this.stopped || !this.waiting) return;
    const list = this.shorts ??= this.pendingOf(true);
    for (;;) {
      const perhaps = this.perhapsLeft(), room = new Map<string, boolean>(), i = list.findIndex(w => this.mayBeShort(w, perhaps, room));
      this.shortsFull = i < 0;
      if (i < 0) return;
      if (this.hands === 1 && this.pending.size > this.waiting) {
        const long = (this.longs ??= this.pendingOf(false)).find(w => rank(w) >= urgency.going);
        if (long && (this.shortsDue <= 0 || compare(long, list[i]!) < 0)) return;
      }
      this.start(list.splice(i, 1)[0]!);
    }
  }

  private start(w: Wish): void {
    const id = w.source.id, { estimateMs, hungMs, move } = w.plan;
    this.pending.delete(w.key);
    this.aparts.delete(w);
    if (w.short) { this.waiting--;
    this.shortsDue -= estimateMs; } else if (!w.apart) { if (!w.behind) this.long++;
    this.shortsDue = SHORTS_SHARE * (w.plan.steps ? Math.min(estimateMs, SHORT_MS) : estimateMs); }
    this.running.set(w.key, w);
    if (w.slice) {
      const slice = w.slice;
      w.slice = undefined;
      w.startedMs = this.clockMs();
      slice.resume();
      return;
    }
    const end = () => {
      this.unpend(w);
      this.rest(w);
      if (!w.short || this.crew.available?.(undefined, undefined, true) !== false) this.startLong();
      this.startShort();
      this.startApart();
      if (w.priority !== undefined) for (const f of this.hear) f();
    };
    const pause = (slice: Slice, part?: object) => {
      w.spentMs = (w.spentMs ?? 0) + this.clockMs() - w.startedMs!;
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
    const line = this.lineOf(w);
    this.timeline.begun(...line, line[2] - (w.askedMs ??= line[2]));
    w.begunMs = line[2];
    const guessed = rank(w) === urgency.perhaps;
    const run = () => {
      w.startedMs = this.clockMs();
      return needed(w) && !this.stopped
      ? w.source.run?.(w.job, w.data, lack(w)) ?? this.crew.run(id, w.job, w.data, estimateMs, w.alone, w.sector, move?.(w.data), pause, hungMs, w.plan.shared, w.behind,
        leads(w) && this.hands > 1 ? stop => { w.stop = stop; } : undefined, !givesWay(w), isFirstForm(w), w.plan.sliceMs || w.plan.steps ? () => !canWait(w) : undefined) : Promise.reject(workCancelled);
    };
    const cached = this.memory?.get(w.key, !guessed);
    (cached ? Promise.resolve(cached) : run()).then(made => {
      if (this.stopped) return;
      if (cached) this.hit(w.source, w.job, w.data, made, rank(w) >= urgency.screen);
      const ms = makerMs.get(made) ?? (w.startedMs === undefined ? estimateMs : (w.spentMs ?? 0) + this.clockMs() - w.startedMs);
      this.finish(w, made, ms, guessed, !cached);
      if (!cached) this.timeline.dear(this.lineOf(w)[0], dearWork.get(made) ?? []);
      end();
    }, (error: unknown) => {
      if (this.stopped) return;
      if (needed(w)) {
        this.count.failed++;
        this.refusals.add(`${id}/${w.job}`, w.key, 'failed', String(error), this.clockMs());
      }
      if (w.priority !== undefined) {
        this.setbacks.add(w.key, String(error), this.hear.size ? () => { for (const f of this.hear) f(); } : undefined);
        this.say(`The work '${w.job}' for '${id}' failed; it stays at a coarser level until another try.`, error);
      }
      for (const a of w.waiters) a.fail(error);
      end();
    });
  }

  private finish(w: Wish, made: object, ms: number, guessed: boolean, fresh = false): void {
    const { key, source: { id }, plan } = w, visible = rank(w) >= urgency.screen;
    const piece = plan.piece?.(w.data), row = this.measures.row(id, w.job, w.data, piece?.level), coarse = row.level === 0;
    const sizeMs = profileMs(), size = pieceBytes(made);
    piecePart('sized', profileMs() - sizeMs);
    if (!size.ok) this.say('This result cannot be sized or kept for another visit.', size.error.cause);
    if (fresh) {
      const world = plan.on?.(w.data);
      if (makerMs.has(made)) {
        row.plannedMs = w.source.jobs![w.job]!.estimateMs;
        if (world) this.measures.learn(row, world, ms);
      }
      const keepMs = profileMs();
      if (plan.keep && plan.estimateMs >= DEAR_MS && ms >= DEAR_MS && !refused(made)) this.shelf?.give(nameOnShelf(w.source, w.plan, w.key), made, { ms, coarse, ...plan.ofView && { ofView: true } });
      piecePart('kept for another visit', profileMs() - keepMs);
      this.measures.made(row, made, ms, size.ok ? size.value : undefined, guessed, guessed && !visible ? () => this.memory?.get(key) : undefined);
      if (visible) this.measures.used(made);
    }
    if (!this.hidden && size.ok && plan.remember && !refused(made) && !this.memory?.get(key, false)) this.memory?.put(key, made, { bytes: size.value, ms, parent: piece?.parent, coarse,
      chance: guessed && !visible ? chance(w) : undefined });
    if (w.priority !== undefined && this.wanted.get(id)?.has(key) !== false) {
      const all = this.done.get(id) ?? [];
      all.push({ key, made, priority: w.priority }); this.done.set(id, all);
      this.setbacks.over(key);
    }
    this.refusals.answered(`${id}/${w.job}`, key, made, this.clockMs());
    this.timeline.done(...this.lineOf(w), { key, ms: fresh ? ms : 0, value: made, ahead: !visible });
    this.timeline.ended({ maker: row.maker, level: row.level, key, askedMs: w.askedMs ?? this.clockMs(), begunMs: w.begunMs ?? this.clockMs(), workedFromMs: fresh ? workedFromMs.get(made) : undefined, ...fresh && handMarks.get(made), doneMs: this.clockMs(), workMs: fresh ? ms : 0, parent: piece?.parent });
    this.count.made++;
    const note = plan.tells?.(w.data, made);
    if (note) this.know(note.topic, note.name, note.value);
    for (const a of w.waiters) a.done(made);
  }

  private get busy(): number {
    return this.long + (this.short ? Math.min(!this.shortWaits ? 1 : this.shortsFirst ? this.hands - 1 : Math.floor(this.hands / 2), this.hands - 1) : 0);
  }
  // source: a cold jump to Mars on the twin (1 January 2027), three of six hands were kept for 3 s for five short jobs of which none could begin: what is read from the disk, waits for its world or is not seen keeps no hand
  private get shortWaits(): boolean {
    if (!this.waiting) return false;
    const [short] = this.shorts ??= this.pendingOf(true);
    return !!short && !unseen(short);
  }
  // source: an arrival on the twin (1 January 2027), 282 wide pages of its ground came over 3.3 s from two or three hands, while the others began long work that the picture lacked less
  private get shortsFirst(): boolean {
    const [short] = this.shorts ??= this.pendingOf(true), [long] = this.longs ??= this.pendingOf(false);
    return !!short && !!long && !leads(long) && compare(short, long) < 0;
  }
  private get quiet(): boolean {
    for (const map of [this.running, this.pending]) for (const w of map.values()) if (rank(w) !== urgency.perhaps) return false;
    return true;
  }
  private mayStart(w: Wish): boolean {
    if (w.plan.afterGround) {
      for (const other of this.pending.values()) {
        if (other.source.ground && !other.plan.atRest && !setAside(other) && rank(other) >= urgency.going && !unseen(other)) return false;
      }
    }
    if (w.plan.atRest && (this.lacks || this.running.size || [...this.pending.values()].some(other => !other.plan.atRest))) return false;
    if (this.hands > 1 && rank(w) === urgency.going && this.long >= this.hands - 1 &&
        ![...this.running.values()].some(other => rank(other) >= urgency.screen)) return false;
    if (canStart(w)) return true;
    // source: OURS, a guess of the picture can be made in the next one as well; whoever waits for an answer is told even by the only hand, once nothing else is wanted
    if (this.hands < 3 && !w.waiters.size || w.alone !== undefined || w.plan.estimateMs > LONGEST_GUESS_MS || !this.quiet) return false;
    let left = Math.max(1, Math.floor(this.hands / 3));
    for (const other of this.running.values()) if (!canStart(other)) left--;
    return left > 0;
  }
  private perhapsLeft(): number {
    let left = this.quiet ? Math.max(1, this.hands - 1) : Math.floor(this.hands / 2);
    for (const w of this.running.values()) if (rank(w) === urgency.perhaps) left--;
    return left;
  }
  private longNext(): number {
    const room = this.hands - this.busy;
    let perhaps = this.perhapsLeft(), late = this.lateLeft(), next = 0;
    for (const w of this.longs ??= this.pendingOf(false)) {
      if (next >= room || unseen(w)) break;
      if (!this.mayStart(w) || rank(w) === urgency.perhaps && perhaps-- <= 0 || this.isLate(w) && late-- <= 0) continue;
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
    const perhaps = this.perhapsLeft(), late = this.hands > 1 ? this.lateLeft() : 1, hasRoom = roomToWait(this.hands, this.running, this.pending);
    const last = this.hands > 1 && this.busy === this.hands - 1 && this.long + this.waiting > 0;
    let heads = Math.max(1, Math.floor(this.hands * LEADS_SHARE));
    for (const w of this.running.values()) if (w.stop) heads--;
    let spare: boolean | undefined;
    let first = -1, local = -1, steal = -1;
    // source: OURS, one picking asks the crew once for each kind of hand, and not for each of thousands that wait
    const free = new Map<string | undefined, (boolean | undefined)[]>();
    const mayTake = (w: Wish) => {
      const { alone } = w, ahead = isAhead(w), unbroken = !givesWay(w);
      let asked = free.get(alone);
      if (!asked) free.set(alone, asked = []);
      return asked[2 * Number(ahead) + Number(unbroken)] ??= this.crew.available?.(alone, undefined, ahead, unbroken) !== false;
    };
    for (let i = 0; i < list.length; i++) {
      const w = list[i]!;
      // source: OURS, order() lays all that no picture shows at the end, so the first of them without room ends the picking
      if (unseen(w) && !(spare ??= roomForUnseen(this.hands, this.running, this.pending))) break;
      if (w.slice ? !w.slice.ready() : !pressed(w) && !mayTake(w)) continue;
      if (last && rank(w) <= urgency.marked && !(this.short && rank(w) === urgency.perhaps)) continue;
      if (!this.mayStart(w) || perhaps <= 0 && rank(w) === urgency.perhaps || !hasRoom(w)) continue;
      // source: a cold jump to the meadow on the twin (1 January 2027), the charter of its world, .11 s of work, stood 12.7 s behind two galaxies and two airs, for they held all places of the longest ways
      if (late <= 0 && this.isLate(w) || heads <= 0 && leads(w) && !pressed(w) && !isFirstForm(w)) continue;
      if (first < 0) first = i;
      if (order(w) < order(list[first]!) && (w.waiters.size || list[first]!.waiters.size)) break;
      const match = w.slice || pressed(w) || this.crew.available?.(w.alone, w.sector, isAhead(w), !givesWay(w)) !== false;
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
    all.sort((a, b) => (b.priority ?? 0) - (a.priority ?? 0) || (a.key < b.key ? -1 : 1));
    let n = 0, bytes = 0;
    while (n < all.length && (n === 0 || bytes + madeBytes(all[n]!.made) <= maxBytes)) bytes += madeBytes(all[n++]!.made);
    return all.splice(0, n) as Done<M>[];
  }
  hasMade(source: Plan): boolean { return !!this.done.get(source.id)?.length; }
  hopeless(key: string): boolean { return this.setbacks.waits(key); }
  get faults() { return this.setbacks.told; }
  get active(): number { return this.running.size + this.pending.size; }
  // source: OURS, an arrival asks for one thing after another, and between two of them no hand has work: the hands are at rest only once a picture came out that lacks nothing
  private lacks = false;
  pictureLacks(lacks: boolean): void {
    this.lacks = lacks;
    if (!lacks) this.next();
  }
  stamp(nowMs: number) {
    this.memory?.trim();
    this.measures.elapsed(nowMs - (this.nowMs ?? nowMs));
    this.nowMs = nowMs;
    for (const map of [this.running, this.pending]) for (const w of map.values()) w.since ??= nowMs;
  }
  shown() {
    return this.measures.shown(this.hidden ? [] : this.lacking(), this.hands);
  }
  private *lacking() {
    for (const map of [this.running, this.pending]) for (const w of map.values()) if (rank(w) >= urgency.going) {
      yield { row: this.measures.row(w.source.id, w.job, w.data, w.plan.piece?.(w.data).level), errorPx: lack(w) };
    }
  }
  *wishes() {
    const now = this.nowMs ?? 0;
    for (const [running, map] of [[true, this.running], [false, this.pending]] as const) for (const w of map.values())
      yield { key: w.key, short: w.short, source: w.source.id, job: w.job, data: w.data, waitedMs: now - (w.since ?? now), askedPx: lack(w), askedBy: [...w.waiters].map(a => a.reason),
        state: running ? 'at a worker' : w.telling ? 'waiting for its world' : !w.slice ? 'waiting for a hand' : w.slice.ready() ? 'resting, its worker free' : 'resting, its worker busy' };
  }
  get retries() { return this.setbacks.retries; }
  counts() { return { waiting: this.pending.size, running: this.running.size, requested: this.asked.size, ...this.count }; }
  status() {
    return { ...this.counts(), ahead: { ...this.measures.report(), memory: this.memory?.usage() } };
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
    for (const w of [...this.pending.values(), ...this.running.values()]) for (const a of w.waiters) a.fail(workCancelled);
    this.longs = this.shorts = undefined; this.waiting = this.long = 0;
    this.pending.clear();
    this.aparts.clear();
    this.running.clear();
    this.asked.clear();
    this.done.clear();
    this.wanted.clear();
    this.setbacks.clear();
    this.refusals.clear();
    this.hear.clear();
    this.memory?.clear();
    this.crew.stop();
  }
}
