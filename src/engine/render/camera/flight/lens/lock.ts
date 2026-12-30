import { cross, dot, scale, unit } from '../../../../../core/math/vec';
import { lightSpeedMS, parsecM } from '../../../../../core/physics/constants';
import {
  commonFrame,
  convert,
  convertVector,
  move,
  positionAt,
  sameFrame,
  separationPc,
  type Frame,
  type FramePosition,
  type Vec3,
} from '../../../../../core/physics/frames/coordinates';
import type { FlightFrames } from '../../../../../core/physics/frames/flight';
import { failed, succeeded, type Result } from '../../../../../core/result';
import type { Metres, Pixels, Radians } from '../../../../../core/units';
import { moment as clampMoment, nearestSteps, type Moment } from '../../../../../universe/time/clock';
import {
  cameraEye,
  cameraFocalPx,
  cameraFrame,
  cameraFovYDeg,
  cameraPlace,
  cameraRotationMatrix,
  orientAlongBack,
  type CameraState,
} from '../state';

export type LensHold = 'star' | 'body' | 'ground';

export interface LensLock {
  readonly address?: string;
  readonly target: FramePosition;
  readonly panRad: readonly [number, number];
  readonly hold?: LensHold;
  readonly lightTime?: boolean;
}

export interface LockedSight {
  readonly eye: Vec3;
  readonly origin: Vec3;
  readonly originPos: FramePosition;
  readonly shift: number;
  readonly axial: number;
  readonly axes: readonly [Vec3, Vec3, Vec3];
  readonly distanceM: Metres;
  readonly distancePc: number;
  readonly locked: boolean;
  readonly panRad: readonly [number, number];
  readonly frame: Frame;
}

export type LockFault =
  | { readonly kind: 'coincident'; readonly say: string }
  | { readonly kind: 'invalid-zoom'; readonly say: string };

// source: docs/endless-zoom.md §2.2, widest fish-eye to sub-nanoarcsecond flare resolution
export const MIN_FIELD_RAD: Radians = 1e-17;
export const MAX_FIELD_RAD: Radians = (170 * Math.PI) / 180;
// source: engine/render/debug-picture/view.ts, one millimetre local near plane
const LOCAL_NEAR_M: Metres = 1e-3;

