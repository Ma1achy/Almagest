/**
 * The galaxies found so far, by place and not by view: map, flight and telescope read the same ones. What one view had found is still there when another
 * looks the same way. A galaxy comes in once, softly, and stays for as long as it can be seen.
 */
import { type FarEntries, type Place, type Vec3 } from './interface';
import { readEntries, type Seen } from './sky';
import { atLimit, nmgyOfMagnitude } from './units';
export { atLimit } from './units';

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
  private readonly all = new Map<string, Held>();
  private looks: Look[] = [];
  /** All places are Mpc from `from`, which stays. */
  constructor(readonly from: Place, private readonly now: () => number = () => performance.now(), private readonly most = Infinity) {}
  get size(): number { return this.all.size; }
  values(): Iterable<Held> { return this.all.values(); }
  get(key: string): Held | undefined { return this.all.get(key); }

  /** Entries of a part of an answer, asked for from `eye` (Mpc from `from`). One that is known takes its newer place and light and does not come in again. */
  add(e: FarEntries, eye: Vec3, change: (s: Seen) => Seen = s => s, source: Held['source'] = 'survey'): number {
    if (!e.count) return 0;
    const t = this.now(); let fresh = 0;
    for (const s of readEntries(e, this.from, Infinity).map(change)) {
      const old = this.all.get(s.key), far = Math.hypot(s.at[0] - eye[0], s.at[1] - eye[1], s.at[2] - eye[2]);
      if (old && (typeof source === 'object' || source === 'companions' && old.source === 'survey')) continue;
      if (!old) fresh++;
      this.all.set(s.key, { ...s, source, fade: 1, rank: e.rank[s.row]!, far, since: old?.since ?? t });
    }
    this.version++;
    return fresh;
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
  private near: { eye: Vec3; version: number; d: number } | null = null;
  /** Way to the nearest galaxy, Mpc. */
  nearest(eye: Vec3): number {
    const n = this.near;
    if (n && n.version === this.version && n.eye.every((v, i) => v === eye[i])) return n.d;
    let least = Infinity;
    for (const s of this.all.values()) { const x = s.at[0] - eye[0], y = s.at[1] - eye[1], z = s.at[2] - eye[2], q = x * x + y * y + z * z; if (q < least) least = q; }
    this.near = { eye: [...eye], version: this.version, d: Math.sqrt(least) };
    return this.near.d;
  }

  private steady: { version: number; list: readonly Held[] } | null = null;
  get list(): readonly Held[] {
    if (this.steady?.version !== this.version) {
      const list = [...this.all.values()].sort((a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
      this.steady = { version: this.version, list };
    }
    return this.steady.list;
  }
  /**
   * Weights of `list` as seen from here at a limit of magnitude: how bright each is from this eye, and how long it has been there.
   * `coming`: some are still on their way in, and the next picture will be another one. `rank`: magnitudes from here.
   */
  weights(eye: Vec3, limit: number): { fade: Float32Array<ArrayBuffer>; rank: Float32Array<ArrayBuffer>; coming: boolean } {
    const t = this.now(), { list } = this, fade = new Float32Array(list.length), rank = new Float32Array(list.length); let coming = false;
    for (let i = 0; i < list.length; i++) {
      const s = list[i]!, x = s.at[0] - eye[0], y = s.at[1] - eye[1], z = s.at[2] - eye[2], m = s.rank + 2.5 * Math.log10(Math.max(x * x + y * y + z * z, 1e-12) / Math.max(s.far * s.far, 1e-12));
      rank[i] = m; if (m >= limit) continue;
      const age = (t - s.since) / FADE_IN_MS;
      if (age < 1) coming = true;
      fade[i] = atLimit(m, limit) * smooth(age);
    }
    return { fade, rank, coming };
  }

  /** Light of those in a look that are fainter than a magnitude, as far as they have come up: nMgy, observed r. */
  lightNmgy(l: Look, fainterThan: number, includeArriving = false): number {
    const { fade, rank } = this.weights(l.eye, l.magnitude), cos = Math.cos(l.half); let sum = 0;
    this.list.forEach((s, i) => {
      const w = (includeArriving ? atLimit(rank[i]!, l.magnitude) : fade[i]!) - atLimit(rank[i]!, fainterThan); if (!(w > 0)) return;
      const x = s.at[0] - l.eye[0], y = s.at[1] - l.eye[1], z = s.at[2] - l.eye[2];
      if (x * l.axis[0] + y * l.axis[1] + z * l.axis[2] >= cos * Math.sqrt(x * x + y * y + z * z)) sum += nmgyOfMagnitude(rank[i]!) * w;
    });
    return sum;
  }

  retain(capacity: number, view: Look) {
    if (this.size <= capacity) return;
    const { rank } = this.weights(view.eye, Infinity);
    const ordered = this.list.map((s, i) => {
      const offset = s.at.map((v, j) => v - view.eye[j]!) as Vec3;
      const inside = dot(offset, view.axis) >= Math.cos(view.half) * Math.hypot(...offset);
      return { s, inside, magnitude: rank[i]! };
    });
    ordered.sort((a, b) => Number(b.inside) - Number(a.inside) || a.magnitude - b.magnitude || a.s.name[0] - b.s.name[0] || a.s.name[1] - b.s.name[1]);
    for (const { s } of ordered.slice(capacity)) this.all.delete(s.key);
    this.looks = [];
    this.version++;
  }

  /** Room for new ones: what lies outside of these views goes, the faintest first. */
  trim(views: readonly Omit<Look, 'magnitude'>[], most = this.most): void {
    if (this.all.size <= most) return;
    const out = this.list.filter(s => !views.some(v => { const d = s.at.map((x, i) => x - v.eye[i]!) as Vec3, l = Math.hypot(...d); return l < 1 || between(d.map(x => x / l) as Vec3, v.axis) <= v.half; })).sort((a, b) => b.rank - a.rank);
    for (const s of out.slice(0, this.all.size - Math.floor(0.8 * most))) this.all.delete(s.key);
    // An answer that has lost some of its galaxies is none.
    if (out.length) this.looks = this.looks.filter(l => views.some(v => this.within({ ...l, magnitude: 0 }, { ...v, magnitude: 0 })));
    this.version++;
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
