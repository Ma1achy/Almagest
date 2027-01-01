import type { Seconds, UnitInterval } from '../../../core/units';
import { arrivalStep } from './passing';

export type Side = 'near' | 'far';
export interface Taker { readonly kind: string; readonly layers?: readonly number[] }
export type GivesWay = Partial<Readonly<Record<Side, readonly Taker[]>>>;
export const SIDES = ['near', 'far'] as const satisfies readonly Side[];

// source: OURS, distance says who is wanted and readiness says who may go: what stands for a thing goes only once that thing can be drawn, and as fast as the thing comes
export const givingWay = (share: UnitInterval, isReady: boolean, step: number): UnitInterval => Math.min(1, Math.max(0, share + (isReady ? step : -step)));

// source: OURS, what can be drawn when it is first asked for stands at once; what comes later passes in
export class Arrival {
  private atS?: Seconds;
  constructor(private share?: UnitInterval) {}
  get shown(): UnitInterval { return this.share ?? 1; }
  step(isReady: boolean, nowS: Seconds | undefined): UnitInterval {
    this.share = this.share === undefined ? Number(isReady) : givingWay(this.share, isReady, arrivalStep(nowS, this.atS ?? nowS));
    this.atS = nowS;
    return this.share;
  }
}

interface Known { near: UnitInterval; far: UnitInterval }
export class GivingWay {
  private readonly known = new Map<string, Known>();
  moving = false;

  step<T extends { readonly key: string }>(items: readonly T[], isReady: (item: T, side: Side) => boolean, by: number, isWanted: (item: T) => boolean = () => true): void {
    const gone = new Set(this.known.keys());
    this.moving = false;
    for (const item of items) {
      gone.delete(item.key);
      if (!isWanted(item)) continue;
      const ready = { near: isReady(item, 'near'), far: isReady(item, 'far') }, one = this.known.get(item.key);
      if (!one) { this.known.set(item.key, { near: Number(ready.near), far: Number(ready.far) }); continue; }
      for (const side of SIDES) {
        one[side] = givingWay(one[side], ready[side], by);
        this.moving ||= one[side] !== Number(ready[side]);
      }
    }
    for (const key of gone) this.known.delete(key);
  }

  of(key: string): readonly [near: UnitInterval, far: UnitInterval] { const one = this.known.get(key); return one ? [one.near, one.far] : [1, 1]; }
}
