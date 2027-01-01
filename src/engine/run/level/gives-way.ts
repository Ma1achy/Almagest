import type { Seconds, UnitInterval } from '../../../core/units';
import { passes, type Passing } from './passing';

export type Side = 'near' | 'far';
export interface Taker { readonly kind: string; readonly layers?: readonly number[] }
export type GivesWay = Partial<Readonly<Record<Side, readonly Taker[]>>>;
export const SIDES = ['near', 'far'] as const satisfies readonly Side[];

// source: OURS, distance says who is wanted and readiness says who may go: what stands for a thing goes only once that thing can be drawn, and as fast as the thing comes
// source: OURS, what can be drawn when it is first asked for stands at once; what comes later passes in
export class Arrival {
  private atS?: Seconds;
  constructor(private share?: UnitInterval) {}
  get shown(): UnitInterval { return this.share ?? 1; }
  step(isReady: boolean, passing: Passing | undefined): UnitInterval {
    this.share = this.share === undefined ? Number(isReady) : passes(passing, this.share, Number(isReady), this.atS ?? passing?.nowS);
    this.atS = passing?.nowS;
    return this.share;
  }
}

interface Known { near: UnitInterval; far: UnitInterval }
export class GivingWay {
  private readonly known = new Map<string, Known>();
  private atS?: Seconds;
  moving = false;

  step<T extends { readonly key: string }>(items: readonly T[], isReady: (item: T, side: Side) => boolean, passing: Passing | undefined, isWanted: (item: T) => boolean = () => true): void {
    const gone = new Set(this.known.keys()), before = this.atS;
    this.atS = passing?.nowS;
    this.moving = false;
    for (const item of items) {
      gone.delete(item.key);
      if (!isWanted(item)) continue;
      const ready = { near: isReady(item, 'near'), far: isReady(item, 'far') }, one = this.known.get(item.key);
      if (!one) { this.known.set(item.key, { near: Number(ready.near), far: Number(ready.far) }); continue; }
      for (const side of SIDES) {
        one[side] = passes(passing, one[side], Number(ready[side]), before);
        this.moving ||= one[side] !== Number(ready[side]);
      }
    }
    for (const key of gone) this.known.delete(key);
  }

  of(key: string): readonly [near: UnitInterval, far: UnitInterval] { const one = this.known.get(key); return one ? [one.near, one.far] : [1, 1]; }
}
