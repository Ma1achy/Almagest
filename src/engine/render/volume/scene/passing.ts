import type { Seconds } from '../../../../core/units';
import { passes, type Passing } from '../../../run/level/passing';

/** The share of the light that each look of each thing carries; what is missing to one is still in its dot. */
// source: OURS, one look gives its light over to the next in the time of every arrival, whichever way, and both together always hold all of it
export class Looks {
  private readonly shares = new Map<string, Map<string, number>>();
  private atS?: Seconds;
  moves = false;

  take(wanted: ReadonlyMap<string, string>, passing: Passing | undefined): ReadonlyMap<string, ReadonlyMap<string, number>> {
    const beforeS = this.atS ?? passing?.nowS;
    this.atS = passing?.nowS;
    this.moves = false;
    for (const thing of wanted.keys()) if (!this.shares.has(thing)) this.shares.set(thing, new Map());
    for (const [thing, looks] of this.shares) {
      const to = wanted.get(thing), grown = to === undefined ? 0 : passes(passing, looks.get(to) ?? 0, 1, beforeS);
      const others = [...looks].filter(([look]) => look !== to), had = others.reduce((sum, [, share]) => sum + share, 0);
      const left = to === undefined ? passes(passing, had, 0, beforeS) : Math.min(had, 1 - grown);
      for (const [look, share] of others) if (left > 0) looks.set(look, share * left / had); else looks.delete(look);
      if (to !== undefined) looks.set(to, grown);
      if (left > 0 || to !== undefined && grown < 1) this.moves = true;
      if (!looks.size) this.shares.delete(thing);
    }
    return this.shares;
  }
}