export function tangentBasis(back: Vec3, hintDown: Vec3, hintRight: Vec3): [Vec3, Vec3, Vec3] {
  const b = unit(back);
  const upDot = dot(hintDown, b);
  let down: Vec3 = [hintDown[0] - upDot * b[0], hintDown[1] - upDot * b[1], hintDown[2] - upDot * b[2]];
  let norm = Math.hypot(...down);
  if (norm < 1e-6) {
    const rightDot = dot(hintRight, b);
    down = [hintRight[0] - rightDot * b[0], hintRight[1] - rightDot * b[1], hintRight[2] - rightDot * b[2]];
    norm = Math.hypot(...down);
  }
  if (norm < 1e-6) {
    const fallback: Vec3 = Math.abs(b[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    const fbDot = dot(fallback, b);
    down = [fallback[0] - fbDot * b[0], fallback[1] - fbDot * b[1], fallback[2] - fbDot * b[2]];
    norm = Math.hypot(...down);
  }
  down = [down[0] / norm, down[1] / norm, down[2] / norm];
  const right = unit(cross(down, b));
  return [right, down, b];
}

function unitVectorIn(vector: Vec3, from: Frame, to: Frame): Vec3 {
  const turned = convertVector(vector, from, to);
  const length = Math.hypot(...turned);
  return length > 0 ? [turned[0] / length, turned[1] / length, turned[2] / length] : [0, 0, 1];
}

function currentRowsIn(cam: CameraState, frames: FlightFrames, to: Frame): [Vec3, Vec3, Vec3] {
  const rows = cameraRotationMatrix(cam);
  return [
    unitVectorIn([rows[0]!, rows[1]!, rows[2]!], frames.scene, to),
    unitVectorIn([rows[3]!, rows[4]!, rows[5]!], frames.scene, to),
    unitVectorIn([rows[6]!, rows[7]!, rows[8]!], frames.scene, to),
  ];
}

export function fieldOfViewRad(cam: CameraState): Radians {
  return 2 * Math.atan(cam.height / (2 * cameraFocalPx(cam)));
}

export function retardedMoment(now: Moment, distanceM: Metres): Moment {
  if (!(distanceM > 0 && Number.isFinite(distanceM))) return now;
  return clampMoment(now - nearestSteps(distanceM / lightSpeedMS));
}

export function lockCameraOn(
  cam: CameraState,
  frames: FlightFrames,
  target: FramePosition,
  options?: { address?: string; hold?: LensHold; lightTime?: boolean },
): Result<LockedSight, LockFault> {
  const eyePlace = cameraPlace(cam, frames);
  const deltaPc = separationPc(eyePlace, target);
  const distancePc = Math.hypot(...deltaPc);
  if (!(distancePc > 0 && Number.isFinite(distancePc))) {
    return failed({ kind: 'coincident', say: 'Cannot lock onto a target at the eye position.' });
  }
  const common = commonFrame(eyePlace.frame, target.frame);
  const backCommon: Vec3 = [-deltaPc[0] / distancePc, -deltaPc[1] / distancePc, -deltaPc[2] / distancePc];
  const backScene = unitVectorIn(backCommon, common, frames.scene);
  const flyPos = [...convert(eyePlace, frames.scene).offset] as Vec3;
  const aim = [...convert(target, frames.scene).offset] as Vec3;
  cam.mode = 'fly';
  cam.flyPos = flyPos;
  cam.place = { at: eyePlace, flyPos: [...flyPos] };
  orientAlongBack(cam, backScene);
  cam.aim = aim;
  cam.lock = {
    ...(options?.address !== undefined && { address: options.address }),
    target,
    panRad: [0, 0],
    ...(options?.hold !== undefined && { hold: options.hold }),
    ...(options?.lightTime !== undefined && { lightTime: options.lightTime }),
  };
  return succeeded(cameraFrameIn(cam, frames, target.frame));
}

export function clearLock(cam: CameraState): void {
  cam.lock = undefined;
  cam.aim = undefined;
}

export function panLockedPixels(cam: CameraState, dxPx: Pixels, dyPx: Pixels): boolean {
  if (!cam.lock || !Number.isFinite(dxPx) || !Number.isFinite(dyPx)) return false;
  const focal = cameraFocalPx(cam);
  if (!(focal > 0 && Number.isFinite(focal))) return false;
  const [panX, panY] = cam.lock.panRad;
  cam.lock = {
    ...cam.lock,
    panRad: [panX + dxPx / focal, panY + dyPx / focal],
  };
  return true;
}

export function zoomLogField(
  cam: CameraState,
  factor: number,
  minFieldRad: Radians = MIN_FIELD_RAD,
  maxFieldRad: Radians = MAX_FIELD_RAD,
): Result<Radians, LockFault> {
  if (!(factor > 0 && Number.isFinite(factor))) {
    return failed({ kind: 'invalid-zoom', say: 'Give a positive finite zoom factor.' });
  }
  const currentFocal = cameraFocalPx(cam);
  const minFocal = cam.height / (2 * Math.tan(0.5 * maxFieldRad));
  const maxFocal = cam.height / (2 * Math.tan(0.5 * minFieldRad));
  const nextFocal = Math.min(maxFocal, Math.max(minFocal, currentFocal * factor));
  const ratio = nextFocal / currentFocal;
  if (cam.sensorShortMm && cam.focalLength_mm) {
    cam.focalLength_mm *= ratio;
    cam.zoom *= ratio;
    cam.fovYDeg = cameraFovYDeg(cam);
  } else if (cam.mode === 'fly') {
    cam.fovYDeg = (360 / Math.PI) * Math.atan(cam.height / (2 * nextFocal));
  } else {
    cam.zoom *= ratio;
    cam.fovYDeg = cameraFovYDeg(cam);
  }
  return succeeded(fieldOfViewRad(cam));
}

export function cameraFrameIn(cam: CameraState, frames: FlightFrames, to: Frame): LockedSight {
  const eyePlace = cameraPlace(cam, frames);
  const eyePosInTo = convert(eyePlace, to);
  const eyeInTo = eyePosInTo.offset;
  if (cam.lock) {
    const { target, panRad } = cam.lock;
    const deltaPc = separationPc(eyePlace, target);
    const distancePc = Math.hypot(...deltaPc);
    if (distancePc > 0 && Number.isFinite(distancePc)) {
      const common = commonFrame(eyePlace.frame, target.frame);
      const backCommon: Vec3 = [-deltaPc[0] / distancePc, -deltaPc[1] / distancePc, -deltaPc[2] / distancePc];
      const backInTo = unitVectorIn(backCommon, common, to);
      const [hintRight, hintDown] = currentRowsIn(cam, frames, to);
      const axes = tangentBasis(backInTo, hintDown, hintRight);
      const shift = distancePc / to.unitPc;
      const targetPosInTo = convert(target, to);
      const panShift: Vec3 = [
        shift * (panRad[0] * axes[0][0] + panRad[1] * axes[1][0]),
        shift * (panRad[0] * axes[0][1] + panRad[1] * axes[1][1]),
        shift * (panRad[0] * axes[0][2] + panRad[1] * axes[1][2]),
      ];
      const originPos = move(targetPosInTo, panShift);
      const axial = dot(eyeInTo, axes[2]);
      return {
        eye: eyeInTo,
        origin: originPos.offset,
        originPos,
        shift,
        axial,
        axes,
        distanceM: distancePc * parsecM,
        distancePc,
        locked: true,
        panRad,
        frame: to,
      };
    }
  }
  const axes = currentRowsIn(cam, frames, to);
  if (sameFrame(to, frames.scene)) {
    const base = cameraFrame(cam);
    const distancePc = Math.abs(base.shift) * to.unitPc;
    return {
      eye: base.eye,
      origin: base.origin,
      originPos: positionAt(to, base.origin),
      shift: base.shift,
      axial: base.axial,
      axes,
      distanceM: distancePc * parsecM,
      distancePc,
      locked: false,
      panRad: [0, 0],
      frame: to,
    };
  }
  if (cam.aim) {
    const aimPos = positionAt(frames.scene, cam.aim);
    const deltaPc = separationPc(eyePlace, aimPos);
    const distancePc = Math.hypot(...deltaPc);
    const shift = -(dot(convertVector(deltaPc, commonFrame(eyePlace.frame, frames.scene), to), axes[2])) / to.unitPc;
    if (shift > 0 && distancePc > 0) {
      const aimPosInTo = convert(aimPos, to);
      return {
        eye: eyeInTo,
        origin: aimPosInTo.offset,
        originPos: aimPosInTo,
        shift,
        axial: dot(eyeInTo, axes[2]),
        axes,
        distanceM: shift * to.unitPc * parsecM,
        distancePc: shift * to.unitPc,
        locked: true,
        panRad: [0, 0],
        frame: to,
      };
    }
  }
  const axial = dot(eyeInTo, axes[2]);
  return {
    eye: eyeInTo,
    origin: eyeInTo,
    originPos: eyePosInTo,
    shift: 0,
    axial,
    axes,
    distanceM: 0,
    distancePc: 0,
    locked: false,
    panRad: [0, 0],
    frame: to,
  };
}

export interface ProjectedPoint {
  readonly xPx: Pixels;
  readonly yPx: Pixels;
  readonly depthM: Metres;
  readonly radialOffsetM: Metres;
}

export function projectInFrame(
  cam: CameraState,
  frames: FlightFrames,
  point: FramePosition,
  nearM: Metres = LOCAL_NEAR_M,
): ProjectedPoint | null {
  const focal = cameraFocalPx(cam);
  const cx = 0.5 * cam.width;
  const cy = 0.5 * cam.height;
  if (cam.lock) {
    const sight = cameraFrameIn(cam, frames, cam.lock.target.frame);
    const common = commonFrame(cam.lock.target.frame, point.frame);
    const relM = scale(separationPc(cam.lock.target, point), parsecM);
    const axesCommon: [Vec3, Vec3, Vec3] = [
      unitVectorIn(sight.axes[0], sight.frame, common),
      unitVectorIn(sight.axes[1], sight.frame, common),
      unitVectorIn(sight.axes[2], sight.frame, common),
    ];
    const rxM = dot(relM, axesCommon[0]);
    const ryM = dot(relM, axesCommon[1]);
    const rzM = dot(relM, axesCommon[2]);
    const depthM = sight.distanceM - rzM;
    if (!(depthM > nearM)) return null;
    const xPx = cx + (rxM / depthM - cam.lock.panRad[0]) * focal;
    const yPx = cy + (ryM / depthM - cam.lock.panRad[1]) * focal;
    return { xPx, yPx, depthM, radialOffsetM: Math.hypot(rxM, ryM) };
  }
  const eyePlace = cameraPlace(cam, frames);
  const common = commonFrame(eyePlace.frame, point.frame);
  const relM = scale(separationPc(eyePlace, point), parsecM);
  const axesCommon = currentRowsIn(cam, frames, common);
  const rxM = dot(relM, axesCommon[0]);
  const ryM = dot(relM, axesCommon[1]);
  const depthM = -dot(relM, axesCommon[2]);
  if (!(depthM > nearM)) return null;
  return {
    xPx: cx + (rxM / depthM) * focal,
    yPx: cy + (ryM / depthM) * focal,
    depthM,
    radialOffsetM: Math.hypot(rxM, ryM),
  };
}

// source: docs/endless-zoom.md §3.1 and dust-volume-march.wgsl m_aim, target-origin f32 ray construction
export function targetRayOffsetF32(
  axes: readonly [Vec3, Vec3, Vec3],
  shiftInFrame: number,
  focalPx: Pixels,
  pixelOffsetX: Pixels,
  pixelOffsetY: Pixels,
  depthBehindOriginInFrame: number,
): Vec3 {
  const f = Math.fround;
  const x = f(pixelOffsetX / f(focalPx));
  const y = f(pixelOffsetY / f(focalPx));
  const shift = f(shiftInFrame);
  const s = f(depthBehindOriginInFrame);
  const out: Vec3 = [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    const r0 = f(axes[0][i]!);
    const r1 = f(axes[1][i]!);
    const r2 = f(axes[2][i]!);
    const eyeRel = f(f(f(x * shift) * r0) + f(f(y * shift) * r1));
    const dir = f(f(f(x * r0) + f(y * r1)) - r2);
    out[i] = f(eyeRel + f(dir * s));
  }
  return out;
}

export function targetRayErrorPx(
  cam: CameraState,
  frames: FlightFrames,
  point: FramePosition,
  pixelOffsetX: Pixels,
  pixelOffsetY: Pixels,
): Pixels {
  const sight = cameraFrameIn(cam, frames, cam.lock?.target.frame ?? point.frame);
  const focal = cameraFocalPx(cam);
  const common = commonFrame(sight.originPos.frame, point.frame);
  const relInCommonPc = separationPc(sight.originPos, point);
  const relInSight = convertVector(scale(relInCommonPc, 1 / common.unitPc), common, sight.frame);
  const s = -dot(relInSight, sight.axes[2]);
  const depth = sight.shift + s;
  const got = targetRayOffsetF32(sight.axes, sight.shift, focal, pixelOffsetX, pixelOffsetY, s);
  const exact: Vec3 = [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    exact[i] = ((pixelOffsetX * sight.axes[0][i]! + pixelOffsetY * sight.axes[1][i]!) * depth) / focal - s * sight.axes[2][i]!;
  }
  const diff: Vec3 = [got[0] - exact[0], got[1] - exact[1], got[2] - exact[2]];
  const errX = dot(diff, sight.axes[0]);
  const errY = dot(diff, sight.axes[1]);
  return (Math.hypot(errX, errY) * focal) / depth;
}

export function eyeHasNotMoved(before: CameraState, after: CameraState, frames: FlightFrames): boolean {
  const separation = separationPc(cameraPlace(before, frames), cameraPlace(after, frames));
  return Math.hypot(...separation) === 0 && cameraEye(before).every((x, i) => x === cameraEye(after)[i]);
}
