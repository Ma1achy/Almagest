import { gone } from '../../journey/telling/gone';
import { cameraEye, cameraFocalPx, cameraRotationMatrix, enterFlyFromOrbit, type CameraState } from '../../engine/render/camera/flight/state';
import { mat3ToQuat } from '../../core/physics/frames/rotation';
import type { Galaxy } from '../../universe/census/galaxy';
import type { GalaxyRecord, Place, Vec3 } from '../../universe/interface';
import { between, keyOf, type View } from '../../universe/sky';
import type { Stage } from './stage';

export type Axes = [Vec3, Vec3, Vec3];
export const PLAIN: Axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];

export interface Voyage {
  from: Place;
  to: Place;
  near: number;
  stop: number;
  rows: Axes;
  u: number;
  seconds: number;
  key: string;
}

export const dot = (a: ArrayLike<number>, b: ArrayLike<number>) => a[0]! * b[0]! + a[1]! * b[1]! + a[2]! * b[2]!;
const unit = (a: Vec3): Vec3 => {
  const n = Math.hypot(...a) || 1;
  return a.map(x => x / n) as Vec3;
};
const smooth = (u: number) => {
  const t = Math.min(1, Math.max(0, u));
  return t * t * t * (10 - 15 * t + 6 * t * t);
};
export const offsetMpc = (a: Axes, p: ArrayLike<number>, unitKpc: number) =>
  [0, 1, 2].map(i => unitKpc / 1000 * (p[0]! * a[0][i]! + p[1]! * a[1][i]! + p[2]! * a[2][i]!));

function bank([r, , b]: Axes) {
  const f = b.map(x => -x) as Vec3, h = Math.hypot(f[0], f[1]);
  if (h < 1e-4) return 0;
  const x = -f[1] / h, y = f[0] / h;
  return Math.atan2(r[0] * y * f[2] - r[1] * x * f[2] + r[2] * (x * f[1] - y * f[0]), r[0] * x + r[1] * y);
}

export const movePlace = (p: Place, mpc: ArrayLike<number>): Place => {
  const o = p.offset.map((x, i) => x + mpc[i]! * 1e6), c = o.map(x => Math.round(x / 1e6));
  return { cell: p.cell.map((x, i) => x + c[i]!) as Vec3, offset: o.map((x, i) => x - c[i]! * 1e6) as Vec3 };
};

export const eyePlace = (stage: Stage, unitKpc: number, c: CameraState): Place =>
  movePlace(stage.place, offsetMpc(stage.axes, cameraEye(c), unitKpc));

export const scenePositionOf = (stage: Stage, unitKpc: number, at: Place): Vec3 => {
  const d = between(stage.place, at), k = 1000 / unitKpc;
  return stage.axes.map(x => k * dot(x, d)) as Vec3;
};

export const cameraRows = (stage: Stage, c: CameraState): Axes => {
  const r = cameraRotationMatrix(c), a = stage.axes;
  return [0, 3, 6].map(o => [0, 1, 2].map(i => r[o]! * a[0][i]! + r[o + 1]! * a[1][i]! + r[o + 2]! * a[2][i]!)) as Axes;
};

export const viewOf = (stage: Stage, unitKpc: number, c: CameraState, storeFrom?: Place): View => {
  const eye = storeFrom ? between(storeFrom, eyePlace(stage, unitKpc, c)) : [0, 0, 0] as Vec3;
  return { width: c.width, height: c.height, focal: cameraFocalPx(c), rotation: cameraRotationMatrix(c), axes: stage.axes, eye };
};

export function putCamera(stage: Stage, unitKpc: number, c: CameraState, at: Place, rows: Axes): void {
  const a = stage.axes;
  if (c.mode !== 'fly') enterFlyFromOrbit(c);
  c.flyPos = scenePositionOf(stage, unitKpc, at);
  const q = rows.map(r => a.map(x => dot(r, x)));
  c.flyQuat = mat3ToQuat(q.flat());
  c.place = undefined;
  c.aim = undefined;
  c.goToFlight = null;
  c.flyBankRad = bank(q as Axes);
}

