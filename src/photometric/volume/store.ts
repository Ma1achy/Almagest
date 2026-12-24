/**
 * What the volume holds on the card whatever scene is shown: the one owner, from which scenes borrow. A scene that is being built takes
 * nothing of it; what it needs is handed out once it is shown.
 */
import { VtFill } from './fill';
import { vtFillData } from './fill-tables';
import type { VtGasMaps } from './gas';
import { VtPool, type VtPoolBudget } from './pool';
import { VtResidency } from './residency';
import { MAX_SYSTEMS, type VtBuilt, type VtScene } from './scene';
import { VtTree } from './tree';

export class VtStore {
  readonly pool: VtPool;
  readonly fill: VtFill;
  /** The gas maps of the galaxies shown. Those of a coming scene are made beside them, so at most both are held. */
  gas: VtGasMaps | null = null;
  /** What the filling of bricks reads of each galaxy (vtFillData), with places for MAX_SYSTEMS. Written when a scene is shown. */
  readonly fillData: GPUBuffer;
  constructor(device: GPUDevice, budget: VtPoolBudget) {
    this.pool = new VtPool(device, budget); this.fill = new VtFill(device, this.pool);
    this.fillData = device.createBuffer({ label: 'vt fill data', size: vtFillData([], [], MAX_SYSTEMS).byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  }
  get ready(): Promise<void> { return this.fill.ready; }
  /** The one tree of the galaxies shown, and which of its nodes have a brick. */
  tree: VtTree | null = null; res: VtResidency | null = null;

  /**
   * Another scene is shown (null: none): its galaxies come into the tree, and nobody names a brick of the one before any more. A galaxy whose box
   * is not sound is refused before anything changes, so the scene before stays whole.
   */
  show(scene: VtBuilt | null): VtScene | null {
    const tree = scene && new VtTree();
    for (const { desc, hang } of scene?.systems ?? []) { const system = tree!.addSystem(desc); hang?.(tree!, system); }
    this.pool.clear();
    if (this.gas !== (scene?.gas ?? null)) this.gas?.destroy();
    this.gas = scene?.gas ?? null; this.tree = tree; this.res = tree && new VtResidency(tree, this.pool, scene!.maxLevel);
    return scene && Object.assign(scene, { tree: this.tree!, res: this.res! });
  }
  destroy(): void { this.pool.destroy(); this.fill.destroy(); this.fillData.destroy(); this.gas?.destroy(); this.gas = null; }
}
