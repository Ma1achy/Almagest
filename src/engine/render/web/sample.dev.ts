import type { FlightFrames } from '../../../core/physics/frames/flight';
import type { CameraState } from '../camera/flight/state';
import { markPoints } from '../debug-picture/mark-positions.dev';
import type { FlatScene } from '../debug-picture/scene';
import { FlatView } from '../debug-picture/view';
import type { WebCell, WebTree } from './tree';

export function webMarkWeights(tree: WebTree, chosen: readonly WebCell[]) {
  const runs = chosen.map(cell => tree.marksFor(cell, 0));
  const weights = new Uint32Array(runs.reduce((sum, { markCount }) => sum + markCount, 0));
  let offset = 0;
  for (const { counts } of runs) { weights.set(counts, offset); offset += counts.length; }
  return weights;
}

export function webMarkPoints(scene: FlatScene, { originCell, unitMpc }: WebTree, camera: CameraState, frames: FlightFrames, nowS: number) {
  const view = new FlatView(), { marks } = scene;
  view.nowS = nowS;
  view.update(camera, frames, scene.spaces);
  const drawn = markPoints(view.rows.floats, marks.words.subarray(0, marks.count * marks.stride));
  const pointsMpc = new Float64Array(3 * marks.count);
  for (let i = 0; i < marks.count; i++) {
    for (let axis = 0; axis < 3; axis++) pointsMpc[3 * i + axis] = originCell[axis]! + unitMpc * drawn[4 * i + axis]!;
  }
  return pointsMpc;
}
