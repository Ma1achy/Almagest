import { cameraRowsFromQuaternion, screenRows } from './orientation';
import { turnWithGround } from './ground-axes';
import type { GlassSetting } from './lens/glass';
import type { LensLock } from './lens/lock';
import type { FlightFrames } from '../../../../core/physics/frames/flight';
import { mat3ToQuat } from '../../../../core/physics/frames/rotation';
import { broken } from '../../../../core/result';
import { CAMERA } from './defaults';
import { above, onGround } from '../../../simulate/solid/ground/contact';
import { positionAt, commonFrame, convert, convertVector, sameFrame, separationPc, settle, type FramePosition } from '../../../../core/physics/frames/coordinates';

export const CAMERA_RESPONSE_SEC = 0.085;
export type CameraControlMode = 'orbit' | 'fly';

export type CameraGeometryPolicy = 'literal' | 'native';

export interface CameraState {
  galacticLatitudeDeg?: number;
  inclDeg: number;
  azDeg: number;
  paDeg: number;
  zoom: number;
  width: number;
  height: number;
  baseScale256: number;
  schema?: 2;
  sensorShortMm?: number;
  orbitDistance?: number;
  aim?: [number, number, number];
  lock?: LensLock;
  glass?: GlassSetting;
  ownFraming?: { was: number; digital: number; set: number };
  digitalZoom?: number;
  filmFocalMm?: number;
  focalLength_mm?: number;
  framingCrop?: number;
  deviceId?: string;
  instrument?: string;
  panGal: [number, number, number];
  mode?: CameraControlMode;
  flyPos?: [number, number, number];
  place?: CameraPlace;
  flyQuat?: [number, number, number, number];
  fovYDeg?: number;
  flySpeed?: number;
  nearClip?: number;
  flyBankRad?: number;
  freeZeroGFly?: boolean;
  flyVel?: [number, number, number];
  autoDistanceSpeed?: boolean;
  goToFlight?: GoToFlightState | null;
}

export interface CameraPlace {
  at: FramePosition;
  flyPos: [number, number, number];
}

export interface StructureAnchor3D {
  x: number;
  y: number;
  z: number;
  radius: number;
}

export interface GoToFlightState {
  startPos: [number, number, number];
  endPos: [number, number, number];
  targetPos: [number, number, number];
  startQuat: [number, number, number, number];
  endQuat: [number, number, number, number];
  startBankRad: number;
  elapsedSec: number;
  durationSec: number;
}

const { persp: _retired, autoPersp: _hybrid, ...navigationDefaults } = CAMERA;
export function defaultCamera(width: number = CAMERA.width, height: number = CAMERA.height): CameraState {
  return {
    ...navigationDefaults, width, height,
    panGal: [...CAMERA.panGal], flyPos: [...CAMERA.flyPos], flyQuat: [...CAMERA.flyQuat],
  };
}

export function estimateNearestStructureDistanceHr(
  pos: readonly [number, number, number],
  anchors?: readonly StructureAnchor3D[],
): number {
  const [x, y, z] = pos;
  const rCyl = Math.hypot(x, y);
  const rCore = Math.max(Math.hypot(rCyl, z) - 0.015, 2.8e-4);
  const dDiscEnv = Math.hypot(Math.max(rCyl - 3.1, 0), Math.max(Math.abs(z) - 0.018, 0));

  let minDist = Math.min(rCore, Math.max(dDiscEnv, 0.045 + 0.025 * rCyl));
  if (anchors && anchors.length > 0) {
    for (let i = 0; i < anchors.length; i++) {
      const a = anchors[i]!;
      const da = Math.max(Math.hypot(x - a.x, y - a.y, z - a.z) - a.radius * 0.25, 2.8e-4);
      if (da < minDist) minDist = da;
    }
  }
  return Math.min(Math.max(minDist, 2.8e-4), 45.0);
}

export function computeDistanceScaledSpeedMult(distHr: number): number {
  const d = Math.min(Math.max(distHr, 2.8e-4), 45.0);
  return Math.min(Math.max(0.64 * Math.pow(d, 0.74), 0.0016), 9.5);
}

