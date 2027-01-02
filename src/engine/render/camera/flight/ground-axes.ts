import { convertVector, sameFrame, type Frame } from '../../../../core/physics/frames/coordinates';
import { cameraQuaternionFromRows } from './orientation';
import type { CameraState } from './state';

function sameAxes(a: Frame | null, b: Frame | null): boolean {
  return a === b || !!a && !!b && a.rotation.every((x, i) => x === b.rotation[i]) && sameAxes(a.parent, b.parent);
}

interface GroundAxes {
  frame: Frame;
  rows: Float64Array;
  start: CameraState['flyQuat'];
  shown: CameraState['flyQuat'];
}

const turning = new WeakMap<CameraState, GroundAxes>();

export function turnWithGround(camera: CameraState, rows: () => Float64Array, from: Frame, to: Frame, scene: Frame) {
  if (sameAxes(from, to)) return;
  const last = turning.get(camera);
  const basis = last && last.shown === camera.flyQuat && sameFrame(last.frame, from) ? last :
    { frame: from, rows: rows(), start: camera.flyQuat, shown: camera.flyQuat };
  if (sameAxes(basis.frame, to)) camera.flyQuat = basis.start;
  else {
    const { rows } = basis, turned = [0, 3, 6].flatMap(k =>
      convertVector(convertVector([rows[k]!, rows[k + 1]!, rows[k + 2]!], scene, basis.frame), to, scene));
    const length = Math.hypot(turned[0]!, turned[1]!, turned[2]!);
    camera.flyQuat = cameraQuaternionFromRows(turned.map(x => x / length));
  }
  basis.shown = camera.flyQuat;
  turning.set(camera, basis);
}
