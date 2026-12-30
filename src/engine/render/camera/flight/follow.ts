import { convert, convertVector, positionAt, type Frame, type FramePosition, type Vec3 } from '../../../../core/physics/frames/coordinates';
import type { FlightFrames } from '../../../../core/physics/frames/flight';
import { Reframed } from '../../../../core/physics/frames/reframe';
import { cameraQuaternionFromRows } from './orientation';
import { scale, unit } from '../../../../core/math/vec';
import { cameraPlace, cameraViewKey, orbitDistance, type CameraState } from './state';
import { viewAxes } from './view-axes';

export function ridesGalaxy(camera: CameraState, at: FramePosition, scene: Frame) {
  if (!scene.parent || scene.kind !== 'galaxy') return false;
  if (camera.mode !== 'fly') return true;
  for (let frame: Frame | null = at.frame; frame; frame = frame.parent) if (frame.id === scene.id) return true;
  return false;
}

interface Pose {
  camera: CameraState;
  at: FramePosition;
  scene: Frame;
}

export class GalaxyRide {
  private last?: { pose: Pose; view: string; scene: Frame };

  move(camera: CameraState, frames: FlightFrames, moved: Reframed): CameraState {
    const { scene } = frames, to = moved.scene, at = cameraPlace(camera, frames);
    const follows = ridesGalaxy(camera, at, scene), last = this.last;
    const view = cameraViewKey(camera);
    const saved = last?.scene === scene && last.view === view;
    const pose = saved ? last.pose : { camera: { ...camera }, at, scene };
    const basis = pose.camera, ratio = pose.scene.unitPc / to.unitPc;
    const vector = (v: Vec3 | undefined) => v && (ratio === 1 ? v : scale(v, ratio));
    const length = (value: number | undefined) => value === undefined ? undefined : value * ratio;
    const along = { ...camera };
    if (follows && camera.mode !== 'fly') {
      along.panGal = vector(basis.panGal)!;
      along.aim = vector(basis.aim);
      along.orbitDistance = ratio === 1 ? basis.orbitDistance : orbitDistance(basis) * ratio;
      along.zoom = camera.sensorShortMm && camera.focalLength_mm ? camera.zoom : basis.zoom / ratio;
      along.place = undefined;
    } else {
      const root = scene.parent!;
      const place = follows
        ? positionAt(moved.frame(at.frame), at.frame.id === scene.id ? vector(pose.at.offset)! : at.offset, at.cell)
        : convert(at, root);
      along.flyPos = [...convert(place, to).offset];
      along.place = { at: place, flyPos: [...along.flyPos] };
      along.aim = follows ? vector(basis.aim) : basis.aim && convert(convert(positionAt(pose.scene, basis.aim), root), to).offset;
      if (basis.lock) {
        const targetFrame = basis.lock.target.frame;
        const lockedTarget = follows
          ? positionAt(moved.frame(targetFrame), targetFrame.id === scene.id ? vector(basis.lock.target.offset)! : basis.lock.target.offset, basis.lock.target.cell)
          : convert(basis.lock.target, root);
        along.lock = { ...basis.lock, target: lockedTarget };
      }
      if (!follows) {
        along.flyQuat = pose.scene.rotation.every((x, i) => x === to.rotation[i]) ? basis.flyQuat :
          cameraQuaternionFromRows(viewAxes(basis, { scene: pose.scene, known: [] }, root).flatMap(v => unit(convertVector(v, root, to))));
      }
    }
    if (camera.flyVel) along.flyVel = follows ? scale(camera.flyVel, scene.unitPc / to.unitPc) :
      convertVector(convertVector(camera.flyVel, scene, scene.parent!), scene.parent!, to);
    if (basis.nearClip !== undefined) along.nearClip = length(basis.nearClip);
    this.last = { pose, scene: to, view: cameraViewKey(along) };
    return along;
  }
}