export function computeAdaptiveNearClipHr(
  cam: CameraState,
  anchors?: readonly StructureAnchor3D[],
): number {
  const dStruct = estimateNearestStructureDistanceHr(cameraEye(cam), anchors);
  const baseNear = cam.nearClip ?? 0.012;
  return Math.min(baseNear, Math.max(2.0e-4, dStruct * 0.36));
}

export function toUnifiedPinholeCamera(
  cam: CameraState,
  anchors?: readonly StructureAnchor3D[],
): CameraState {
  const eye = cameraEye(cam);
  const flyQuat = cameraQuaternion(cam);
  const unified: CameraState = {
    ...cam,
    mode: 'fly',
    orbitDistance: undefined,
    flyPos: eye,
    flyQuat,
    fovYDeg: cameraFovYDeg(cam),
  };
  unified.nearClip = computeAdaptiveNearClipHr(unified, anchors);
  return unified;
}

export function resolveCameraGeometry(
  cam: CameraState,
  policy: CameraGeometryPolicy,
  anchors?: readonly StructureAnchor3D[],
): CameraState {
  if (policy === 'native') {
    const nearClip = computeAdaptiveNearClipHr(cam,anchors);
    return nearClip === cam.nearClip ? cam : {...cam,nearClip};
  }
  if (policy !== 'literal') {
    broken(`Unknown camera geometry policy: ${policy}`, RangeError);
  }
  return cam;
}

function orbitPoseMatrix(cam: CameraState): Float64Array {
  const inc = (cam.inclDeg * Math.PI) / 180;
  const az = (cam.azDeg * Math.PI) / 180;
  const pa = (cam.paDeg * Math.PI) / 180;
  const ci = Math.cos(inc);
  const si = Math.sin(inc);
  const ca = Math.cos(az);
  const sa = Math.sin(az);
  const cp = Math.cos(pa);
  const sp = Math.sin(pa);

  const f00 = ca;
  const f01 = -sa;
  const f02 = 0;
  const f10 = sa * ci;
  const f11 = ca * ci;
  const f12 = -si;
  const f20 = sa * si;
  const f21 = ca * si;
  const f22 = ci;

  return new Float64Array([
    cp * f00 - sp * f10,
    cp * f01 - sp * f11,
    cp * f02 - sp * f12,
    sp * f00 + cp * f10,
    sp * f01 + cp * f11,
    sp * f02 + cp * f12,
    f20,
    f21,
    f22,
  ]);
}

export function orbitRotationMatrix(cam: CameraState): Float64Array {
  return screenRows(orbitPoseMatrix(cam));
}

export function cameraQuaternion(cam: CameraState): [number, number, number, number] {
  return cam.mode === 'fly' && cam.flyQuat ? cam.flyQuat : mat3ToQuat(orbitPoseMatrix(cam));
}

export function cameraRotationMatrix(cam: CameraState): Float64Array {
  return cameraRowsFromQuaternion(cameraQuaternion(cam));
}

export function cameraAhead(prev: CameraState, cam: CameraState, k: number): CameraState {
  const on = (a: number, b: number) => b + k * (b - a);
  const turn = (a: number, b: number) => b + k * (((b - a) % 360 + 540) % 360 - 180);
  const scale = (a?: number, b?: number) => a && b && a > 0 && b > 0 ? b * (b / a) ** k : b;
  const out: CameraState = { ...cam, flyVel: undefined, goToFlight: null,
    inclDeg: on(prev.inclDeg, cam.inclDeg), azDeg: turn(prev.azDeg, cam.azDeg), paDeg: turn(prev.paDeg, cam.paDeg),
    panGal: cam.panGal.map((x, i) => on(prev.panGal[i]!, x)) as CameraState['panGal'],
    orbitDistance: scale(prev.orbitDistance, cam.orbitDistance),
    focalLength_mm: scale(prev.focalLength_mm, cam.focalLength_mm),
    zoom: scale(prev.zoom, cam.zoom)!, fovYDeg: cam.fovYDeg };
  if (cam.flyPos && prev.flyPos) out.flyPos = cam.flyPos.map((x, i) => on(prev.flyPos![i]!, x)) as CameraState['flyPos'];
  if (cam.flyQuat && prev.flyQuat) {
    const p = prev.flyQuat, s = cam.flyQuat.reduce((a, x, i) => a + x * p[i]!, 0) < 0 ? -1 : 1;
    const q = cam.flyQuat.map((x, i) => on(s * p[i]!, x)), n = Math.hypot(...q);
    if (n > 0) out.flyQuat = q.map(x => x / n) as CameraState['flyQuat'];
  }
  return out;
}

