import { dot } from '../../../core/math/vec';
import { convert, type FramePosition, type Vec3 } from '../../../core/physics/frames/coordinates';
import { parsecM } from '../../../core/physics/constants';
import type { FlightFrames } from '../../../core/physics/frames/flight';
import { cameraFocalPx, cameraFrame, cameraPlace, cameraRotationMatrix, type CameraState } from '../camera/flight/state';

export interface CameraSnap {
  readonly right: Vec3;
  readonly down: Vec3;
  readonly forward: Vec3;
  readonly eyeUnits: Vec3;
  readonly unitM: number;
  readonly focalPx: number;
  readonly sceneFrameId: string;
  readonly place: FramePosition;
}

export interface ReprojectTransform {
  readonly prevRightFromCurr: Vec3;
  readonly prevDownFromCurr: Vec3;
  readonly prevForwardFromCurr: Vec3;
  readonly deltaEyePrevCamM: Vec3;
  readonly valid: boolean;
}

const IDENTITY_TRANSFORM: ReprojectTransform = {
  prevRightFromCurr: [1, 0, 0],
  prevDownFromCurr: [0, 1, 0],
  prevForwardFromCurr: [0, 0, 1],
  deltaEyePrevCamM: [0, 0, 0],
  valid: true,
};

export function snapshotCamera(camera: CameraState, frames: FlightFrames): CameraSnap {
  const rot = cameraRotationMatrix(camera);
  const frame = cameraFrame(camera);
  const right: Vec3 = [rot[0]!, rot[1]!, rot[2]!];
  const down: Vec3 = [rot[3]!, rot[4]!, rot[5]!];
  const back: Vec3 = [rot[6]!, rot[7]!, rot[8]!];
  const forward: Vec3 = [-back[0], -back[1], -back[2]];
  const eyeUnits: Vec3 = [
    frame.origin[0] + frame.shift * back[0],
    frame.origin[1] + frame.shift * back[1],
    frame.origin[2] + frame.shift * back[2],
  ];
  return {
    right,
    down,
    forward,
    eyeUnits,
    unitM: frames.scene.unitPc * parsecM,
    focalPx: cameraFocalPx(camera),
    sceneFrameId: frames.scene.id,
    place: cameraPlace(camera, frames),
  };
}

export function reprojectTransform(prev: CameraSnap | undefined, curr: CameraSnap, frames: FlightFrames): ReprojectTransform {
  if (!prev) return { ...IDENTITY_TRANSFORM, valid: false };
  const pr = prev.right;
  const pd = prev.down;
  const pf = prev.forward;
  const cr = curr.right;
  const cd = curr.down;
  const cf = curr.forward;

  const prevRightFromCurr: Vec3 = [dot(pr, cr), dot(pr, cd), dot(pr, cf)];
  const prevDownFromCurr: Vec3 = [dot(pd, cr), dot(pd, cd), dot(pd, cf)];
  const prevForwardFromCurr: Vec3 = [dot(pf, cr), dot(pf, cd), dot(pf, cf)];

  let dx = 0;
  let dy = 0;
  let dz = 0;
  if (prev.sceneFrameId === curr.sceneFrameId) {
    dx = (curr.eyeUnits[0] - prev.eyeUnits[0]) * curr.unitM;
    dy = (curr.eyeUnits[1] - prev.eyeUnits[1]) * curr.unitM;
    dz = (curr.eyeUnits[2] - prev.eyeUnits[2]) * curr.unitM;
  } else {
    const prevInCurr = convert(prev.place, frames.scene);
    const cell = frames.scene.cellSize;
    const prevX = (prevInCurr.cell[0] - curr.place.cell[0]) * cell + prevInCurr.offset[0];
    const prevY = (prevInCurr.cell[1] - curr.place.cell[1]) * cell + prevInCurr.offset[1];
    const prevZ = (prevInCurr.cell[2] - curr.place.cell[2]) * cell + prevInCurr.offset[2];
    dx = (curr.place.offset[0] - prevX) * curr.unitM;
    dy = (curr.place.offset[1] - prevY) * curr.unitM;
    dz = (curr.place.offset[2] - prevZ) * curr.unitM;
  }
  const dEye: Vec3 = [dx, dy, dz];
  const deltaEyePrevCamM: Vec3 = [dot(pr, dEye), dot(pd, dEye), dot(pf, dEye)];
  const finite = Number.isFinite(deltaEyePrevCamM[0]) && Number.isFinite(deltaEyePrevCamM[1]) && Number.isFinite(deltaEyePrevCamM[2]);
  return {
    prevRightFromCurr,
    prevDownFromCurr,
    prevForwardFromCurr,
    deltaEyePrevCamM: finite ? deltaEyePrevCamM : [0, 0, 0],
    valid: true,
  };
}

// source: OURS, a tenth of a right angle and a little, and four times the way of the frame before
const TURN_COS = Math.cos(0.15), STRIDE_GROWTH = 4;

// source: OURS, a flight does not go a thousand times the way of its last frame, nor a hundredth of the way to the middle of its frame of reference from rest
const LEAP_STRIDES = 1000, LEAP_SHARE = 0.01;

const leapsFrom = ({ eyeUnits, unitM }: CameraSnap, wayM: number, strideM: number): boolean => wayM > Math.max(LEAP_STRIDES * strideM, LEAP_SHARE * Math.hypot(...eyeUnits) * unitM);
const wayFrom = (from: CameraSnap, now: CameraSnap, frames: FlightFrames): number => Math.hypot(...reprojectTransform(from, now, frames).deltaEyePrevCamM);

export class EyeLeaps {
  private last?: CameraSnap;
  private strideM = 0;

  // source: OURS, an eye that has just opened has come by no flight either
  see(now: CameraSnap, frames: FlightFrames): boolean {
    const { last, strideM } = this, wayM = last ? wayFrom(last, now, frames) : 0, leaps = !last || leapsFrom(last, wayM, strideM);
    this.last = now;
    this.strideM = leaps ? 0 : wayM;
    return leaps;
  }
}

export class LightPlace {
  private asked?: CameraSnap;
  private light?: CameraSnap;
  private last?: CameraSnap;
  private strideM = 0;

  ask(eye: CameraSnap): void { this.asked = eye; }
  answered(): void { this.light = this.asked; }

  isLeft(now: CameraSnap, frames: FlightFrames): boolean {
    const { light, last } = this, way = (from: CameraSnap) => wayFrom(from, now, frames);
    this.last = now;
    const strideM = last ? way(last) : 0;
    if (light && leapsFrom(light, way(light), this.strideM)) return true;
    this.strideM = strideM;
    return false;
  }
}

export class EyeJumps {
  private was?: CameraSnap;
  private strideM = 0;
  count = 0;

  see(now: CameraSnap, frames: FlightFrames): number {
    const { was } = this;
    this.was = now;
    if (!was) return this.count;
    const way = reprojectTransform(was, now, frames), strideM = Math.hypot(...way.deltaEyePrevCamM), before = this.strideM;
    this.strideM = strideM;
    if (was.place.frame.id !== now.place.frame.id || dot(was.forward, now.forward) < TURN_COS || strideM > STRIDE_GROWTH * before) this.count++;
    return this.count;
  }
}
