// source: OURS, one look gives its light over to the next in half a second, whichever way, and both together always hold all of it
export const TAKES_MS = 500;

/** The share of the light that each look of each thing carries; what is missing to one is still in its dot. */
export class Passing {
  private readonly shares = new Map<string, Map<string, number>>();
  private lastMs?: number;
  moves = false;

  take(wanted: ReadonlyMap<string, string>, nowMs: number): ReadonlyMap<string, ReadonlyMap<string, number>> {
    const step = this.lastMs === undefined ? 0 : Math.max(0, nowMs - this.lastMs) / TAKES_MS;
    this.lastMs = nowMs;
    this.moves = false;
    for (const thing of wanted.keys()) if (!this.shares.has(thing)) this.shares.set(thing, new Map());
    for (const [thing, looks] of this.shares) {
      const to = wanted.get(thing), before = to === undefined ? 0 : looks.get(to) ?? 0, grown = to === undefined ? 0 : Math.min(1, before + step);
      const others = [...looks].filter(([look]) => look !== to), had = others.reduce((sum, [, share]) => sum + share, 0);
      const left = to === undefined ? Math.max(0, had - step) : Math.min(had, 1 - grown);
      for (const [look, share] of others) if (left > 0) looks.set(look, share * left / had); else looks.delete(look);
      if (to !== undefined) looks.set(to, grown);
      if (left > 0 || to !== undefined && grown < 1) this.moves = true;
      if (!looks.size) this.shares.delete(thing);
    }
    return this.shares;
  }
}
