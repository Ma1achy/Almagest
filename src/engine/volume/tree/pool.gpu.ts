/**
 * Brick pools (BRICKS.md sections 3.4 and 6.5): shared 3D atlases per
 * channel group, allocated by slot. A slot is 18^3 texels and holds one
 * full brick or three flat ones (18 x 18 x 6, stacked in z). Pool sizes are
 * parameters from the memory budget, never a device branch.
 */
import { VT_STORED } from '../../../universe/web/lattice';
import { VT_ATLAS_FORMAT } from '../bindings';
import { type VtSlot, type VtPoolBudget, slotGrid, VtSlots } from './slots';

export class VtPool extends VtSlots {
  readonly dustGrid: [number, number, number];
  readonly c1: GPUTexture;

  constructor(device: GPUDevice, budget: VtPoolBudget) {
    super(budget);
    this.dustGrid = slotGrid(budget.dustSlots);
    const atlas = (grid: number[], stored: number, format: GPUTextureFormat, label: string) => device.createTexture({
      label, dimension: '3d', format, size: grid.map(g => g * stored) as [number, number, number],
      usage: GPUTextureUsage.TEXTURE_BINDING | GPUTextureUsage.COPY_DST | GPUTextureUsage.COPY_SRC,
    });
    this.c1 = atlas(this.dustGrid, VT_STORED, VT_ATLAS_FORMAT.c1, 'vt C1');
  }

  origin(s: VtSlot): [number, number, number] {
    const g = this.dustGrid;
    const n = VT_STORED;
    const sub = 6;
    return [(s.slot % g[0]) * n, (Math.floor(s.slot / g[0]) % g[1]) * n, Math.floor(s.slot / (g[0] * g[1])) * n + s.sub * sub];
  }

  bytes() {
    const vox = (g: number[], n: number) => g[0]! * g[1]! * g[2]! * n ** 3;
    return { dust: 2 * vox(this.dustGrid, VT_STORED),
      dustUsed: this.dustUsed };
  }

  destroy() { this.c1.destroy(); }
}
