import { levelColour } from '../../engine/flat-cells';
import type { FieldPage } from '../../search/field-page';

export type FieldReading = number | string;
export function reading(page: FieldPage, at: number): FieldReading | null {
  if (!page.rgba[4 * at + 3]) return null;
  return page.labels.length ? page.labels[page.values[at]!]! : page.values[at]!;
}

export const say = (value: FieldReading) => typeof value === 'string' ? value : value === 0 ? '0' :
  Math.abs(value) >= 1e5 || Math.abs(value) < 1e-3 ? value.toExponential(2).replace('e+', 'e') : String(Number(value.toPrecision(3)));

/** One scale of colour for every page of a field in the picture, so that neighbours meet in one colour. */
export class FieldScale {
  low = Infinity;
  high = -Infinity;
  private leastPositive = Infinity;
  private readonly names = new Set<string>();
  private sorted?: string[];
  private log = false;

  add(page: FieldPage) {
    this.log = page.log;
    for (const name of page.labels) this.names.add(name);
    this.sorted = undefined;
    if (page.labels.length) return;
    for (const { value } of page.key) {
      const x = value as number;
      this.low = Math.min(this.low, x);
      this.high = Math.max(this.high, x);
      if (x > 0) this.leastPositive = Math.min(this.leastPositive, x);
    }
  }

  get labels() { return this.sorted ??= [...this.names].sort(); }
  get empty() { return !this.names.size && !(this.low <= this.high); }

  /** Share of the way from the low end to the high. */
  share(value: FieldReading): number {
    if (typeof value === 'string') return this.labels.length > 1 ? this.labels.indexOf(value) / (this.labels.length - 1) : .5;
    const at = (x: number) => this.log ? Math.log10(Math.max(x, this.leastPositive)) : x;
    if (this.log && !(value > 0)) return 0;
    const span = at(this.high) - at(this.low);
    return span > 0 ? Math.max(0, Math.min(1, (at(value) - at(this.low)) / span)) : .5;
  }

  colour(value: FieldReading) { return levelColour(this.share(value), 0, 1); }
}
