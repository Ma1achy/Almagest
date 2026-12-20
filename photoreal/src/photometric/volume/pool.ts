/**
 * Brick pools (BRICKS.md sections 3.4 and 6.5): shared 3D atlases per
 * channel group, allocated by slot. A dust slot is 18^3 texels and holds one
 * full brick or three flat ones (18 x 18 x 6, stacked in z); a light slot is
 * 10^3 and holds one full light brick or two flat ones. Pool sizes are
 * parameters from the memory budget, never a device branch.
 */
import { VT_FLAT_PER_SLOT, VT_LIGHT_STORED, VT_STORED } from './lattice';
import { VT_ATLAS_FORMAT } from './bindings';

export type VtGroup = 'dust' | 'light';
export interface VtSlot { group: VtGroup; slot: number; sub: number; flat: boolean }
export interface VtPoolBudget { dustSlots: number; lightSlots: number }
export const VT_BUDGET_DESKTOP: VtPoolBudget = { dustSlots: 1792, lightSlots: 3072 };
export const VT_BUDGET_PHONE: VtPoolBudget = { dustSlots: 1152, lightSlots: 1536 };

/** Slot grid for n slots: x and y at most 16 (288 texels), z the rest. */
export function slotGrid(n: number): [number, number, number] {
  const x = Math.min(16, n), y = Math.min(16, Math.ceil(n / x));
  return [x, y, Math.ceil(n / (x * y))];
}

class SlotList {
  private free: number[] = [];
  private partial = new Map<number, number>();  // slot -> used sub-slot mask (flat)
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

export class VtPool {
  readonly dustGrid: [number, number, number];
  readonly lightGrid: [number, number, number];
  readonly c0: GPUTexture | null; readonly c1: GPUTexture; readonly c2: GPUTexture | null;
  readonly l0: GPUTexture; readonly l1: GPUTexture;
  private dust: SlotList;
  private light: SlotList;

  constructor(device: GPUDevice, readonly budget: VtPoolBudget, readonly compact = false) {
    this.dustGrid = slotGrid(budget.dustSlots);
    this.lightGrid = slotGrid(budget.lightSlots);
    this.dust = new SlotList(budget.dustSlots, VT_FLAT_PER_SLOT);
    this.light = new SlotList(budget.lightSlots, 2);
    const atlas = (grid: number[], stored: number, format: GPUTextureFormat, label: string) => device.createTexture({
      label, dimension: '3d', format, size: grid.map(g => g * stored) as [number, number, number],
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC,
    });
    this.c0 = compact ? null : atlas(this.dustGrid, VT_STORED, VT_ATLAS_FORMAT.c0, 'vt C0');
    this.c1 = atlas(this.dustGrid, VT_STORED, compact ? 'r16float' : VT_ATLAS_FORMAT.c1, compact ? 'vt C1 (r16f)' : 'vt C1');
    this.c2 = compact ? null : atlas(this.dustGrid, VT_STORED, VT_ATLAS_FORMAT.c2, 'vt C2');
    this.l0 = atlas(this.lightGrid, VT_LIGHT_STORED, VT_ATLAS_FORMAT.l0, 'vt L0');
    this.l1 = atlas(this.lightGrid, VT_LIGHT_STORED, VT_ATLAS_FORMAT.l1, 'vt L1');
  }

  alloc(group: VtGroup, flat: boolean): VtSlot | null {
    const r = (group === 'dust' ? this.dust : this.light).alloc(flat);
    return r && { group, slot: r.slot, sub: r.sub, flat };
  }
  free(s: VtSlot) { (s.group === 'dust' ? this.dust : this.light).release(s.slot, s.sub, s.flat); }

  /** Texel origin of a slot (and flat sub-slot) in its atlas. */
  origin(s: VtSlot): [number, number, number] {
    const g = s.group === 'dust' ? this.dustGrid : this.lightGrid;
    const n = s.group === 'dust' ? VT_STORED : VT_LIGHT_STORED;
    const sub = s.group === 'dust' ? 6 : 4;
    return [(s.slot % g[0]) * n, (Math.floor(s.slot / g[0]) % g[1]) * n, Math.floor(s.slot / (g[0] * g[1])) * n + s.sub * sub];
  }

  bytes() {
    const vox = (g: number[], n: number) => g[0]! * g[1]! * g[2]! * n ** 3;
    return { dust: (this.compact ? 2 : 3 * 8) * vox(this.dustGrid, VT_STORED), light: 2 * 8 * vox(this.lightGrid, VT_LIGHT_STORED),
      dustUsed: this.dust.used(), lightUsed: this.light.used() };
  }

  destroy() { for (const t of [this.c0, this.c1, this.c2, this.l0, this.l1]) t?.destroy(); }
}
