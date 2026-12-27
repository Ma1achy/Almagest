/**
 * The galaxies found so far, by place and not by view: map, flight and telescope read the same ones. What one view had found is still there when another
 * looks the same way. A galaxy comes in once, softly, and stays for as long as it can be seen.
 */
import { type FarEntries, type Place, type Vec3 } from '../interface';
import { readEntries, type Seen } from '../sky/index';
import { SkyRows } from '../sky/rows';
import { apparent, distance2, makeRoom } from '../sky/room';
import { asHeld, SkyRow, type SkyBatch } from '../sky/batch';
import { atLimit, nmgyOfMagnitude } from '../units';
export { atLimit } from '../units';

/** One galaxy of the store. */
export interface Held extends Seen {
  source: 'survey' | 'companions' | { packedFrom: Place };
  /** Observed r magnitude from where it was asked for, and how far that was, Mpc. */ rank: number; far: number;
  /** When it came, ms. */ since: number;
}
/** What was asked for and answered to the end. `half`: radians. */
export interface Look { eye: Vec3; axis: Vec3; half: number; magnitude: number }

/** A galaxy that has just been found takes this long to come up, ms. */
export const FADE_IN_MS = 600;
/** The faintest galaxies that an answer is held to have, absolute r magnitude: dwarfs under it may be missed beside the eye until a deeper question finds them. */
const FAINTEST = -12;
/**
 * How deep an answer still is for an eye that has gone `gone` Mpc from where it was asked. It holds every galaxy over FAINTEST within `reach`; one farther off
 * has come up by no more than one at `reach` straight ahead. So the depth falls evenly with the way, whatever stands near by.
 */
export function stillDeep(magnitude: number, gone: number): number {
  const reach = 10 ** ((magnitude - FAINTEST - 25) / 5);
  return gone < reach ? magnitude + 5 * Math.log10(1 - gone / reach) : -Infinity;
}

const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const between = (a: Vec3, b: Vec3) => Math.acos(Math.max(-1, Math.min(1, dot(a, b))));
const smooth = (u: number) => { const t = Math.min(1, Math.max(0, u)); return t * t * (3 - 2 * t); };
export const covers = (look: Pick<Look, 'axis' | 'half'>, axis: Vec3, halfAngleRad: number) => look.half >= Math.PI || between(axis, look.axis) + halfAngleRad <= look.half + 1e-9;

export class Found {
  /** Changes with what is held. */ version = 0;
  private all = new SkyRows();
  private arrival?: { ms: number };
  private looks: Look[] = [];
  /** All places are Mpc from `from`, which stays. */
  constructor(readonly from: Place, private readonly now: () => number = () => performance.now(), private readonly most = Infinity) {}
  get size(): number { return this.all.size; }
  values(): Iterable<Held> { return this.all.held(); }
  get(key: string): Held | undefined { const row = this.all.get(key); return row && asHeld(row); }

  /** Entries of a part of an answer, asked for from `eye` (Mpc from `from`). One that is known takes its newer place and light and does not come in again. */
  add(e: FarEntries, eye: Vec3, change?: (s: Seen) => Seen, source: Held['source'] = 'survey'): number {
    return this.insert(e, eye, change, source, 0, e.count);
  }

  insert(e: SkyBatch, eye: Vec3, change: ((s: Seen) => Seen) | undefined, source: Held['source'], start: number, end: number): number {
    if (start === end) return 0;
    const arrival = this.arrival ?? { ms: this.now() };
    const plain = e.geometry ? undefined : readEntries(e, this.from, end, start);
    let fresh = 0;
    for (let i = start; i < end; i++) {
      const row = plain ? plain[i - start]! : new SkyRow(e, i, eye, arrival, source);
      const s = change ? change(row instanceof SkyRow ? row.read() : row) : row;
      const old = this.all.get(s.key);
      if (old && (typeof source === 'object' || source === 'companions' && old.source === 'survey')) continue;
      if (!old) fresh++;
      if (s instanceof SkyRow) {
        if (old) s.arrival = old instanceof SkyRow ? old.arrival : { ms: old.since };
        this.all.set(s.key, s);
      } else {
        const far = Math.hypot(s.at[0] - eye[0], s.at[1] - eye[1], s.at[2] - eye[2]);
        const since = old?.since;
        this.all.set(s.key, { ...s, source, fade: 1, rank: e.rank[s.row]!, far, get since() { return since ?? arrival.ms; } });
      }
    }
    this.version++;
    return fresh;
  }

  snapshot() { return this.all.snapshot(); }

  fork() {
    const next = new Found(this.from, this.now, this.most);
    next.arrival = { ms: this.now() };
    next.all = this.all.fork();
    next.looks = this.looks;
    return next;
  }

  publish(next: Found) {
    if (next.arrival) next.arrival.ms = this.now();
    this.all = next.all;
    this.looks = next.looks;
    this.version++;
  }

  nearby(eyeMpc: Vec3, radiusMpc: number, focalOverPixels = 0) {
    return this.all.grid.candidates(eyeMpc, radiusMpc, focalOverPixels);
  }

  /** An answer is whole. Those it holds within itself say nothing more. */
  answered(l: Look): void { this.looks = [...this.looks.filter(o => !(l.magnitude >= o.magnitude && this.within(o, l))), l].slice(-24); }
  private within(a: Look, b: Look) { return Math.hypot(...a.eye.map((v, i) => v - b.eye[i]!)) < 1e-9 && covers(b, a.axis, a.half); }

