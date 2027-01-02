import type { FlatScene, FlatSpace } from '../debug-picture/scene';
import { FlatView } from '../debug-picture/view';
import type { FlatFrame } from '../frame/hosts';

export const same = (a: FlatSpace, b: FlatSpace | undefined) => a.frame.id === b?.frame.id && a.cell.every((value, axis) => value === b.cell[axis]);

export class MatterViews {
  private spaces: readonly FlatSpace[] = [];
  private readonly own = new FlatView();

  pack({ spaces }: Pick<FlatScene, 'spaces'>): void { this.spaces = [...spaces]; }

  of(now: FlatView, { scene, camera, frames }: Pick<FlatFrame, 'scene' | 'camera' | 'frames'>): FlatView {
    if (this.spaces.every((space, i) => same(space, scene.spaces[i]))) return now;
    this.own.nowS = now.nowS;
    this.own.allFar = now.allFar;
    this.own.update(camera, frames, this.spaces);
    return this.own;
  }
}
