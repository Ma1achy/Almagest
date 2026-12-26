import type { CameraState } from '../../core/camera';
import type { Frame } from '../../core/frames';
import { type FlatScene, Shape } from '../../engine/flat-scene';
import { webLevel, type WebSelection } from '../../engine/level-web';
import { WebTree } from '../../engine/web-tree';
import type { Cell, WorldLevel } from '../../engine/world-level';
import type { FlatChange } from '../../universe/flat-catalogue';

const DIRECT_NEIGHBOURS = 256;

export class CatalogueMarks {
  private pending: FlatChange[] = [];
  private keys: string[] = [];
  private slots = new Map<string, number>();
  private positions: Float64Array = new Float64Array(0);
  private start = -1;
  private frame = -1;
  private dirty: number[] = [];
  private tree?: WebTree;
  private treeUnitPc = 0;
  count = 0;

  stage(edit: FlatChange) {
    if (edit.reset) this.pending.length = 0;
    this.pending.push(edit);
  }

  clear(positions: Float64Array) {
    this.pending.length = this.keys.length = 0;
    this.slots.clear();
    this.start = -1;
    this.dirty.length = 0;
    this.positions = positions;
    this.count = positions.length / 3;
    this.tree = undefined;
  }

  publish() {
    const pending = this.pending;
    this.pending = [];
    if (pending[0]?.reset) this.clear(new Float64Array(0));
    for (const { removed } of pending) for (const key of removed) {
      const slot = this.slots.get(key)!;
      const last = --this.count;
      if (slot !== last) {
        const moved = this.keys[last]!;
        this.keys[slot] = moved;
        this.slots.set(moved, slot);
        this.dirty.push(slot);
        this.positions.copyWithin(slot * 3, last * 3, last * 3 + 3);
      }
      this.keys.pop();
      this.slots.delete(key);
    }
    for (const { keys, positions } of pending) {
      const need = 3 * (this.count + keys.length);
      if (this.positions.length < need) {
        const more = new Float64Array(Math.max(need, 2 * this.positions.length));
        more.set(this.positions);
        this.positions = more;
      }
      keys.forEach((key, i) => {
        let slot = this.slots.get(key);
        if (slot === undefined) {
          slot = this.count++;
          this.slots.set(key, slot);
          this.keys.push(key);
        }
        this.dirty.push(slot);
        this.positions.set(positions.subarray(3 * i, 3 * i + 3), 3 * slot);
      });
    }
    this.tree = undefined;
  }

  draw(out: FlatScene, frame: number) {
    const p = this.positions, start = out.marks.count;
    const mark = (i: number) => out.mark(frame, p[i]!, p[i + 1]!, p[i + 2]!, 0xff84d6ff, 4, 2, Shape.diamond);
    if (start !== this.start || frame !== this.frame) {
      for (let i = 0; i < 3 * this.count; i += 3) mark(i);
      this.start = start;
      this.frame = frame;
    } else {
      for (const slot of this.dirty) if (slot < this.count) {
        out.marks.count = start + slot;
        mark(3 * slot);
      }
      out.marks.count = start + this.count;
    }
    this.dirty.length = 0;
  }

  level(camera: CameraState, sceneFrame: Frame, selection: WebSelection): WorldLevel<Cell> {
    if (this.count > DIRECT_NEIGHBOURS) {
      if (!this.tree || this.treeUnitPc !== sceneFrame.unitPc) {
        this.tree = new WebTree([0, 0, 0], sceneFrame.unitPc, 'neighbours');
        this.treeUnitPc = sceneFrame.unitPc;
        this.tree.setPositions(this.positions, this.count, this.keys.length ? this.keys : undefined);
      }
      return webLevel({
        tree: this.tree,
        space: { frame: sceneFrame, cell: [0, 0, 0] },
        camera,
        selection,
      });
    }
    return {
      here: () => this.count ? [{ address: 'web' }] : [],
      size: () => ({ distanceM: 0, radiusM: 0, errorM: 0 }),
      children: () => [],
      flat: (_, eye, out) => {
        this.draw(out, out.space(eye.frames.scene));
        selection.drawnMarks = selection.standsFor = this.count;
      },
    };
  }
}
