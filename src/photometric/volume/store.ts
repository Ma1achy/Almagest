/**
 * What the volume holds on the card whatever scene is shown: the one owner, from which scenes borrow. A scene that is being built takes
 * nothing of it; what it needs is handed out once it is shown.
 */
import { VtFill } from './fill';
import { vtFillData } from './fill-tables';
import type { VtGasMaps } from './gas';
import { VtCloudPool, VtPool, type VtPoolBudget } from './pool';
import { VtResidency } from './residency';
import { MAX_SYSTEMS, type VtBuilt, type VtRooted, type VtScene } from './scene';
import { VtTree } from './tree';

export class VtStore {
  readonly pool: VtPool;
  /** Bricks of clouds over the planet that is shown. */
  readonly clouds: VtCloudPool;
  readonly fill: VtFill;
  /** The gas maps of the galaxies shown. Those of a coming scene are made beside them, so at most both are held. */
  gas: VtGasMaps | null = null;
  /** What the filling of bricks reads of each galaxy (vtFillData), with places for MAX_SYSTEMS. Written when a scene is shown. */
  readonly fillData: GPUBuffer;
  constructor(device: GPUDevice, budget: VtPoolBudget) {
    this.pool = new VtPool(device, budget); this.clouds = new VtCloudPool(device); this.fill = new VtFill(device, this.pool);
    this.fillData = device.createBuffer({ label: 'vt fill data', size: vtFillData([], [], MAX_SYSTEMS).byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  }
  get ready(): Promise<void> { return this.fill.ready; }
  /** The one tree of the galaxies shown, and which of its nodes have a brick. */
  tree: VtTree | null = null; res: VtResidency | null = null;

  /** The tree for whoever stands in it beside the galaxies; where no galaxy is shown there is one for them alone. Another scene may bring another tree: a guest that finds itself in none comes in again. */
  get ground(): VtTree { return this.tree ??= new VtTree(); }

  /**
   * Another scene is shown (null: none): its galaxies come into the tree, and nobody names a brick of the one before any more. A galaxy whose box
   * is not sound is refused before anything changes, so the scene before stays whole. One that was there already (VtScene.stays) keeps its nodes and
   * bricks; what the others had goes to those that come.
   */
  show(scene: VtBuilt | null): VtScene | null {
    const fresh = scene && new VtTree(), into = (tree: VtTree, { desc, hang }: VtRooted) => { const system = tree.addSystem(desc); hang?.(tree, system); };
    for (const s of scene?.systems ?? []) into(fresh!, s);
    // Made beside another scene than the one shown now: nothing of it is known to be the same.
    const stays = scene && this.shown && scene.from === this.shown ? scene.stays : [], old = this.tree;
    if (scene && old && stays.some(n => n !== undefined)) {
      old.systems.forEach((_, n) => { if (!stays.includes(n)) { this.res!.drop(n); old.removeSystem(n); } });
      old.arrange(stays);
      scene.systems.forEach((s, i) => { if (stays[i] === undefined) into(old, s); else old.place(i, s.desc); });
    } else {
      this.pool.clear();
      this.tree = fresh; this.res = fresh && new VtResidency(fresh, this.pool, scene!.maxLevel);
    }
    if (this.gas !== (scene?.gas ?? null)) this.gas?.destroy();
    this.gas = scene?.gas ?? null;
    if (scene) scene.from = null;
    this.shown = scene;
    return scene && Object.assign(scene, { tree: this.tree!, res: this.res!, stays });
  }
  private shown: VtBuilt | null = null;
  destroy(): void { this.pool.destroy(); this.clouds.destroy(); this.fill.destroy(); this.fillData.destroy(); this.gas?.destroy(); this.gas = null; }
}
