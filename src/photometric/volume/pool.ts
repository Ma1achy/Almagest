/**
 * Brick pools (BRICKS.md sections 3.4 and 6.5): shared 3D atlases per
 * channel group, allocated by slot. A slot is 18^3 texels and holds one
 * full brick or three flat ones (18 x 18 x 6, stacked in z). Pool sizes are
 * parameters from the memory budget, never a device branch.
 */
import { VT_FLAT_PER_SLOT, VT_STORED } from './lattice';
import { VT_ATLAS_FORMAT } from './bindings';

export type VtGroup = 'dust';
export interface VtSlot { group: VtGroup; slot: number; sub: number; flat: boolean }
export interface VtPoolBudget { dustSlots: number }
export const VT_BUDGET_DESKTOP: VtPoolBudget = { dustSlots: 1792 };
export const VT_BUDGET_PHONE: VtPoolBudget = { dustSlots: 1152 };

/** Slot grid for n slots: x and y at most 16 (288 texels), z the rest. */
export function slotGrid(n: number): [number, number, number] {
  const x = Math.min(16, n), y = Math.min(16, Math.ceil(n / x));
  return [x, y, Math.ceil(n / (x * y))];
}

export class SlotList {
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
  readonly c1: GPUTexture;
  private dust: SlotList;

  constructor(device: GPUDevice, readonly budget: VtPoolBudget) {
    this.dustGrid = slotGrid(budget.dustSlots);
    this.dust = new SlotList(budget.dustSlots, VT_FLAT_PER_SLOT);
    const atlas = (grid: number[], stored: number, format: GPUTextureFormat, label: string) => device.createTexture({
      label, dimension: '3d', format, size: grid.map(g => g * stored) as [number, number, number],
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC,
    });
    this.c1 = atlas(this.dustGrid, VT_STORED, VT_ATLAS_FORMAT.c1, 'vt C1');
  }

  alloc(group: VtGroup, flat: boolean): VtSlot | null {
    const r = this.dust.alloc(flat);
    return r && { group, slot: r.slot, sub: r.sub, flat };
  }
  free(s: VtSlot) { this.dust.release(s.slot, s.sub, s.flat); }
  /** All bricks free, handed out in the order of a new pool. */
  clear() { this.dust = new SlotList(this.budget.dustSlots, VT_FLAT_PER_SLOT); }

  /** Texel origin of a slot (and flat sub-slot) in its atlas. */
  origin(s: VtSlot): [number, number, number] {
    const g = this.dustGrid;
    const n = VT_STORED;
    const sub = 6;
    return [(s.slot % g[0]) * n, (Math.floor(s.slot / g[0]) % g[1]) * n, Math.floor(s.slot / (g[0] * g[1])) * n + s.sub * sub];
  }

  bytes() {
    const vox = (g: number[], n: number) => g[0]! * g[1]! * g[2]! * n ** 3;
    return { dust: 2 * vox(this.dustGrid, VT_STORED),
      dustUsed: this.dust.used() };
  }

  destroy() { this.c1.destroy(); }
}

/** Bricks of clouds over a planet, beside the dust and with slots of their own: 18^3 texels of two halves, depth in the cloud and dryness. The texture is made with the first cloud. */
export const VT_CLOUD_SLOTS = 1024;
export class VtCloudPool {
  readonly grid = slotGrid(VT_CLOUD_SLOTS);
  private slots = new SlotList(VT_CLOUD_SLOTS, 1);
  private made: GPUTexture | null = null;
  constructor(private readonly device: GPUDevice) {}
  get texture(): GPUTexture {
    return this.made ??= this.device.createTexture({ label: 'grown clouds', dimension: '3d', format: 'rg16float', size: this.grid.map(g => g * VT_STORED) as [number, number, number], usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST });
  }
  alloc(): number | null { return this.slots.alloc(false)?.slot ?? null; }
  free(slot: number): void { this.slots.release(slot, 0, false); }
  used(): number { return this.slots.used(); }
  write(slot: number, words: Uint32Array<ArrayBuffer>): void {
    const g = this.grid, n = VT_STORED, origin = [slot % g[0] * n, Math.floor(slot / g[0]) % g[1] * n, Math.floor(slot / (g[0] * g[1])) * n];
    this.device.queue.writeTexture({ texture: this.texture, origin }, words, { bytesPerRow: 4 * n, rowsPerImage: n }, [n, n, n]);
  }
  get bytes(): number { return this.made ? 4 * VT_CLOUD_SLOTS * VT_STORED ** 3 : 0; }
  destroy(): void { this.made?.destroy(); this.made = null; }
}
