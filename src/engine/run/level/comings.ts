import type { Seconds, UnitInterval } from '../../../core/units';
import { ARRIVES_S } from './passing';

// source: the same as easedErrorPx in engine/render/things/arrivals.ts, a slow frame counts for no more than this
const LONGEST_STEP_S: Seconds = 0.1;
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

  step(here: Iterable<readonly [key: string, item: T]>, isWhole: (item: T) => boolean, passes: boolean, nowS: Seconds): void {
    const step = Math.min(LONGEST_STEP_S, Math.max(0, nowS - (this.atS ?? nowS))) / ARRIVES_S;
    this.atS = nowS;
    this.moving = false;
    for (const [key, item] of here) if (!this.known.has(key)) this.known.set(key, { item, share: isWhole(item) ? 1 : 0, goes: false });
    for (const one of this.known.values()) {
      one.share = passes ? Math.min(1, Math.max(0, one.share + (one.goes ? -step : step))) : Number(!one.goes);
      this.moving ||= one.goes || one.share < 1;
    }
  }

  // source: OURS, what goes keeps the pixels that what comes has not yet taken, so that one thing in the place of another leaves no hole
  shows(key: string): Shows {
    const one = this.known.get(key);
    return !one ? [0, 0] : one.goes ? [1 - one.share, 1] : [0, one.share];
  }
}
