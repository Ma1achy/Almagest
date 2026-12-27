import { mark } from '../../core/start';
import type { Shelf } from '../../engine/memory/shelf';
import { covers, Found, goalDepth, LEAST_DEPTH, stillDeep, type Look } from '../../universe/catalogue/found';
import type { FirstSky } from '../../universe/sky/opening';
import type { Cone, FarEntries, Place, Vec3 } from '../../universe/interface';
import { TODAY, type Now } from '../../universe/time/now';
import type { Pool } from '../../universe/web/pool';
import { between, type Seen } from '../../universe/sky/index';
import { LIST_BYTES, skyBudget, type SkySettings } from '../../universe/sky/budget';
import type { Survey } from '../../universe/address/survey';
import { coneArcsec2, magnitudeOfNmgy } from '../../universe/units';
import { SKY_MAP_R, searchDepthR } from '../../universe/address/field-survey';
import { SkyFlow } from './flow';
import { publish } from './answer';
import { UnfoundLight } from '../../universe/catalogue/unfound';

// source: docs/universe-catalogue.md, 55 per square degree at r=17.77, Euclidean bright counts, first request for about 20.
export const firstDepth = (half: number) => Math.max(LEAST_DEPTH, Math.min(20, Math.round(17.77 + Math.log10(20 / (55 * 20626.5 * (1 - Math.cos(half)))) / .6)));
export const FAR_MPC = 9600;

interface Field { at: Place; eye: Vec3; axis: Vec3; half: number }
export interface SkyWatch {
  survey: NonNullable<Parameters<Pool['stream']>[3]>;
  reset?(): void;
  /** The depth to search to, whatever the picture asks for. */ magnitude?: number;
}
interface Question { look: Look; stop: AbortController; key: string; startedMs: number }

export class SkySearch {
  private question?: Question;
  private stopped = '';
  private reached = '';
  private detected = Infinity;
  measuredDepth?: number;
  watch?: SkyWatch;
  /** What is in view is known, but whoever watches has not seen it searched. */
  private again = false;
  follower(watch: SkyWatch | undefined) {
    this.watch = watch;
    this.again = !!watch;
    this.stamp = '';
    this.cancel();
    this.dirty();
  }
  get pending() { return this.flow.pending || !!this.question || this.again && !this.stopped; }
  private stamp = '';
  private startedMs = 0;
  private completeTo = -Infinity;
  private allSkyTo = -Infinity;
  private measured?: { version: number; floor: number; limit: number; sum: Generator<void, number> };
  private foundNmgy = 0;
  private reducing = false;
  goal = LEAST_DEPTH;
  shownTo = LEAST_DEPTH;
  reference = LEAST_DEPTH;
  last = { seconds: 0, magnitude: 0, count: 0 };
  readonly unfound: UnfoundLight;
  private closed = false;
  private received = false;
  get ready() { return this.received || this.completeTo >= this.goal; }
  get limited() { return this.reached === 'bytes' || this.reached === 'time'; }
  inherit(previous: SkySearch) {
    this.detected = previous.detected;
    this.measuredDepth = previous.measuredDepth ?? previous.watch?.magnitude;
    this.shownTo = previous.shownTo;
  }

  constructor(private readonly pool: Pool, private readonly settings: SkySettings, private readonly now: Now,
    private readonly change: ((s: Seen) => Seen) | undefined, private readonly dirty: () => void, private readonly fail: (message: string) => void,
    private readonly current: () => boolean = () => true, readonly flow = new SkyFlow(dirty),
    mean: (magnitude: number) => Promise<Float32Array> = magnitude => pool.to(0).mean({ magnitude })) {
    this.unfound = new UnfoundLight(mean, () => {
      if (this.closed || !this.current()) return;
      if (this.unfound.trouble) this.fail(this.unfound.trouble);
      this.dirty();
    });
  }
  get limits() { return skyBudget(this.settings); }
  detect(limitNmgy: number) {
    const depth = magnitudeOfNmgy(limitNmgy);
    if (this.detected !== depth) { this.detected = depth; this.dirty(); }
  }
  status(size: number, limited: boolean) {
    return { reached: this.reached || (limited ? 'profile bytes' : ''), pending: !!this.question || this.flow.pending,
      detected: this.detected, completeTo: this.completeTo, allSkyTo: this.allSkyTo, ...this.limits, listBytes: size * LIST_BYTES };
  }
  private cancel() { this.question?.stop.abort(); this.question = undefined; }
  suspend() {
    this.cancel();
    this.flow.discard(this);
    this.measured = undefined;
    this.reducing = false;
  }
  close() { this.closed = true; this.suspend(); }