export function cameraViewKey(cam: CameraState) {
  return [cam.width,cam.height,...cameraRotationMatrix(cam),...cameraEye(cam),cameraFocalPx(cam),
    cam.nearClip,cam.baseScale256,
    ...(cam.place ? [cam.place.at.frame.id,...cam.place.at.offset] : []),
    ...(cam.lock ? ['lock',cam.lock.target.frame.id,...cam.lock.target.cell,...cam.lock.target.offset,...cam.lock.panRad] : []),
    ...(cam.glass ? ['glass',cam.glass.preset,cam.glass.apertureM ?? '',cam.glass.seeingArcsec ?? '',cam.glass.wavelengthUm ?? ''] : [])].join('/');
}

export function cameraScalePx(cam: CameraState): number {
  if (cam.orbitDistance && cam.sensorShortMm && cam.focalLength_mm) {
    return cameraFocalPx(cam) / cam.orbitDistance;
  }
  return cam.baseScale256 * (Math.min(cam.width, cam.height) / 256) * cam.zoom;
}

export function cameraFocalPx(cam: CameraState, legacyDistance = LEGACY_DISTANCE): number {
  if (cam.sensorShortMm && cam.focalLength_mm) {
    return cam.focalLength_mm * (cam.framingCrop ?? 1) / cam.sensorShortMm * Math.min(cam.width,cam.height);
  }
  if (cam.mode === 'fly') return flyFocalPx(cam);
  return cameraScalePx(cam)*(cam.orbitDistance ?? legacyDistance);
}

export function cameraFovYDeg(cam: CameraState): number {
  return 360 / Math.PI * Math.atan(cam.height / (2 * cameraFocalPx(cam)));
}

export function widened(cam: CameraState, share: number): CameraState {
  const k = 1 + 2 * share, wide = { ...cam, width: cam.width * k, height: cam.height * k };
  if (cam.sensorShortMm && cam.focalLength_mm) wide.framingCrop = (cam.framingCrop ?? 1) / k;
  else if (cam.mode === 'fly') wide.fovYDeg = 360 / Math.PI * Math.atan(k * Math.tan((cam.fovYDeg ?? 55) * Math.PI / 360));
  else wide.zoom = cam.zoom / k;
  return wide;
}

export function flyFocalPx(cam: CameraState) {
  const fovRad = ((cam.fovYDeg ?? 55) * Math.PI) / 180;
  return (0.5 * cam.height) / Math.tan(0.5 * fovRad);
}

export const TOO_SHORT = 8;
const LEGACY_DISTANCE = 1e5;
export const orbitDistance = (cam: CameraState) => cam.orbitDistance ?? LEGACY_DISTANCE;
export function cameraEye(cam: CameraState): [number,number,number] {
  if (cam.mode === 'fly' && cam.flyPos) return cam.flyPos;
  const r = cameraRotationMatrix(cam);
  const d = orbitDistance(cam);
  return cam.panGal.map((x,i)=>x+d*r[i+6]!) as typeof cam.panGal;
}

export function projectionShift(depth: number) {
  const t = Math.max(0, Math.min(1, (depth - 6) / 6));
  return depth * t * t * (3 - 2 * t);
}