export function standsAt(stage: Stage, storeFrom: Place, p: ArrayLike<number>, unitKpc: number, scaleA: number) {
  const a = stage.axes, from = between(storeFrom, stage.place);
  const off = offsetMpc(a, p, unitKpc / scaleA);
  const zero = between({ cell: [0, 0, 0], offset: [0, 0, 0] }, stage.place);
  return { axes: a, at: from.map((x, i) => x + off[i]!) as Vec3, place: zero.map((x, i) => x + off[i]!) as Vec3 };
}

export function lookCone(stage: Stage, unitKpc: number, c: CameraState, storeFrom: Place) {
  const at = eyePlace(stage, unitKpc, c);
  return {
    at,
    eye: between(storeFrom, at),
    axis: cameraRows(stage, c)[2].map(x => -x) as Vec3,
    half: Math.min(Math.PI, Math.atan(Math.hypot(c.width, c.height) / 2 / cameraFocalPx(c))),
  };
}

export function transferFlyVelocity(speed: Vec3, fromAxes: Axes, toAxes: Axes, scaleRatio: number): Vec3 {
  const v = [0, 1, 2].map(i => scaleRatio * (speed[0] * fromAxes[0][i]! + speed[1] * fromAxes[1][i]! + speed[2] * fromAxes[2][i]!));
  return toAxes.map(a => dot(a, v)) as Vec3;
}

export function planVoyage(
  r: GalaxyRecord, from: Place, stagePlace: Place, stageAxes: Axes,
  camera: CameraState, rows: Axes, scaleA: number, share: number,
): { voyage: Voyage } | { close: Vec3 } {
  const g = r.galaxy as Galaxy;
  const d = Math.hypot(...between(from, r.place));
  const size = Math.max(1.678 * g.discScale * (1 - g.bulge), g.bulgeRadius) / 1000 / scaleA;
  const stop = Math.max(5 * size, size * cameraFocalPx(camera) / (0.15 * camera.height));
  const near = Math.max(0.005, Math.min(d, Math.hypot(...between(stagePlace, from))));
  if (!(d > stop)) {
    const way = between(from, r.place);
    return { close: stageAxes.map(a => dot(way, a)) as Vec3 };
  }
  const seconds = Math.min(24, 4 + 1.6 * Math.log10(1 + (d / near) * (d / stop)));
  return { voyage: { from, to: r.place, near, stop, rows, u: share, seconds, key: keyOf(r.address) } };
}

export function emptySpacePace(storeFrom: Place, eyePlaceAt: Place, nearest: (eye: Vec3) => number, own: readonly { at: Vec3 }[], unitKpc: number): number {
  const eye = between(storeFrom, eyePlaceAt);
  let least = nearest(eye);
  for (const s of own) least = Math.min(least, Math.hypot(s.at[0] - eye[0], s.at[1] - eye[1], s.at[2] - eye[2]));
  return Math.max(1, Math.min(1e6, least * 1000 / unitKpc / 45));
}

export function stepVoyage(v: Voyage, dt: number): { deltaMpc: number[]; rows: Axes; done: boolean } {
  v.u = Math.min(1, v.u + dt / v.seconds);
  const way = between(v.from, v.to), total = Math.hypot(...way);
  const x = gone(smooth(v.u), total - v.stop, v.near, v.stop), ahead = unit(way);
  const t = smooth(v.u / 0.3);
  const back = unit(v.rows[2].map((b, i) => b * (1 - t) - ahead[i]! * t) as Vec3);
  const d0 = v.rows[1];
  const y = unit(d0.map((q, i) => q - dot(d0, back) * back[i]!) as Vec3);
  const right: Vec3 = [
    y[1] * back[2] - y[2] * back[1],
    y[2] * back[0] - y[0] * back[2],
    y[0] * back[1] - y[1] * back[0],
  ];
  return {
    deltaMpc: ahead.map(q => q * x),
    rows: t >= 1 || t > 0 ? [right, y, back] : v.rows,
    done: v.u >= 1,
  };
}