  private enqueue(work: Generator) { this.flow.enqueue(work, this); }

  give(store: Found, f: FirstSky) {
    const eye = between(store.from, f.from);
    this.enqueue(publish(store, { parts: [f.entries], eye, source: { packedFrom: f.from } }, (_, fresh) => {
      if (fresh) this.received = true;
      for (const l of f.looks) store.answered({ ...l, eye });
      const q = this.question;
      if (q && store.depth(q.look.eye, q.look.axis, q.look.half) >= q.look.magnitude) this.cancel();
    }));
  }

  neighbours(store: Found, entries: FarEntries, eye: Vec3, ready: () => void) {
    this.enqueue(publish(store, { parts: [entries], eye, change: this.change, source: 'companions' }, ready));
  }

  follow(store: Found, field: Field, pixelRad: number, pixels: number, dt: number, enabled: boolean, keep: () => void, light = true) {
    const { eye, axis, half } = field, { bytes, ms } = this.limits, capacity = Math.floor(bytes / LIST_BYTES);
    const forecast = goalDepth(pixelRad, pixels, Infinity, capacity);
    this.goal = this.measuredDepth ?? this.watch?.magnitude ?? (Number.isFinite(this.detected) ? this.detected : forecast);
    if (this.watch?.magnitude !== undefined && this.shownTo !== this.goal) { this.shownTo = this.goal; this.dirty(); }
    const way = this.goal - this.shownTo, step = 3 * Math.min(dt, .1);
    if (way) { this.shownTo = Math.abs(way) <= step ? this.goal : this.shownTo + Math.sign(way) * step; this.dirty(); }
    const view = { eye, axis, half, magnitude: this.goal };
    const key = [...eye, ...axis, half, this.goal, bytes, ms].join('/');
    if (key !== this.stamp) {
      this.stamp = key;
      this.startedMs = performance.now();
      this.reached = this.stopped = '';
      this.measured = undefined;
    }
    const active = this.question;
    if (active) {
      const gone = Math.hypot(...eye.map((x, i) => x - active.look.eye[i]!));
      if (!enabled || !covers(active.look, axis, half) || stillDeep(active.look.magnitude, gone) <= active.look.magnitude - 1.5)
        this.cancel();
      else if (performance.now() - active.startedMs >= ms) this.stop(key, 'time');
    }
    this.flow.frame();
    if (store.size > capacity && !this.reducing) {
      this.reducing = true;
      this.enqueue(publish(store, { parts: [], eye, limit: { capacity, look: view, view } }, cut => {
        this.reducing = false;
        const depth = store.depth(eye, axis, half);
        if (Number.isFinite(depth)) this.last = { ...this.last, magnitude: depth, count: store.size };
        if (cut !== undefined) this.stop(key, 'bytes');
      }));
    }
    const known = this.completeTo = store.depth(eye, axis, half);
    this.reference = Math.max(this.goal, known, this.shownTo);
    if (light && this.now === TODAY) {
      const floor = Math.max(LEAST_DEPTH, known);
      if (known < this.reference && (this.measured?.version !== store.version || this.measured.floor !== floor || this.measured.limit !== this.reference)) {
        const sum = store.lightSum({ ...view, magnitude: this.reference }, floor, true);
        this.measured = { version: store.version, floor, limit: this.reference, sum };
        this.enqueue(this.measure(sum));
      }
      this.unfound.follow({ knownMagnitude: known, goalMagnitude: this.reference, foundNmgy: this.foundNmgy, searchedArcsec2: coneArcsec2(half) }, dt);
    }
    this.allSkyTo = store.depth(eye, axis, Math.PI);
    const needsMap = this.measuredDepth !== undefined && this.allSkyTo < SKY_MAP_R;
    const q = this.question;
    if (!enabled) this.again = false;
    if (!enabled || !this.again && known >= this.goal && !needsMap) { this.cancel(); return; }
    if (q && (this.again || known < this.goal || q.look.half === Math.PI)) return;
    if (q) this.cancel();
    if (this.stopped === key || this.reducing) return;
    if (!capacity) { this.stop(key, 'bytes'); return; }
    if (known >= this.goal && needsMap && !this.again) {
      this.ask(store, { eye, axis, half: Math.PI, magnitude: SKY_MAP_R }, field.at, key, keep, view);
      return;
    }
    const goal = searchDepthR(this.goal);
    const wide = Math.min(Math.PI, half * 1.5);
    const squareRad = 2 * Math.PI * (1 - Math.cos(wide));
    const padded = goalDepth(pixelRad, squareRad / (pixelRad * pixelRad), Infinity, capacity);
    const magnitude = Math.min(goal, known === -Infinity ? firstDepth(wide) : this.again ? goal : Math.max(padded, known + 1));
    this.ask(store, { eye, axis, half: wide, magnitude }, field.at, key, keep, view);
  }

