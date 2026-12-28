import { VT_FLAT_PER_SLOT } from '../../../../universe/web/lattice';

export type VtGroup = 'dust';
export interface VtSlot { group: VtGroup; slot: number; sub: number; flat: boolean }
export interface VtPoolBudget { dustSlots: number }
export const VT_BUDGET_DESKTOP: VtPoolBudget = { dustSlots: 1792 };
export const VT_BUDGET_PHONE: VtPoolBudget = { dustSlots: 1152 };

export function slotGrid(n: number): [number, number, number] {
  const x = Math.min(16, n), y = Math.min(16, Math.ceil(n / x));
  return [x, y, Math.ceil(n / (x * y))];
}

class SlotList {
  private free: number[] = [];
  private partial = new Map<number, number>();
  constructor(readonly capacity: number, readonly subs: number) {
    for (let i = capacity - 1; i >= 0; i--) this.free.push(i);
  }
  used() { return this.capacity - this.free.length; }
  alloc(flat: boolean): { slot: number; sub: number } | null {
    if (flat) {
      for (const [slot, mask] of this.partial) {
        for (let s = 0; s < this.subs; s++) if (!(mask & (1 << s))) {
          const m = mask | (1 << s);
          if (m === (1 << this.subs) - 1) this.partial.delete(slot); else this.partial.set(slot, m);
          return { slot, sub: s };
        }
      }
      const slot = this.free.pop();
      if (slot === undefined) return null;
      this.partial.set(slot, 1);
      return { slot, sub: 0 };
    }
    const slot = this.free.pop();
    return slot === undefined ? null : { slot, sub: 0 };
  }
  release(slot: number, sub: number, flat: boolean) {
    if (!flat) { this.free.push(slot); return; }
    const full = (1 << this.subs) - 1;
    const mask = (this.partial.get(slot) ?? full) & ~(1 << sub);
    if (mask === 0) { this.partial.delete(slot); this.free.push(slot); } else this.partial.set(slot, mask);
  }
}

export class VtSlots {
  protected dust: SlotList;
  constructor(readonly budget: VtPoolBudget) {
    this.dust = new SlotList(budget.dustSlots, VT_FLAT_PER_SLOT);
  }
  alloc(group: VtGroup, flat: boolean): VtSlot | null {
    const r = this.dust.alloc(flat);
    return r && { group, slot: r.slot, sub: r.sub, flat };
  }
  free(s: VtSlot) { this.dust.release(s.slot, s.sub, s.flat); }
  get dustUsed() { return this.dust.used(); }
  clear() { this.dust = new SlotList(this.budget.dustSlots, VT_FLAT_PER_SLOT); }
}
