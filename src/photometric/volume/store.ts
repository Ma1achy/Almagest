/**
 * What the volume holds on the card whatever scene is shown: the one owner, from which scenes borrow. A scene that is being built takes
 * nothing of it; what it needs is handed out once it is shown.
 */
import { VtFill } from './fill';
import { VtPool, type VtPoolBudget } from './pool';

export class VtStore {
  readonly pool: VtPool;
  readonly fill: VtFill;
  constructor(device: GPUDevice, budget: VtPoolBudget) { this.pool = new VtPool(device, budget); this.fill = new VtFill(device, this.pool); }
  get ready(): Promise<void> { return this.fill.ready; }
  /** Another scene is shown, with a tree of its own: nobody names a brick of the one before any more. */
  clear(): void { this.pool.clear(); }
  destroy(): void { this.pool.destroy(); this.fill.destroy(); }
}