  private *measure(sum: Generator<void, number>) {
    while (sum === this.measured?.sum) {
      const result = sum.next();
      if (result.done) { this.foundNmgy = result.value; return; }
      yield;
    }
  }

  private stop(key: string, reason: string) {
    this.stopped = key;
    this.reached = reason;
    this.cancel();
    this.dirty();
  }
  private first?: { shelf: Shelf; build: string; seed: number };
  keepFirst(shelf: Shelf, build: string, seed: number) { this.first = { shelf, build, seed }; }
  private async stream(cone: Cone, each: (e: FarEntries) => void, signal: AbortSignal,
    report: ((parts: Survey[]) => void) | undefined, from: Place) {
    const first = this.first;
    this.first = undefined;
    if (!first || report) return this.pool.stream(cone, each, signal, report, from);
    const name = JSON.stringify([first.build, first.seed, this.now.eta, 'stream', cone, from]);
    const kept = await first.shelf.take(name) as FarEntries[] | undefined;
    if (signal.aborted) return;
    if (kept) {
      for (const e of kept) {
        if (signal.aborted) return;
        each(e);
      }
      return;
    }
    const parts: FarEntries[] = [], limit = this.limits.bytes;
    let bytes = 0;
    await this.pool.stream(cone, e => {
      each(e);
      bytes += e.count * LIST_BYTES;
      if (e.count && bytes <= limit) parts.push(e);
    }, signal, undefined, from);
    if (!signal.aborted && bytes <= limit && this.current() && !this.watch) first.shelf.give(name, parts);
  }
  private ask(store: Found, look: Look, at: Place, key: string, keep: () => void, view: Look) {
    const { axis, half, magnitude, eye } = look, stop = new AbortController();
    const mine = this.question = { look, stop, key, startedMs: this.startedMs };
    const cone: Cone = { etaNow: this.now.eta, s: 1, origin: at, apex: at, axis, cosHalf: Math.cos(half), chi: [0, FAR_MPC], cut: { magnitude } };
    const time = () => performance.now() - mine.startedMs;
    const parts: FarEntries[] = [], { watch } = this;
    const active = () => this.question === mine && this.current();
    let surveys: Survey[] | undefined;
    mark('request galaxy list');
    this.stream(cone, e => {
      if (!active()) return;
      if (time() >= this.limits.ms) { this.stop(key, 'time'); return; }
      if (e.count) parts.push(e);
    }, stop.signal, watch && (result => { surveys = result; }), store.from).then(() => {
      if (!active()) return;
      if (time() >= this.limits.ms) { this.stop(key, 'time'); return; }
      const capacity = Math.floor(this.limits.bytes / LIST_BYTES);
      this.enqueue(publish(store, { eye, parts, stop: stop.signal, change: this.change, limit: { capacity, look, view } }, cut => {
        if (parts.length && store.size) this.received = true;
        this.again = false;
        const reached = cut === undefined ? look : { ...view, magnitude: Math.min(magnitude, cut) };
        store.answered(reached);
        mark('galaxy list');
        this.completeTo = store.depth(view.eye, view.axis, view.half);
        this.question = undefined;
        this.last = { seconds: time() / 1000, magnitude: reached.magnitude, count: store.size };
        if (cut !== undefined) this.stop(key, 'bytes');
        if (surveys) watch?.survey(surveys);
        if (this.last.seconds > 5) keep();
      }));
    }).catch((error: unknown) => {
      if (!active()) return;
      this.stop(key, 'error');
      this.fail(`The sky was not listed. ${error instanceof Error ? error.message : String(error)}`);
    });
  }
}