export function cameraFrame(cam: CameraState) {
  const eye = cameraEye(cam), r = cameraRotationMatrix(cam);
  if (cam.aim) {
    const n2 = r[6]!**2+r[7]!**2+r[8]!**2, d = cam.aim.map((x,i)=>eye[i]!-x), shift = d.reduce((a,x,i)=>a+x*r[i+6]!,0)/n2;
    if (shift > 0) {
      const off = Math.hypot(...d.map((x,i)=>x-shift*r[i+6]!)), locked = off < 1e-15*(shift+Math.hypot(...eye));
      const origin = cam.aim.map((x,i)=>locked ? x : x+(d[i]!-shift*r[i+6]!)) as typeof eye;
      return {eye,origin,shift,axial:eye.reduce((a,x,i)=>a+x*r[i+6]!,0)/n2};
    }
  }
  const axial = eye.reduce((a,x,i)=>a+x*r[i+6]!,0) /
    (r[6]!**2+r[7]!**2+r[8]!**2);
  const shift = projectionShift(axial);
  const anchor = cam.mode !== 'fly' && shift === axial ? cam.panGal : eye;
  const projection = anchor === eye ? shift : anchor.reduce((a,x,i)=>a+x*r[i+6]!,0) /
    (r[6]!**2+r[7]!**2+r[8]!**2);
  const origin = anchor.map((x,i)=>x-projection*r[i+6]!) as typeof eye;
  return {eye,origin,shift,axial};
}