  /** How deep this view is known to its corners: the magnitude to which the best answer holds here, or -Infinity. */
  depth(eye: Vec3, axis: Vec3, half: number): number {
    let best = -Infinity;
    for (const l of this.looks) {
      if (l.magnitude <= best || !covers(l, axis, half)) continue;
      best = Math.max(best, stillDeep(l.magnitude, Math.hypot(...eye.map((v, i) => v - l.eye[i]!))));
    }
    return best;
  }
  nearest(eye: Vec3): number { return this.all.grid.nearest(eye); }

  private steady?: { version: number; list: readonly Held[] };
  get list(): readonly Held[] {
    if (this.steady?.version !== this.version) this.steady = { version: this.version, list: Array.from(this.values()) };
    return this.steady.list;
  }
  /**
   * Weights of `list` as seen from here at a limit of magnitude: how bright each is from this eye, and how long it has been there.
   * `coming`: some are still on their way in, and the next picture will be another one. `rank`: magnitudes from here.
   */
  weights(eye: Vec3, limit: number) {
    const t = this.now(), { list } = this, fade = new Float32Array(list.length), rank = new Float32Array(list.length);
    let fadeUntilMs = -Infinity;
    for (let i = 0; i < list.length; i++) {
      const s = list[i]!, m = apparent(s, distance2(s, eye));
      rank[i] = m; if (m >= limit) continue;
      const age = (t - s.since) / FADE_IN_MS;
      if (age < 1) fadeUntilMs = Math.max(fadeUntilMs, s.since + FADE_IN_MS);
      fade[i] = atLimit(m, limit) * smooth(age);
    }
    return { fade, rank, coming: t < fadeUntilMs, fadeUntilMs };
  }

  /** Light of those in a look that are fainter than a magnitude, as far as they have come up: nMgy, observed r. */
  lightNmgy(l: Look, fainterThan: number, includeArriving = false): number {
    const work = this.lightSum(l, fainterThan, includeArriving);
    let step = work.next();
    while (!step.done) step = work.next();
    return step.value;
  }

  *lightSum(l: Look, fainterThan: number, includeArriving: boolean) {
    const cos = Math.cos(l.half), t = this.now();
    let sum = 0;
    for (const s of this.all.values()) {
      yield;
      const squaredMpc = distance2(s, l.eye), m = apparent(s, squaredMpc), rank = Math.fround(m);
      const fade = includeArriving ? atLimit(rank, l.magnitude) :
        Math.fround(atLimit(m, l.magnitude) * smooth((t - s.since) / FADE_IN_MS));
      const w = fade - atLimit(rank, fainterThan);
      if (!(w > 0)) continue;
      const x = s.at[0] - l.eye[0], y = s.at[1] - l.eye[1], z = s.at[2] - l.eye[2];
      if (x * l.axis[0] + y * l.axis[1] + z * l.axis[2] >= cos * Math.sqrt(squaredMpc)) sum += nmgyOfMagnitude(rank) * w;
    }
    return sum;
  }

  retain(capacity: number, view: Look) {
    const work = this.reduce(capacity, [view], true);
    while (!work.next().done) continue;
  }

  trim(views: readonly Omit<Look, 'magnitude'>[], most = this.most): void {
    const work = this.reduce(most, views, false);
    while (!work.next().done) continue;
  }

  *reduce(capacity: number, views: readonly Omit<Look, 'magnitude'>[], retain: boolean) {
    if (this.size <= capacity) return Infinity;
    const before = this.size, target = retain ? capacity : Math.floor(.8 * capacity);
    const protectedViews = views.map(v => ({ ...v, magnitude: this.depth(v.eye, v.axis, v.half) }));
    let cut = Infinity;
    yield* makeRoom(this.all.values(), (key, magnitude) => {
      this.all.set(key);
      cut = Math.min(cut, magnitude);
    }, before - target, views, retain);
    if (this.size === before) return cut;
    this.looks = this.looks.filter(l => views.some(v => this.within(l, { ...v, magnitude: 0 })))
      .map(l => ({ ...l, magnitude: Math.min(l.magnitude, cut) }));
    for (const view of protectedViews) if (Number.isFinite(view.magnitude))
      this.answered({ ...view, magnitude: Math.min(view.magnitude, cut) });
    this.version++;
    return cut;
  }

}

/** Galaxies a square degree brighter than an observed r magnitude: 55 to 17.77 as the catalogue counts them, 10^.6 a magnitude, and 10^.35 past the 21st (docs/universe-catalogue.md). */
const counts = (m: number) => 55 * 10 ** (0.6 * (Math.min(m, 21) - 17.77) + 0.35 * Math.max(0, m - 21));
/** Faintest and brightest limit there is. */
export const LEAST_DEPTH = 11, MOST_DEPTH = 32;
/**
 * How deep a picture goes: until there is a galaxy for every `apart` pixels a side, or `most` in all, but never past what the exposure shows (`detected`,
 * magnitude). It follows from the width of a pixel and the light, not from the name of a camera, and changes evenly with both.
 */
export function goalDepth(pixelRad: number, pixels: number, detected: number, most: number): number {
  const square = (pixelRad * 180 / Math.PI) ** 2, wanted = most / Math.max(1e-30, pixels * square);
  let lo = LEAST_DEPTH, hi = MOST_DEPTH;
  for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (counts(m) < wanted) lo = m; else hi = m; }
  return Math.max(LEAST_DEPTH, Math.min(hi, detected));
}
