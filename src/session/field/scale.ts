import { levelColour } from '../../engine/debug-picture/cells';
import type { FieldPage } from '../../search/field/page';

export type FieldReading = number | string;
export function reading(page: FieldPage, at: number): FieldReading | null {
  if (!page.rgba[4 * at + 3]) return null;
  return page.labels.length ? page.labels[page.values[at]!]! : page.values[at]!;
}

export const say = (value: FieldReading) => typeof value === 'string' ? value : value === 0 ? '0' :
  Math.abs(value) >= 1e5 || Math.abs(value) < 1e-3 ? value.toExponential(2).replace('e+', 'e') : String(Number(value.toPrecision(3)));

// source: session/bare/ground.ts SIDE, four squares per patch edge
const SIDE = 4;

export function seenRange(tiles: readonly { squares: ArrayLike<number>; values: ArrayLike<number> }[]): [low: number, high: number] | undefined {
  const all: [value: number, areaPx: number][] = [];
  let total = 0;
  for (const { squares, values } of tiles) for (let i = 0; i < squares.length; i++) {
    const areaPx = squares[i]!, value = values[Math.floor(i / SIDE) * (SIDE + 1) + i % SIDE]!;
    if (!(areaPx > 0) || !Number.isFinite(value)) continue;
    all.push([value, areaPx]); total += areaPx;
  }
  if (!all.length) return;
  all.sort((a, b) => a[0] - b[0]);
  const at = (share: number) => { let sum = 0; for (const [value, areaPx] of all) if ((sum += areaPx) >= share * total) return value; return all.at(-1)![0]; };
  return [at(.02), at(.98)];
}

/** One scale of colour for every page of a field in the picture, so that neighbours meet in one colour. */
export class FieldScale {
  low = Infinity;
  high = -Infinity;
  private leastPositive = Infinity;
  private readonly names = new Set<string>();
  private sorted?: string[];
  private log = false;
  private readonly parts = new Map<string, number>();
  fastest = 0;
  depthBar?: number;

  add(page: FieldPage) {
    this.log = page.log;
    this.depthBar ??= page.depthBar;
    for (let i = 0; page.flow && i < page.flow.length; i += 3) this.fastest = Math.max(this.fastest, Math.hypot(page.flow[i]!, page.flow[i + 1]!, page.flow[i + 2]!));
    for (const name of page.labels) this.names.add(name);
    this.sorted = undefined;
    if (page.mixed) for (const { value, rgba: [r, g, b] } of page.key) if (!this.parts.has(String(value))) this.parts.set(String(value), inkOf(r!, g!, b!));
    if (page.labels.length) return;
    for (const { value } of page.key) {
      const x = value as number;
      this.low = Math.min(this.low, x);
      this.high = Math.max(this.high, x);
      if (x > 0) this.leastPositive = Math.min(this.leastPositive, x);
    }
  }

  keep([low, high]: [number, number]) {
    this.low = low;
    this.high = high;
    if (low > 0) this.leastPositive = low;
  }

  get labels() { return this.sorted ??= this.parts.size ? [...this.parts.keys()] : [...this.names].sort((a, b) => a.localeCompare(b, 'en', { numeric: true })); }
  get empty() { return !this.names.size && !(this.low <= this.high); }

  /** Share of the way from the low end to the high. */
  share(value: FieldReading): number {
    if (typeof value === 'string') return this.labels.length > 1 ? this.labels.indexOf(value) / (this.labels.length - 1) : .5;
    const at = (x: number) => this.log ? Math.log10(Math.max(x, this.leastPositive)) : x;
    if (this.log && !(value > 0)) return 0;
    const span = at(this.high) - at(this.low);
    return span > 0 ? Math.max(0, Math.min(1, (at(value) - at(this.low)) / span)) : .5;
  }

  colour(value: FieldReading) { return (typeof value === 'string' ? this.parts.get(value) : undefined) ?? levelColour(this.share(value), 0, 1); }
}

const inkOf = (r: number, g: number, b: number) => (0xff000000 | r | g << 8 | b << 16) >>> 0;

export const inkAt = (page: FieldPage, at: number, scale: FieldScale, value: FieldReading) =>
  page.mixed ? inkOf(page.rgba[4 * at]!, page.rgba[4 * at + 1]!, page.rgba[4 * at + 2]!) : scale.colour(value);