export function orientAlongBack(cam: CameraState, backScene: readonly [number, number, number]): void {
  const bNorm = Math.hypot(backScene[0], backScene[1], backScene[2]);
  if (!(bNorm > 0)) return;
  const b = [backScene[0] / bNorm, backScene[1] / bNorm, backScene[2] / bNorm] as const;
  const r = cameraRotationMatrix(cam);
  const dot = r[3]! * b[0] + r[4]! * b[1] + r[5]! * b[2];
  let u = [0, 1, 2].map(i => r[3 + i]! - dot * b[i]!), n = Math.hypot(...u);
  if (n < 1e-6) {
    const q = r[0]! * b[0] + r[1]! * b[1] + r[2]! * b[2];
    u = [0, 1, 2].map(i => r[i]! - q * b[i]!);
    n = Math.hypot(...u);
  }
  if (n < 1e-6) {
    const fallback = Math.abs(b[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    const q = fallback[0]! * b[0] + fallback[1]! * b[1] + fallback[2]! * b[2];
    u = [0, 1, 2].map(i => fallback[i]! - q * b[i]!);
    n = Math.hypot(...u);
  }
  u = u.map(x => x / n);
  const x = [u[1]! * b[2] - u[2]! * b[1], u[2]! * b[0] - u[0]! * b[2], u[0]! * b[1] - u[1]! * b[0]];
  cam.flyQuat = mat3ToQuat([...x, ...u, ...b]);
}

export function aimCamera(cam: CameraState, at: [number, number, number]): void {
  const eye = cameraEye(cam), d = Math.hypot(...at.map((x, i) => x - eye[i]!));
  if (!(d > 0)) return;
  orientAlongBack(cam, [(eye[0] - at[0]) / d, (eye[1] - at[1]) / d, (eye[2] - at[2]) / d]);
  cam.aim = [...at];
}

export function cameraPlace(cam: CameraState, frames: FlightFrames): FramePosition {
  const eye = cameraEye(cam), p = cam.place;
  return p && p.flyPos.every((x, i) => x === eye[i]) ? p.at : settle(positionAt(frames.scene, eye), frames.known);
}

export function flyBy(cam: CameraState, step: [number, number, number], frames?: FlightFrames): void {
  if (!frames) {
    const p = cameraEye(cam);
    cam.flyPos = [p[0] + step[0], p[1] + step[1], p[2] + step[2]];
    return;
  }
  const from = cameraPlace(cam, frames);
  const to = before(from, onGround(from, step, frames), frames);
  const flyPos: [number, number, number] = [...convert(to, frames.scene).offset];
  cam.flyPos = flyPos;
  cam.place = { at: to, flyPos: [...flyPos] };
}

export function ride(cam: CameraState, frames: FlightFrames): void {
  if (cam.mode !== 'fly' || !cam.place) return;
  const p = cameraPlace(cam, frames), now = frames.known.find(f => sameFrame(f, p.frame));
  if (!now || now === p.frame) {
    if (cam.lock) retargetLock(cam, p, frames);
    return;
  }
  const to = { ...p, frame: now }, flyPos: [number, number, number] = [...convert(to, frames.scene).offset];
  cam.flyPos = flyPos;
  cam.place = { at: to, flyPos: [...flyPos] };
  if (cam.lock) {
    retargetLock(cam, to, frames);
    return;
  }
  turnWithGround(cam, () => cameraRotationMatrix(cam), p.frame, now, frames.scene);
}

function retargetLock(cam: CameraState, eyePlace: FramePosition, frames: FlightFrames): void {
  const lock = cam.lock;
  if (!lock) return;
  const fresh = frames.known.find(f => sameFrame(f, lock.target.frame));
  const target: FramePosition = fresh && fresh !== lock.target.frame ? { ...lock.target, frame: fresh } : lock.target;
  const deltaPc = separationPc(eyePlace, target);
  const distancePc = Math.hypot(...deltaPc);
  if (!(distancePc > 0 && Number.isFinite(distancePc))) return;
  const common = commonFrame(eyePlace.frame, target.frame);
  const backCommon: [number, number, number] = [-deltaPc[0] / distancePc, -deltaPc[1] / distancePc, -deltaPc[2] / distancePc];
  orientAlongBack(cam, convertVector(backCommon, common, frames.scene));
  cam.aim = [...convert(target, frames.scene).offset];
  cam.lock = { ...lock, target };
}

export const onTurningGround = (cam: CameraState) => cam.mode === 'fly' && /\/ground(\/|$)/.test(cam.place?.at.frame.id ?? '');

function before(from: FramePosition, to: FramePosition, frames: FlightFrames): FramePosition {
  const n = frames.near?.find(n => sameFrame(n.frame, from.frame) && sameFrame(n.frame, to.frame));
  return n && from.offset[2] < 0 && to.offset[2] > -n.least && n.way([to.offset[0], to.offset[1], 0]) <= n.least ? { ...to, offset: [to.offset[0], to.offset[1], -n.least] } : to;
}
export function clearance(cam: CameraState, frames?: FlightFrames): number {
  if (!frames?.solid?.length) return Infinity;
  const at = cameraPlace(cam, frames);
  return Math.min(
    ...frames.solid.map(s => Math.abs(above(s, at)) * s.frame.unitPc / frames.scene.unitPc),
    ...(frames.near ?? []).map(n => n.way(convert(at, n.frame).offset) * n.frame.unitPc / frames.scene.unitPc)
  );
}
export function jumped(a: CameraState, b: CameraState, frames?: FlightFrames): boolean {
  if (a.mode !== b.mode) return true;
  const p = cameraRotationMatrix(a), q = cameraRotationMatrix(b), turn = p[6]! * q[6]! + p[7]! * q[7]! + p[8]! * q[8]!;
  if (turn < Math.cos(Math.PI / 6) || Math.abs(Math.log2(cameraFocalPx(a) / cameraFocalPx(b))) > 1) return true;
  const x = cameraEye(a), y = cameraEye(b), far = Math.hypot(...x) || Infinity;
  if (!frames?.solid?.length) return Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) > 0.5 * far;
  const old = cameraPlace(a, frames), from = { ...old, frame: frames.known.find(f => sameFrame(f, old.frame)) ?? old.frame };
  return Math.hypot(...separationPc(from, cameraPlace(b, frames))) / frames.scene.unitPc > 0.5 * Math.min(clearance(a, frames), far);
}
export const HEIGHTS_PER_SEC = 1.5;

export function cameraRefOrigin(cam: CameraState) { return cameraFrame(cam).origin; }

export function enterFlyFromOrbit(cam: CameraState): void {
  const rOrbit = orbitPoseMatrix(cam);
  cam.fovYDeg = cameraFovYDeg(cam);
  const eye = cameraEye(cam);
  const backX = rOrbit[6] ?? 0;
  const backY = rOrbit[7] ?? 0;
  const backZ = rOrbit[8] ?? 1;
  cam.flyPos = eye;
  cam.flyQuat = mat3ToQuat(rOrbit);
  const fx = -backX;
  const fy = -backY;
  const fz = -backZ;
  const horizLen = Math.hypot(fx, fy);
  if (horizLen > 1e-4) {
    const r0x = -fy / horizLen;
    const r0y = fx / horizLen;
    const d0x = r0y * fz;
    const d0y = -r0x * fz;
    const d0z = r0x * fy - r0y * fx;
    const rx = rOrbit[0] ?? 1;
    const ry = rOrbit[1] ?? 0;
    const rz = rOrbit[2] ?? 0;
    const cosB = rx * r0x + ry * r0y;
    const sinB = rx * d0x + ry * d0y + rz * d0z;
    cam.flyBankRad = Math.atan2(sinB, cosB);
  } else {
    cam.flyBankRad = (-cam.paDeg * Math.PI) / 180;
  }
  cam.nearClip ??= .012;
  cam.flySpeed = cam.flySpeed ?? 1.8;
  cam.orbitDistance = undefined;
  cam.mode = 'fly';
}

export function enterOrbitFromFly(cam: CameraState): void {
  const r = cameraRotationMatrix(cam);
  const eye = cam.flyPos ?? [0, -5, 4];
  const fwdX = -(r[6] ?? 0);
  const fwdY = -(r[7] ?? 0);
  const fwdZ = -(r[8] ?? -1);
  const tClosest = -(eye[0] * fwdX + eye[1] * fwdY + eye[2] * fwdZ);
  const rEye = Math.hypot(eye[0], eye[1], eye[2]);
  const fallbackD = Math.min(Math.max(rEye * 0.45, 0.08), 6.0);
  const dEye = tClosest > 0.04 ? cameraFrame(cam).axial : fallbackD;
  const original = cameraRotationMatrix({...cam,mode:'orbit'});
  if (!original.every((x,i)=>x===r[i])) {

    const backX = r[6] ?? 0;
    const backY = r[7] ?? 0;
    const backZ = Math.min(Math.max(r[8] ?? 1, -1), 1);
    const inclRad = Math.atan2(Math.hypot(backX,backY),backZ);
    cam.inclDeg = Number(Math.min(Math.max((inclRad * 180) / Math.PI, 0), 180).toFixed(6));
    if (Math.hypot(backX, backY) > 1e-5) {
      cam.azDeg = Number(((Math.atan2(backX, backY) * 180) / Math.PI).toFixed(6));
    }
    const azRad = (cam.azDeg * Math.PI) / 180;
    const ci = Math.cos((cam.inclDeg * Math.PI) / 180);
    const si = Math.sin((cam.inclDeg * Math.PI) / 180);
    const ca = Math.cos(azRad);
    const sa = Math.sin(azRad);
    const f00 = ca;
    const f01 = -sa;
    const f10 = sa * ci;
    const f11 = ca * ci;
    const f12 = -si;
    const r00 = -r[0]!;
    const r01 = -r[1]!;
    const r02 = -r[2]!;
    const cosPa = r00 * f00 + r01 * f01;
    const sinPa = -(r00 * f10 + r01 * f11 + r02 * f12);
    cam.paDeg = Number((((Math.atan2(sinPa, cosPa) * 180) / Math.PI) % 360).toFixed(6));
  }
  const focalPx = cameraFocalPx(cam);
  const basePx = cam.baseScale256 * (Math.min(cam.width, cam.height) / 256);
  cam.zoom = focalPx / (dEye * basePx);
  cam.flyVel = [0,0,0];
  cam.orbitDistance = dEye;
  cam.mode = 'orbit';
  const axis = cameraRotationMatrix(cam);
  cam.panGal = eye.map((x,i)=>x-dEye*axis[6+i]!) as typeof eye;
}

export function projectPoint3DToScreen(
  cam: CameraState,
  x: number,
  y: number,
  z: number,
): [number, number, number, number] | null {
  const r = cameraRotationMatrix(cam);
  const orig = cameraRefOrigin(cam);
  const dx = x - orig[0];
  const dy = y - orig[1];
  const dz = z - orig[2];
  const xv = (r[0] ?? 1) * dx + (r[1] ?? 0) * dy + (r[2] ?? 0) * dz;
  const yv = (r[3] ?? 0) * dx + (r[4] ?? 1) * dy + (r[5] ?? 0) * dz;
  const zv = (r[6] ?? 0) * dx + (r[7] ?? 0) * dy + (r[8] ?? 1) * dz;

  const cx = 0.5 * cam.width;
  const cy = 0.5 * cam.height;
  const depth = cameraFrame(cam).shift - zv;
  if (depth <= (cam.nearClip ?? .012)) return null;
  const sEff = cameraFocalPx(cam) / depth;
  return [cx + xv * sEff, cy + yv * sEff, depth, zv];
}
