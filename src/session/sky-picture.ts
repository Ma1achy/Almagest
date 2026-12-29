import { MOST_POINTS, pointRecords, shares } from '../engine/points/galaxies';
import type { Found } from '../universe/found';
import { listing, type SkyListing } from '../universe/listing';
import { skyTable, type Seen, type SkyPicture, type View } from '../universe/sky';
import type { Vec3 } from '../universe/interface';

export function divideSky(list: Seen[], store: Found, own: number, held: number[], hidden: ReadonlySet<string>,
  eye: Vec3, focal: number, limit: number, points: boolean) {
  const { fade, rank, coming } = store.weights(eye, limit);
  const whole = new Float32Array(list.length), magnitudeR = new Float32Array(list.length);
  whole.fill(1, 0, own);
  magnitudeR.fill(-Infinity, 0, own);
  for (let i = own; i < list.length; i++) {
    const row = held[i - own]!;
    whole[i] = fade[row]!;
    magnitudeR[i] = rank[row]!;
  }
  const w = shares(list, whole, hidden, eye, focal, points ? MOST_POINTS : 0);
  const order: number[] = [], large: Seen[] = [];
  for (let i = 0; i < list.length; i++) {
    if (w.rows[i]! > 0) order.push(i);
    if (w.size[i]! > 1 || i < own) large.push(list[i]!);
  }
  order.sort((a, b) => magnitudeR[a]! - magnitudeR[b]! || a - b);
  return { coming, weights: w.points, rows: order.map(i => list[i]!), rowWeights: order.map(i => w.rows[i]!), large, magnitudeR };
}

/** What the last sky was drawn from, for the views that explain it. */
export interface Pictured {
  view: View; list: readonly Seen[]; full: ReadonlySet<string>; magnitudeR: ArrayLike<number>; knownMagnitude: number;
  /** Share of each galaxy's light drawn as a point, by its place in the list. */ points: ArrayLike<number>;
  /** Share drawn as a profile. */ profiles: ReadonlyMap<string, number>;
  /** Rows in the sky's buffer. */ rows: ReadonlyMap<string, number>;
}

export class Picture {
  drawn?: Pictured;
  private cached: SkyPicture | null = null;
  private made: { key: string; records: Float32Array<ArrayBuffer> } | null = null;
  private last?: () => SkyListing;
  get key() { return this.cached?.key; }
  limited = false;
  counts = { galaxies: 0, rows: 0, listed: 0, sharp: 0, most: 0, bytes: 0 };
  inspect(): SkyListing | undefined { return this.last?.(); }

  draw(view: View, list: Seen[], split: ReturnType<typeof divideSky> & { key: string }, hidden: ReadonlySet<string>,
    waves: readonly number[], base: number, mean: { nmgyPerArcsec2: number[]; key: string }, known: number, roomBytes: number,
    frame: { key: string; middle: Vec3; unitMpc: number; reach2: number } | undefined): SkyPicture {
    const key = [split.key, mean.key, known, roomBytes, view.width, view.height, ...Array.from(view.rotation), ...waves, base, frame?.key].join('/');
    if (this.cached?.key === key) return this.cached;
    if (frame && this.made?.key !== frame.key)
      this.made = { key: frame.key, records: pointRecords(list, waves, { ...frame, axes: view.axes }) };
    const { data, counts, emitted, limited } = skyTable(view, split.rows, waves, base, hidden, Infinity, split.rowWeights, roomBytes);
    this.counts = counts;
    this.limited = limited;
    const profiles = new Map<string, number>();
    split.rows.forEach((s, i) => { if (emitted.has(s.key)) profiles.set(s.key, split.rowWeights[i]!); });
    this.drawn = { view, list, full: hidden, points: split.weights, profiles, rows: emitted, magnitudeR: split.magnitudeR, knownMagnitude: known };
    const inspect = (marks: boolean) => listing(view, list, waves, hidden, split.weights, profiles, known, split.magnitudeR, marks);
    const rest = inspect(false);
    const light = mean.nmgyPerArcsec2.map((value, i) => value + rest.evenNmgy[i]! / rest.areaArcsec2);
    this.last = () => ({ ...inspect(true), meanNmgyPerArcsec2: light });
    return this.cached = { key, data, mean: light, ...frame && { points: { ...this.made!, weightKey: split.key, weights: split.weights } } };
  }
}
