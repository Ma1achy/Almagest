/**
 * What the volume holds on the card whatever scene is shown: the one owner, from which scenes borrow. A scene that is being built takes
 * nothing of it; what it needs is handed out once it is shown.
 */
import { VtFill } from './fill';
import type { VtGasMaps } from './gas';
import { VtPool, type VtPoolBudget } from './pool';

export class VtStore {
  readonly pool: VtPool;
  readonly fill: VtFill;
  /** The gas maps of the galaxies shown. Those of a coming scene are made beside them, so at most both are held. */
  gas: VtGasMaps | null = null;
  constructor(device: GPUDevice, budget: VtPoolBudget) { this.pool = new VtPool(device, budget); this.fill = new VtFill(device, this.pool); }
  get ready(): Promise<void> { return this.fill.ready; }
  /** Another scene is shown, with a tree and gas maps of its own (null: none): nobody names a brick of the one before any more. */
  show(gas: VtGasMaps | null): void { this.pool.clear(); if (this.gas !== gas) this.gas?.destroy(); this.gas = gas; }
  destroy(): void { this.pool.destroy(); this.fill.destroy(); this.gas?.destroy(); this.gas = null; }
}
