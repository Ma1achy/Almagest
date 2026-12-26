export interface Apparent { key: string; radiusPx: number }

// source: both edges move by half a pixel when the diameter changes by one pixel.
export function largest<T extends Apparent>(all: readonly T[], most: number, previous?: ReadonlySet<string>): T[] {
  const size = (x: T) => x.radiusPx + (previous?.has(x.key) ? .5 : 0);
  return [...all].sort((a, b) => size(b) - size(a) || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0)).slice(0, most);
}

export class Places {
  private previous = new Set<string>();
  dropped = 0;
  take<T>(all: T[], most: number, measure: (item: T) => Apparent): T[] {
    this.dropped = Math.max(0, all.length - most);
    const candidates = all.map(item => ({ ...measure(item), item }));
    const kept = this.dropped ? largest(candidates, most, this.previous) : candidates;
    this.previous = new Set(kept.map(x => x.key));
    return kept.map(x => x.item);
  }
}

interface MapSize { n: number; px: number; count: number }

export function mapSizes<T>(sizes: readonly MapSize[], seen: readonly T[], measure: (item: T) => Apparent & { held: number }) {
  const want = new Map<T, number>(), small = sizes[sizes.length - 1]!.px;
  const all = seen.map(item => ({ item, ...measure(item) })).filter(x => x.radiusPx >= small * .7);
  for (const size of sizes) {
    const eligible = all.filter(x => !want.has(x.item) && x.radiusPx >= size.px * (x.held === size.n ? .7 : 1));
    const kept = new Set(eligible.filter(x => x.held >= size.n).map(x => x.key));
    for (const x of largest(eligible, size.count, kept)) want.set(x.item, size.n);
  }
  let least = small, omitted = 0;
  for (const x of all) if (x.radiusPx >= small && !want.has(x.item)) {
    least = Math.max(least, x.radiusPx);
    omitted++;
  }
  return { want, least, omitted };
}
