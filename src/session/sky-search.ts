import { covers, Found, goalDepth, LEAST_DEPTH, stillDeep, type Look } from '../universe/found';
import type { FirstSky } from '../universe/first-sky';
import type { Cone, Place, Vec3 } from '../universe/interface';
import { TODAY, type Now } from '../universe/now';
import type { Pool } from '../universe/pool';
import { between, type Seen } from '../universe/sky';
import { LIST_BYTES, skyBudget, type SkySettings } from '../universe/sky-budget';
import { coneArcsec2, magnitudeOfNmgy } from '../universe/units';
import { SKY_MAP_R, searchDepthR } from '../universe/field-survey';
import { UnfoundLight } from '../universe/unfound';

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
  get pending() { return !!this.question || this.again && !this.stopped; }
  private stamp = '';
  private startedMs = 0;
  private completeTo = -Infinity;
  private allSkyTo = -Infinity;
  private measured = { version: -1, magnitude: 0, nmgy: 0 };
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
    private readonly change: (s: Seen) => Seen, private readonly dirty: () => void, private readonly fail: (message: string) => void,
    private readonly current: () => boolean = () => true) {
    this.unfound = new UnfoundLight(magnitude => pool.to(0).mean({ magnitude }), () => {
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
    return { reached: this.reached || (limited ? 'profile bytes' : ''), pending: !!this.question,
      detected: this.detected, completeTo: this.completeTo, allSkyTo: this.allSkyTo, ...this.limits, listBytes: size * LIST_BYTES };
  }
  cancel() { this.question?.stop.abort(); this.question = undefined; }
  close() { this.closed = true; this.cancel(); }

  give(store: Found, f: FirstSky) {
    const eye = between(store.from, f.from);
    if (store.add(f.entries, eye, undefined, { packedFrom: f.from })) this.received = true;
    for (const l of f.looks) store.answered({ ...l, eye });
    const q = this.question;
    if (q && store.depth(q.look.eye, q.look.axis, q.look.half) >= q.look.magnitude) this.cancel();
    this.dirty();
  }

  follow(store: Found, field: Field, pixelRad: number, pixels: number, dt: number, enabled: boolean, keep: () => void) {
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
      this.measured.version = -1;
    }
    if (store.size > capacity) {
      store.trim([view], capacity);
      if (store.size > capacity) {
        store.retain(capacity, view);
        this.stop(key, 'bytes');
      }
    }
    const known = this.completeTo = store.depth(eye, axis, half);
    this.reference = Math.max(this.goal, known, this.shownTo);
    if (this.now === TODAY) {
      const floor = Math.max(LEAST_DEPTH, known);
      if (known < this.reference && (this.measured.version !== store.version || this.measured.magnitude !== floor))
        this.measured = { version: store.version, magnitude: floor, nmgy: store.lightNmgy({ ...view, magnitude: this.reference }, floor, true) };
      this.unfound.follow({ knownMagnitude: known, goalMagnitude: this.reference, foundNmgy: this.measured.nmgy, searchedArcsec2: coneArcsec2(half) }, dt);
    }
    this.allSkyTo = store.depth(eye, axis, Math.PI);
    const needsMap = this.measuredDepth !== undefined && this.allSkyTo < SKY_MAP_R;
    const q = this.question;
    if (!enabled) this.again = false;
    if (!enabled || !this.again && known >= this.goal && !needsMap) { this.cancel(); return; }
    if (q) {
      const gone = Math.hypot(...eye.map((x, i) => x - q.look.eye[i]!));
      if (performance.now() - q.startedMs >= ms) { this.stop(key, 'time'); return; }
      if ((this.again || known < this.goal || q.look.half === Math.PI) && covers(q.look, axis, half) && stillDeep(q.look.magnitude, gone) > q.look.magnitude - 1.5) return;
      this.cancel();
    }
    if (this.stopped === key) return;
    if (!capacity) { this.stop(key, 'bytes'); return; }
    if (known >= this.goal && needsMap && !this.again) {
      this.ask(store, { eye, axis, half: Math.PI, magnitude: SKY_MAP_R }, field.at, key, keep, view);
      return;
    }
    const goal = searchDepthR(this.goal);
    const wide = Math.min(Math.PI, half * 1.5);
    const magnitude = Math.min(goal, known === -Infinity ? firstDepth(wide) : this.again ? goal : Math.max(forecast, known + 1));
    this.ask(store, { eye, axis, half: wide, magnitude }, field.at, key, keep, view);
  }

  private stop(key: string, reason: string) {
    this.stopped = key;
    this.reached = reason;
    this.cancel();
    this.dirty();
  }
  private ask(store: Found, look: Look, at: Place, key: string, keep: () => void, view: Look) {
    const { axis, half, magnitude, eye } = look, stop = new AbortController();
    const mine = this.question = { look, stop, key, startedMs: this.startedMs };
    const cone: Cone = { etaNow: this.now.eta, s: 1, origin: at, apex: at, axis, cosHalf: Math.cos(half), chi: [0, FAR_MPC], cut: { magnitude } };
    const time = () => performance.now() - mine.startedMs;
    let full = false;
    const { watch } = this;
    const active = () => this.question === mine && this.current();
    this.pool.stream(cone, e => {
      if (!active()) return;
      if (time() >= this.limits.ms) { this.stop(key, 'time'); return; }
      if (!e.count) return;
      store.add(e, eye, this.change);
      const capacity = Math.floor(this.limits.bytes / LIST_BYTES);
      if (!full && store.size > capacity) store.trim([look], capacity);
      if (store.size > capacity) {
        full = true;
        this.reached = 'bytes';
        store.retain(capacity, view);
      }
      this.received = true;
      this.dirty();
    }, stop.signal, watch && (parts => { if (active()) watch.survey(parts); })).then(() => {
      if (!active()) return;
      this.again = false;
      if (time() >= this.limits.ms) { this.stop(key, 'time'); return; }
      if (full) { this.stop(key, 'bytes'); return; }
      store.answered(look);
      this.question = undefined;
      this.last = { seconds: time() / 1000, magnitude, count: store.size };
      this.dirty();
      if (this.last.seconds > 5) keep();
    }).catch((error: unknown) => {
      if (!active()) return;
      this.stop(key, 'error');
      this.fail(`The sky was not listed. ${error instanceof Error ? error.message : String(error)}`);
    });
  }
}
