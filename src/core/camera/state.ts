import { CAMERA } from './defaults';
import { above, onGround } from './ground-contact';
import { positionAt, convert, convertVector, sameFrame, separationPc, settle, type Frame, type FramePosition } from './frames';

export type { CameraStateV2 } from '../../engine/camera/state';
export const CAMERA_RESPONSE_SEC = 0.085;
export type CameraControlMode = 'orbit' | 'fly';

export type CameraGeometryPolicy = 'literal' | 'native';

export interface CameraState {
  galacticLatitudeDeg?: number;
  inclDeg: number;
  azDeg: number;
  paDeg: number;
  winding: number;
  zoom: number;
  width: number;
  height: number;
  baseScale256: number;
  schema?: 2;
  sensorShortMm?: number;
  orbitDistance?: number;
  aim?: [number, number, number];
  ownFraming?: { was: number; digital: number; set: number };
  digitalZoom?: number;
  filmFocalMm?: number;
  focalLength_mm?: number;
  framingCrop?: number;
  deviceId?: string;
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
export interface FlightFrames {
  scene: Frame;
  known: readonly Frame[];
  solid?: readonly { frame: Frame; ground: Frame; radius: number;   height?: (d: [number, number, number]) => number; top?: number;   waits?: boolean }[];
  near?: readonly { frame: Frame; way: (p: [number, number, number]) => number; least: number }[];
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

export interface FlyInputState {
  forward: number;
  right: number;
  up: number;
  roll: number;
  yawDeltaRad: number;
  pitchDeltaRad: number;
}

const { persp: _retired, autoPersp: _hybrid, ...navigationDefaults } = CAMERA;
export function defaultCamera(width: number = CAMERA.width, height: number = CAMERA.height): CameraState {
  return {
    ...navigationDefaults, width, height,
    panGal: [...CAMERA.panGal], flyPos: [...CAMERA.flyPos], flyQuat: [...CAMERA.flyQuat],
  };
}

function quatNormalize(q: [number, number, number, number]): [number, number, number, number] {
  const n = Math.max(Math.hypot(q[0], q[1], q[2], q[3]), 1e-12);
  return [q[0] / n, q[1] / n, q[2] / n, q[3] / n];
}

function quatSlerp(
  aIn: [number, number, number, number],
  bIn: [number, number, number, number],
  tIn: number,
): [number, number, number, number] {
  const t = Math.min(Math.max(tIn, 0), 1);
  const a = quatNormalize(aIn);
  let b = quatNormalize(bIn);
  let dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  if (dot < 0) {
    dot = -dot;
    b = [-b[0], -b[1], -b[2], -b[3]];
  }
  if (dot > 0.9995) {
    return quatNormalize([
      a[0] + t * (b[0] - a[0]),
      a[1] + t * (b[1] - a[1]),
      a[2] + t * (b[2] - a[2]),
      a[3] + t * (b[3] - a[3]),
    ]);
  }
  const theta = Math.acos(Math.min(dot, 1));
  const sinT = Math.sin(theta);
  const wa = Math.sin((1 - t) * theta) / sinT;
  const wb = Math.sin(t * theta) / sinT;
  return quatNormalize([
    wa * a[0] + wb * b[0],
    wa * a[1] + wb * b[1],
    wa * a[2] + wb * b[2],
    wa * a[3] + wb * b[3],
  ]);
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
  const flyQuat = cam.mode === 'fly' ? cam.flyQuat : mat3ToQuat(orbitRotationMatrix({...cam,winding:1}));
  const unified: CameraState = {
    ...cam,
    mode: 'fly',
    orbitDistance: undefined,
    flyPos: eye,
    flyQuat,
    fovYDeg: 360/Math.PI*Math.atan(cam.height/(2*cameraFocalPx(cam))),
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
    throw new RangeError(`Unknown camera geometry policy: ${policy}`);
  }
  return cam;
}

function quatToRowMajorCam(qIn: [number, number, number, number]): Float64Array {
  const [x, y, z, w] = quatNormalize(qIn);
  const xx = x * x;
  const yy = y * y;
  const zz = z * z;
  const xy = x * y;
  const xz = x * z;
  const yz = y * z;
  const wx = w * x;
  const wy = w * y;
  const wz = w * z;
  return new Float64Array([
    1 - 2 * (yy + zz),
    2 * (xy - wz),
    2 * (xz + wy),
    2 * (xy + wz),
    1 - 2 * (xx + zz),
    2 * (yz - wx),
    2 * (xz - wy),
    2 * (yz + wx),
    1 - 2 * (xx + yy),
  ]);
}

export function mat3ToQuat(m: ArrayLike<number>): [number, number, number, number] {
  const m00 = m[0] ?? 1;
  const m01 = m[1] ?? 0;
  const m02 = m[2] ?? 0;
  const m10 = m[3] ?? 0;
  const m11 = m[4] ?? 1;
  const m12 = m[5] ?? 0;
  const m20 = m[6] ?? 0;
  const m21 = m[7] ?? 0;
  const m22 = m[8] ?? 1;
  const tr = m00 + m11 + m22;

  let qx = 0;
  let qy = 0;
  let qz = 0;
  let qw = 1;
  if (tr > 0) {
    const s = Math.sqrt(tr + 1.0) * 2;
    qw = 0.25 * s;
    qx = (m21 - m12) / s;
    qy = (m02 - m20) / s;
    qz = (m10 - m01) / s;
  } else if (m00 > m11 && m00 > m22) {
    const s = Math.sqrt(1.0 + m00 - m11 - m22) * 2;
    qw = (m21 - m12) / s;
    qx = 0.25 * s;
    qy = (m01 + m10) / s;
    qz = (m02 + m20) / s;
  } else if (m11 > m22) {
    const s = Math.sqrt(1.0 + m11 - m00 - m22) * 2;
    qw = (m02 - m20) / s;
    qx = (m01 + m10) / s;
    qy = 0.25 * s;
    qz = (m12 + m21) / s;
  } else {
    const s = Math.sqrt(1.0 + m22 - m00 - m11) * 2;
    qw = (m10 - m01) / s;
    qx = (m02 + m20) / s;
    qy = (m12 + m21) / s;
    qz = 0.25 * s;
  }
  return quatNormalize([qx, qy, qz, qw]);
}

export function orbitRotationMatrix(cam: CameraState): Float64Array {
  const inc = (cam.inclDeg * Math.PI) / 180;
  const az = (cam.azDeg * Math.PI) / 180;
  const pa = (cam.paDeg * Math.PI) / 180;
  const ci = Math.cos(inc);
  const si = Math.sin(inc);
  const ca = Math.cos(az);
  const sa = Math.sin(az);
  const cp = Math.cos(pa);
  const sp = Math.sin(pa);
  const w = cam.winding >= 0 ? 1 : -1;

  const f00 = w * ca;
  const f01 = -sa;
  const f02 = 0;
  const f10 = w * sa * ci;
  const f11 = ca * ci;
  const f12 = -si;
  const f20 = w * sa * si;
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

export function cameraRotationMatrix(cam: CameraState): Float64Array {
  const q = cam.mode === 'fly' && cam.flyQuat ? cam.flyQuat :
    mat3ToQuat(orbitRotationMatrix({...cam,winding:1}));
  const r = quatToRowMajorCam(q);
  if (cam.winding < 0) for (const i of [0,3,6]) r[i] = -r[i]!;
  return r;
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
    cam.nearClip,cam.baseScale256,...(cam.place ? [cam.place.at.frame.id,...cam.place.at.offset] : [])].join('/');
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

export function widened(cam: CameraState, share: number): CameraState {
  const k = 1 + 2 * share, wide = { ...cam, width: cam.width * k, height: cam.height * k };
  if (cam.sensorShortMm && cam.focalLength_mm) wide.framingCrop = (cam.framingCrop ?? 1) / k;
  else if (cam.mode === 'fly') wide.fovYDeg = 360 / Math.PI * Math.atan(k * Math.tan((cam.fovYDeg ?? 55) * Math.PI / 360));
  else wide.zoom = cam.zoom / k;
  return wide;
}

function flyFocalPx(cam: CameraState) {
  const fovRad = ((cam.fovYDeg ?? 55) * Math.PI) / 180;
  return (0.5 * cam.height) / Math.tan(0.5 * fovRad);
}

export const TOO_SHORT = 8;
const LEGACY_DISTANCE = 1e5;
export function cameraEye(cam: CameraState): [number,number,number] {
  if (cam.mode === 'fly' && cam.flyPos) return cam.flyPos;
  const r = cameraRotationMatrix(cam);
  const d = cam.orbitDistance ?? LEGACY_DISTANCE;
  return cam.panGal.map((x,i)=>x+d*r[i+6]!) as typeof cam.panGal;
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
  const t = Math.max(0,Math.min(1,(axial-6)/6));
  const shift = axial*t*t*(3-2*t);
  const anchor = cam.mode !== 'fly' && shift === axial ? cam.panGal : eye;
  const projection = anchor === eye ? shift : anchor.reduce((a,x,i)=>a+x*r[i+6]!,0) /
    (r[6]!**2+r[7]!**2+r[8]!**2);
  const origin = anchor.map((x,i)=>x-projection*r[i+6]!) as typeof eye;
  return {eye,origin,shift,axial};
}

export function aimCamera(cam: CameraState, at: [number, number, number]): void {
  const eye = cameraEye(cam), r = cameraRotationMatrix(cam), d = Math.hypot(...at.map((x,i)=>x-eye[i]!));
  if (!(d > 0)) return;
  const b = at.map((x,i)=>(eye[i]!-x)/d), dot = r[3]!*b[0]!+r[4]!*b[1]!+r[5]!*b[2]!;
  let u = [0,1,2].map(i=>r[3+i]!-dot*b[i]!), n = Math.hypot(...u);
  if (n < 1e-6) { const q = r[0]!*b[0]!+r[1]!*b[1]!+r[2]!*b[2]!; u = [0,1,2].map(i=>r[i]!-q*b[i]!); n = Math.hypot(...u); }
  u = u.map(x=>x/n);
  const x = [u[1]!*b[2]!-u[2]!*b[1]!, u[2]!*b[0]!-u[0]!*b[2]!, u[0]!*b[1]!-u[1]!*b[0]!];
  cam.flyQuat = mat3ToQuat([...x, ...u, ...b]);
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

function sameAxes(a: Frame | null, b: Frame | null): boolean {
  return a === b || !!a && !!b && a.rotation.every((x, i) => x === b.rotation[i]) && sameAxes(a.parent, b.parent);
}

export function ride(cam: CameraState, frames: FlightFrames): void {
  if (cam.mode !== 'fly' || !cam.place) return;
  const p = cameraPlace(cam, frames), now = frames.known.find(f => sameFrame(f, p.frame));
  if (!now || now === p.frame) return;
  if (!sameAxes(p.frame, now)) {
    const r = cameraRotationMatrix(cam), turned = [0, 3, 6].flatMap(k =>
      convertVector(convertVector([r[k]!, r[k + 1]!, r[k + 2]!], frames.scene, p.frame), now, frames.scene));
    cam.flyQuat = mat3ToQuat(turned.map(x => x / Math.hypot(turned[0]!, turned[1]!, turned[2]!)));
  }
  const to = { ...p, frame: now }, flyPos: [number, number, number] = [...convert(to, frames.scene).offset];
  cam.flyPos = flyPos;
  cam.place = { at: to, flyPos: [...flyPos] };
}

export const onTurningGround = (cam: CameraState) => cam.mode === 'fly' && /\/ground(\/|$)/.test(cam.place?.at.frame.id ?? '');

function before(from: FramePosition, to: FramePosition, frames: FlightFrames): FramePosition {
  const n = frames.near?.find(n => sameFrame(n.frame, from.frame) && sameFrame(n.frame, to.frame));
  return n && from.offset[2] < 0 && to.offset[2] > -n.least && n.way([to.offset[0], to.offset[1], 0]) <= n.least ? { ...to, offset: [to.offset[0], to.offset[1], -n.least] } : to;
}
export function clearance(cam: CameraState, frames?: FlightFrames): number {
  if (!frames?.solid?.length) return Infinity;
  const at = cameraPlace(cam, frames);
  return Math.min(...frames.solid.map(s => Math.abs(above(s, at)) * s.frame.unitPc / frames.scene.unitPc), ...(frames.near ?? []).map(n => n.way(convert(at, n.frame).offset) * n.frame.unitPc / frames.scene.unitPc));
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
  const rOrbit = orbitRotationMatrix({ ...cam, winding: 1 });
  const focalPx = cameraFocalPx(cam);
  cam.fovYDeg = 360/Math.PI*Math.atan(cam.height/(2*focalPx));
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
    const w = cam.winding >= 0 ? 1 : -1;
    if (Math.hypot(backX, backY) > 1e-5) {
      cam.azDeg = Number(((Math.atan2(w * backX, backY) * 180) / Math.PI).toFixed(6));
    }
    const azRad = (cam.azDeg * Math.PI) / 180;
    const ci = Math.cos((cam.inclDeg * Math.PI) / 180);
    const si = Math.sin((cam.inclDeg * Math.PI) / 180);
    const ca = Math.cos(azRad);
    const sa = Math.sin(azRad);
    const f00 = w * ca;
    const f01 = -sa;
    const f10 = w * sa * ci;
    const f11 = ca * ci;
    const f12 = -si;
    const r00 = r[0] ?? 1;
    const r01 = r[1] ?? 0;
    const r02 = r[2] ?? 0;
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

export function orbitDragScreenDelta(cam: CameraState, dxPx: number, dyPx: number): void {
  const paRad = (cam.paDeg * Math.PI) / 180;
  const cp = Math.cos(paRad);
  const sp = Math.sin(paRad);
  const u = cp * dxPx + sp * dyPx;
  const v = -sp * dxPx + cp * dyPx;
  const w = cam.winding >= 0 ? 1 : -1;

  const nextAz = (((cam.azDeg - u * 0.36 * w) % 360) + 540) % 360 - 180;
  const nextIncl = Math.min(Math.max(cam.inclDeg - v * 0.32, 0.0), 180.0);
  cam.azDeg = Number(nextAz.toFixed(4));
  cam.inclDeg = Number(nextIncl.toFixed(4));
}

export function panOrbitScreenDelta(cam: CameraState, dxPx: number, dyPx: number): void {
  const r = cameraRotationMatrix(cam);
  const invScale = 1.0 / (cameraScalePx(cam) * (cam.digitalZoom ?? 1));
  const ux = dxPx * invScale;
  const uy = dyPx * invScale;
  cam.panGal = [
    (cam.panGal[0] ?? 0) - ux * (r[0] ?? 1) - uy * (r[3] ?? 0),
    (cam.panGal[1] ?? 0) - ux * (r[1] ?? 0) - uy * (r[4] ?? 1),
    (cam.panGal[2] ?? 0) - ux * (r[2] ?? 0) - uy * (r[5] ?? 0),
  ];
}

export function screenPointToGalaxyTarget3D(
  cam: CameraState,
  px: number,
  py: number,
  anchors?: readonly StructureAnchor3D[],
): [number, number, number] {
  px = cam.width/2 + (px-cam.width/2)/(cam.digitalZoom ?? 1);
  py = cam.height/2 + (py-cam.height/2)/(cam.digitalZoom ?? 1);
  const r = cameraRotationMatrix(cam);
  const [ox,oy,oz] = cameraEye(cam);
  const f = cameraFocalPx(cam);
  const vx = (px - cam.width/2)/f, vy = (py - cam.height/2)/f;
  const ray = [0,1,2].map(i=>vx*r[i]!+vy*r[i+3]!-r[i+6]!);
  const norm = Math.hypot(...ray);
  const dirX=ray[0]!/norm, dirY=ray[1]!/norm, dirZ=ray[2]!/norm;
  if (anchors && anchors.length > 0) {
    let bestAnchorT = Infinity;
    let bestAnchorPos: [number, number, number] | null = null;
    const minT = cam.nearClip ?? .012;
    for (let i = 0; i < anchors.length; i++) {
      const a = anchors[i]!;
      const ax = a.x - ox;
      const ay = a.y - oy;
      const az = a.z - oz;
      const tProj = ax * dirX + ay * dirY + az * dirZ;
      if (tProj <= minT) continue;
      const pxMiss = ax - tProj * dirX;
      const pyMiss = ay - tProj * dirY;
      const pzMiss = az - tProj * dirZ;
      const hitRad = Math.max(a.radius * 1.65, 0.035);
      if (pxMiss * pxMiss + pyMiss * pyMiss + pzMiss * pzMiss <= hitRad * hitRad && tProj < bestAnchorT) {
        bestAnchorT = tProj;
        bestAnchorPos = [a.x, a.y, a.z];
      }
    }
    if (bestAnchorPos) {
      return bestAnchorPos;
    }
  }

  const t0 = -(ox * dirX + oy * dirY + oz * dirZ);
  const tCenter = Math.max(t0, 0.25);
  let bestT = tCenter;
  let bestScore = -1;
  for (let k = -16; k <= 16; k++) {
    const t = tCenter + k * 0.18;
    if (t <= (cam.nearClip ?? .012)) continue;
    const gx = ox + t * dirX;
    const gy = oy + t * dirY;
    const gz = oz + t * dirZ;
    const rCyl = Math.hypot(gx, gy);
    const r3 = Math.hypot(rCyl, gz);
    const discW = Math.exp(-rCyl * 0.85) * Math.exp(-Math.abs(gz) / 0.085);
    const bulgeW = 0.65 * Math.exp(-2.2 * Math.pow(Math.max(r3, 0.02), 0.5));
    const score = discW + bulgeW;
    if (score > bestScore) {
      bestScore = score;
      bestT = t;
    }
  }
  const tClamped = Math.max(bestT,cam.nearClip ?? .012);
  return [ox + tClamped * dirX, oy + tClamped * dirY, oz + tClamped * dirZ];
}

function buildLookAtHorizonQuat(
  fromPos: readonly [number, number, number],
  toPos: readonly [number, number, number],
  bankRad = 0,
): [number, number, number, number] {
  let fx = toPos[0] - fromPos[0];
  let fy = toPos[1] - fromPos[1];
  let fz = toPos[2] - fromPos[2];
  const fn = Math.max(Math.hypot(fx, fy, fz), 1e-8);
  fx /= fn;
  fy /= fn;
  fz /= fn;
  let r0x = -fy;
  let r0y = fx;
  let r0n = Math.hypot(r0x, r0y);
  if (r0n < 1e-5) {
    r0x = 1;
    r0y = 0;
    r0n = 1;
  }
  r0x /= r0n;
  r0y /= r0n;
  const d0x = r0y * fz;
  const d0y = -r0x * fz;
  const d0z = r0x * fy - r0y * fx;
  const cb = Math.cos(bankRad);
  const sb = Math.sin(bankRad);
  const rx = cb * r0x + sb * d0x;
  const ry = cb * r0y + sb * d0y;
  const rz = sb * d0z;
  const dx = -sb * r0x + cb * d0x;
  const dy = -sb * r0y + cb * d0y;
  const dz = cb * d0z;
  return mat3ToQuat(new Float64Array([rx, ry, rz, dx, dy, dz, -fx, -fy, -fz]));
}

export function startGoToPoint3D(
  cam: CameraState,
  targetPos: [number, number, number],
  opts?: { standoffHr?: number; durationSec?: number },
): void {
  if (cam.mode !== 'fly' || !cam.flyPos || !cam.flyQuat) {
    enterFlyFromOrbit(cam);
  }
  const startPos: [number, number, number] = [...(cam.flyPos ?? [0, -5, 4])];
  const startQuat: [number, number, number, number] = [...(cam.flyQuat ?? [0, 0, 0, 1])];
  const dx = targetPos[0] - startPos[0];
  const dy = targetPos[1] - startPos[1];
  const dz = targetPos[2] - startPos[2];
  const dist = Math.max(Math.hypot(dx, dy, dz), 1e-4);
  const standoff = opts?.standoffHr ?? Math.min(Math.max(dist * 0.16, 0.018), 0.55);
  const travel = Math.max(dist - standoff, 0.0);
  const endPos: [number, number, number] = [
    startPos[0] + (dx / dist) * travel,
    startPos[1] + (dy / dist) * travel,
    startPos[2] + (dz / dist) * travel,
  ];
  const bank = cam.flyBankRad ?? 0;
  const endQuat = buildLookAtHorizonQuat(startPos, targetPos, 0);
  const durationSec = opts?.durationSec ?? Math.min(Math.max(0.85 + 0.32 * Math.log1p(dist), 0.75), 2.2);
  cam.flyVel = [0, 0, 0];
  if (durationSec === 0) {
    cam.flyPos = endPos;
    cam.flyQuat = endQuat;
    cam.flyBankRad = 0;
    cam.goToFlight = null;
    return;
  }
  cam.goToFlight = {
    startPos,
    endPos,
    targetPos: [...targetPos],
    startQuat,
    endQuat,
    startBankRad: bank,
    elapsedSec: 0,
    durationSec,
  };
}

export function zoomOrbitAtScreenPoint(
  cam: CameraState,
  factor: number,
  px: number,
  py: number,
  anchors?: readonly StructureAnchor3D[],
): void {
  if (!(factor > 0 && Number.isFinite(factor))) return;
  cam.orbitDistance ??= flyFocalPx(cam)/cameraScalePx(cam);
  const distance = cam.orbitDistance;
  const focal = cameraFocalPx(cam);
  const r = cameraRotationMatrix(cam);
  const target = screenPointToGalaxyTarget3D(cam, px, py, anchors);
  const back = [r[6]!, r[7]!, r[8]!];
  const depth = distance - back.reduce((sum, b, i) => sum + b * (target[i]! - cam.panGal[i]!), 0);
  const near = cam.nearClip ?? 0.012;
  if (depth <= near) return;
  const next = Math.max(near, depth / factor);
  const displayedFocal = focal * (cam.digitalZoom ?? 1);
  const dx = (px - cam.width / 2) * next / displayedFocal;
  const dy = (py - cam.height / 2) * next / displayedFocal;
  cam.panGal = target.map((x,i) => x - dx*r[i]! - dy*r[i+3]!) as typeof cam.panGal;
  cam.orbitDistance = next;
  cam.zoom = focal / (next * cam.baseScale256 * (Math.min(cam.width,cam.height) / 256));
}

export function stepFlyCamera(
  cam: CameraState,
  input: FlyInputState,
  dtSec: number,
  anchors?: readonly StructureAnchor3D[],
  frames?: FlightFrames,
  boost = 1,
): boolean {
  if (cam.mode !== 'fly') return false;
  const dt = Math.min(Math.max(dtSec, 0), 0.1);
  const hasManualInput =
    Math.abs(input.forward) > 1e-5 ||
    Math.abs(input.right) > 1e-5 ||
    Math.abs(input.up) > 1e-5 ||
    Math.abs(input.roll) > 1e-7 ||
    Math.abs(input.yawDeltaRad) > 1e-7 ||
    Math.abs(input.pitchDeltaRad) > 1e-7;

  if (hasManualInput && cam.goToFlight) {
    cam.goToFlight = null;
  }

  if (cam.goToFlight) {
    const g = cam.goToFlight;
    g.elapsedSec = Math.min(g.elapsedSec + dt, g.durationSec);
    const u = Math.min(Math.max(g.elapsedSec / Math.max(g.durationSec, 1e-3), 0), 1);
    const sQuintic = u * u * u * (10 - 15 * u + 6 * u * u);
    const dsDu = 30 * u * u * (1 - 2 * u + u * u);
    const invDur = 1.0 / Math.max(g.durationSec, 1e-3);
    const dx = g.endPos[0] - g.startPos[0];
    const dy = g.endPos[1] - g.startPos[1];
    const dz = g.endPos[2] - g.startPos[2];
    cam.flyPos = [
      g.startPos[0] + dx * sQuintic,
      g.startPos[1] + dy * sQuintic,
      g.startPos[2] + dz * sQuintic,
    ];
    cam.flyVel = [dx * dsDu * invDur, dy * dsDu * invDur, dz * dsDu * invDur];
    const uRot = Math.min(1, u * 1.25);
    const sRot = uRot * uRot * (3 - 2 * uRot);
    cam.flyQuat = quatSlerp(g.startQuat, g.endQuat, sRot);
    cam.flyBankRad = g.startBankRad * (1 - sRot);
    if (u >= 1.0 - 1e-5) {
      cam.goToFlight = null;
      cam.flyVel = [0, 0, 0];
    }
    return true;
  }

  const r = cameraRotationMatrix(cam);

  let rx = r[0] ?? 1;
  let ry = r[1] ?? 0;
  let rz = r[2] ?? 0;
  let dx = r[3] ?? 0;
  let dy = r[4] ?? 1;
  let dz = r[5] ?? 0;
  let bx = r[6] ?? 0;
  let by = r[7] ?? 0;
  let bz = r[8] ?? 1;

  let moved = false;
  const rollAngle = input.roll * 1.85 * dt;
  const yaw = input.yawDeltaRad;
  const pitch = input.pitchDeltaRad;

  if (Math.abs(yaw) > 1e-7 || Math.abs(pitch) > 1e-7 || Math.abs(rollAngle) > 1e-7) {
    moved = true;

    if (!cam.freeZeroGFly) {
      let fx = -bx;
      let fy = -by;
      let fz = -bz;
      let bank = (cam.flyBankRad ?? 0) + rollAngle;
      if (bank > Math.PI) bank -= 2 * Math.PI;
      if (bank < -Math.PI) bank += 2 * Math.PI;
      cam.flyBankRad = bank;

      if (Math.abs(yaw) > 1e-7) {
        const cy = Math.cos(yaw);
        const sy = Math.sin(yaw);
        const nfx = cy * fx + sy * rx;
        const nfy = cy * fy + sy * ry;
        const nfz = cy * fz + sy * rz;
        const fn = Math.max(Math.hypot(nfx, nfy, nfz), 1e-9);
        fx = nfx / fn;
        fy = nfy / fn;
        fz = nfz / fn;
      }
      if (Math.abs(pitch) > 1e-7) {
        let r0x = -fy;
        let r0y = fx;
        const r0z = 0;
        let r0n = Math.hypot(r0x, r0y);
        if (r0n < 1e-5) {
          r0x = 1;
          r0y = 0;
          r0n = 1;
        }
        r0x /= r0n;
        r0y /= r0n;
        const d0x = r0y * fz;
        const d0y = -r0x * fz;
        const d0z = r0x * fy - r0y * fx;
        const cb = Math.cos(bank);
        const sb = Math.sin(bank);
        const curDx = -sb * r0x + cb * d0x;
        const curDy = -sb * r0y + cb * d0y;
        const curDz = -sb * r0z + cb * d0z;

        const cp = Math.cos(pitch);
        const sp = Math.sin(pitch);
        let nfx = cp * fx + sp * curDx;
        let nfy = cp * fy + sp * curDy;
        let nfz = cp * fz + sp * curDz;
        const fn = Math.max(Math.hypot(nfx, nfy, nfz), 1e-9);
        nfx /= fn;
        nfy /= fn;
        nfz /= fn;
        const maxZ = Math.sin((89.3 * Math.PI) / 180);
        if (Math.abs(nfz) <= maxZ || Math.abs(nfz) < Math.abs(fz)) {
          fx = nfx;
          fy = nfy;
          fz = nfz;
        }
      }

      let r0x = -fy;
      let r0y = fx;
      let r0n = Math.hypot(r0x, r0y);
      if (r0n < 1e-5) {
        r0x = 1;
        r0y = 0;
        r0n = 1;
      }
      r0x /= r0n;
      r0y /= r0n;
      const d0x = r0y * fz;
      const d0y = -r0x * fz;
      const d0z = r0x * fy - r0y * fx;
      const cb = Math.cos(bank);
      const sb = Math.sin(bank);
      rx = cb * r0x + sb * d0x;
      ry = cb * r0y + sb * d0y;
      rz = sb * d0z;
      dx = -sb * r0x + cb * d0x;
      dy = -sb * r0y + cb * d0y;
      dz = cb * d0z;
      bx = -fx;
      by = -fy;
      bz = -fz;
    } else {
      if (Math.abs(yaw) > 1e-7) {
        const cy = Math.cos(yaw);
        const sy = Math.sin(yaw);
        const nrx = cy * rx + sy * bx;
        const nry = cy * ry + sy * by;
        const nrz = cy * rz + sy * bz;
        bx = -sy * rx + cy * bx;
        by = -sy * ry + cy * by;
        bz = -sy * rz + cy * bz;
        rx = nrx;
        ry = nry;
        rz = nrz;
      }
      if (Math.abs(pitch) > 1e-7) {
        const cp = Math.cos(pitch);
        const sp = Math.sin(pitch);
        const ndx = cp * dx + sp * bx;
        const ndy = cp * dy + sp * by;
        const ndz = cp * dz + sp * bz;
        bx = -sp * dx + cp * bx;
        by = -sp * dy + cp * by;
        bz = -sp * dz + cp * bz;
        dx = ndx;
        dy = ndy;
        dz = ndz;
      }
      if (Math.abs(rollAngle) > 1e-7) {
        const cr = Math.cos(rollAngle);
        const sr = Math.sin(rollAngle);
        const nrx = cr * rx + sr * dx;
        const nry = cr * ry + sr * dy;
        const nrz = cr * rz + sr * dz;
        dx = -sr * rx + cr * dx;
        dy = -sr * ry + cr * dy;
        dz = -sr * rz + cr * dz;
        rx = nrx;
        ry = nry;
        rz = nrz;
      }

      const rn = Math.max(Math.hypot(rx, ry, rz), 1e-9);
      rx /= rn;
      ry /= rn;
      rz /= rn;
      const dotRD = rx * dx + ry * dy + rz * dz;
      dx -= dotRD * rx;
      dy -= dotRD * ry;
      dz -= dotRD * rz;
      const dn = Math.max(Math.hypot(dx, dy, dz), 1e-9);
      dx /= dn;
      dy /= dn;
      dz /= dn;
      bx = ry * dz - rz * dy;
      by = rz * dx - rx * dz;
      bz = rx * dy - ry * dx;
    }

    cam.flyQuat = mat3ToQuat(new Float64Array([rx, ry, rz, dx, dy, dz, bx, by, bz]));
  }

  const fIn = input.forward;
  const rIn = input.right;
  const uIn = input.up;
  const hasThrust = Math.abs(fIn) > 1e-5 || Math.abs(rIn) > 1e-5 || Math.abs(uIn) > 1e-5;
  const curVel = cam.flyVel ?? [0, 0, 0];
  const curSpeed2 = curVel[0] * curVel[0] + curVel[1] * curVel[1] + curVel[2] * curVel[2];
  const refSpeed = Math.min(1, cam.flySpeed ?? 1.8);
  const stopSpeed2 = 1e-10 * refSpeed * refSpeed;

  if (hasThrust || curSpeed2 > stopSpeed2 * 1e-2) {
    const pos = cam.flyPos ?? [0, -5, 4];
    let targetVx = 0;
    let targetVy = 0;
    let targetVz = 0;

    if (hasThrust) {
      let vx = fIn * -bx + rIn * rx + uIn * -dx;
      let vy = fIn * -by + rIn * ry + uIn * -dy;
      let vz = fIn * -bz + rIn * rz + uIn * -dz;
      const vn = Math.hypot(vx, vy, vz);
      if (vn > 1.0) {
        vx /= vn;
        vy /= vn;
        vz /= vn;
      }
      const autoScale = cam.autoDistanceSpeed ?? true;
      const distFactor = autoScale && !frames?.solid?.length
        ? computeDistanceScaledSpeedMult(estimateNearestStructureDistanceHr(pos, anchors))
        : 1.0;
      const effSpeed = Math.min((cam.flySpeed ?? 1.8) * distFactor, autoScale ? HEIGHTS_PER_SEC * clearance(cam, frames) : Infinity) * boost;
      targetVx = vx * effSpeed;
      targetVy = vy * effSpeed;
      targetVz = vz * effSpeed;
    }

    const tau = hasThrust ? CAMERA_RESPONSE_SEC : 0.115;
    const blend = dt > 0 ? 1.0 - Math.exp(-dt / tau) : 1.0;
    let nvx = curVel[0] + (targetVx - curVel[0]) * blend;
    let nvy = curVel[1] + (targetVy - curVel[1]) * blend;
    let nvz = curVel[2] + (targetVz - curVel[2]) * blend;

    if (!hasThrust && nvx * nvx + nvy * nvy + nvz * nvz < stopSpeed2) {
      nvx = 0;
      nvy = 0;
      nvz = 0;
    } else {
      moved = true;
    }

    cam.flyVel = [nvx, nvy, nvz];
    if (moved) {
      flyBy(cam, [nvx * dt, nvy * dt, nvz * dt], frames);
    }
  }
  return moved;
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

export function pixelFootprint(depth: number, focalPx: number) {
  return depth / focalPx;
}

export function discOctaves(camera: CameraState, out: Float32Array, cells?: Int32Array) {
  const r = cameraRotationMatrix(camera);
  const {origin,shift} = cameraFrame(camera);
  const z = r[8]!;
  if (Math.abs(z) <= .3) return;
  const offset = origin[2]/z;
  const x = origin[0] - offset*r[6]!;
  const y = origin[1] - offset*r[7]!;
  const pitch = pixelFootprint(shift+offset,cameraFocalPx(camera));
  if (pitch <= 0) return;
  for (let i=0, frequency=256; i<out.length; i+=4, frequency*=2.17) {
    if (pitch*frequency >= .5) break;
    const angle = i*.6+.47;
    const a = Math.cos(angle), b = Math.sin(angle);
    const u=(x*a-y*b)*frequency, v=(x*b+y*a)*frequency;
    if (cells) {
      cells[i/2]=Math.floor(u);
      cells[i/2+1]=Math.floor(v);
    }
    out[i] = u-Math.floor(u);
    out[i+1] = v-Math.floor(v);
    out[i+2] = a*frequency*pitch;
    out[i+3] = b*frequency*pitch;
  }
}
