import type { Seconds, UnitInterval } from '../../../core/units';
import { passes, type Passing } from './passing';

export type Shows = readonly [begins: UnitInterval, ends: UnitInterval];
interface Known<T> { item: T; share: number; goes: boolean }

export class Comings<T> {
  private readonly known = new Map<string, Known<T>>();
  private atS?: Seconds;
  moving = false;

  clear(): void { this.known.clear(); this.moving = false; }

  drawn(items: ReadonlyMap<string, T>): ReadonlyMap<string, T> {
    let out: Map<string, T> | undefined;
    for (const [key, one] of this.known) {
      const item = items.get(key);
      one.goes = item === undefined;
      if (item !== undefined) one.item = item;
      else if (one.share > 0) (out ??= new Map(items)).set(key, one.item);
      else this.known.delete(key);
    }
    return out ?? items;
  }

  *standing(): Generator<T> { for (const { item, share } of this.known.values()) if (share > 0) yield item; }

  step(here: Iterable<readonly [key: string, item: T]>, isWhole: (item: T) => boolean, isPassing: boolean, passing: Passing | undefined, mayGo: (item: T) => boolean = () => true): void {
    const before = this.atS ?? passing?.nowS;
    this.atS = passing?.nowS;
    this.moving = false;
    for (const [key, item] of here) if (!this.known.has(key)) this.known.set(key, { item, share: isWhole(item) ? 1 : 0, goes: false });
    for (const one of this.known.values()) {
      const to = Number(!one.goes || !mayGo(one.item));
      one.share = isPassing ? passes(passing, one.share, to, before) : to;
      this.moving ||= one.goes || one.share < 1;
    }
  }

  // source: OURS, what goes keeps the pixels that what comes has not yet taken, so that one thing in the place of another leaves no hole
  shows(key: string): Shows {
    const one = this.known.get(key);
    return !one ? [0, 0] : one.goes ? [1 - one.share, 1] : [0, one.share];
  }
}
