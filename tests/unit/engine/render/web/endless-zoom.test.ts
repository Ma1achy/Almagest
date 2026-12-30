// source: docs/endless-zoom.md §3, pixel target in f32
import { expect, it } from 'vitest';
import { aimCamera, cameraFocalPx, cameraFrame, cameraRotationMatrix, defaultCamera, type CameraState } from '../../../../../src/engine/render/camera/flight/state';
import { projectedFraction } from '../../../../../src/engine/render/camera/flight/stellar';

type V3 = [number, number, number];
const f = Math.fround, SUN: V3 = [-1.7331, 0.0412, 0.0043], W = 1600;
function view(at: V3, fov: number, aimed = true): CameraState {
  const c = { ...defaultCamera(W, W), mode: 'fly' as const, flyPos: [...SUN] as V3, fovYDeg: fov * 180 / Math.PI };
  aimCamera(c, at); if (!aimed) delete c.aim; return c;
}
// source: dust-volume-march.wgsl m_aim
function miss(c: CameraState, at: V3, x: number, y: number): number {
  const r = cameraRotationMatrix(c), { eye, origin, shift } = cameraFrame(c), focal = cameraFocalPx(c), depth = Math.hypot(...at.map((q, i) => q - eye[i]!));
  const dv = [f(x / f(focal)), f(y / f(focal)), -1], dir = [0, 1, 2].map(i => f(f(dv[0]! * f(r[i]!)) + f(dv[1]! * f(r[3 + i]!)) - f(r[6 + i]!)));
  const eyeR = [0, 1, 2].map(i => f(f(f(dv[0]! * f(shift)) * f(r[i]!)) + f(f(dv[1]! * f(shift)) * f(r[3 + i]!)))), t = f(depth - shift);
  const got = eyeR.map((e, i) => f(e + f(dir[i]! * t)) + (origin[i]! - at[i]!)), want = [0, 1, 2].map(i => (x * r[i]! + y * r[3 + i]!) * depth / focal);
  const d = got.map((g, i) => g - want[i]!), a = d[0]! * r[0]! + d[1]! * r[1]! + d[2]! * r[2]!, b = d[0]! * r[3]! + d[1]! * r[4]! + d[2]! * r[5]!;
  return Math.hypot(a, b) * focal / depth;
}
const TARGETS: V3[] = [[-1.7331 + 2e-3, 0.0412 + 1e-3, 0.0043], [-1.64, 0.11, 0.004], [0.02, -0.01, 0.001], [3, 160, 40]];

it('an aimed camera holds every pixel from 90 degrees to 1e-16 rad', () => {
  for (const at of TARGETS) for (const fov of [Math.PI / 2, 1e-2, 1e-4, 1e-8, 1e-12, 1e-16]) for (const [x, y] of [[800, 800], [-713.5, 12.5], [0.5, -0.5]] as const)
    expect(miss(view(at, fov), at, x, y), `${at} ${fov}`).toBeLessThan(0.01);
});
it('without the aim the same views are lost at 1e-5 rad and below', () => {
  const at = TARGETS[2]!;
  expect(miss(view(at, 1e-2, false), at, 799.5, 300.5)).toBeLessThan(0.1);
  const worst = (fov: number) => Math.max(...TARGETS.flatMap(q => Array.from({ length: 32 }, (_, i) => miss(view(q, fov, false), q, 50 * i - 799.5, 300.5))));
  expect(worst(1e-5)).toBeGreaterThan(1); expect(worst(1e-7)).toBeGreaterThan(100);
});
it('turning away from the target keeps the axis where it points', () => {
  const at = TARGETS[1]!, r0 = cameraRotationMatrix(view(at, 1e-2)), D = Math.hypot(...at.map((x, i) => x - SUN[i]!)), c = view(at.map((x, i) => x + 1e-3 * D * r0[i]!) as V3, 1e-2);
  c.aim = at;
  const { eye, origin, shift } = cameraFrame(c), r = cameraRotationMatrix(c);
  origin.forEach((o, i) => expect(o).toBeCloseTo(eye[i]! - shift * r[6 + i]!, 12));
  expect(Math.hypot(...origin.map((o, i) => o - at[i]!)) / D).toBeCloseTo(1e-3, 8);
});
it('an aim moves the origin only: the eye and the choice of star list stay', () => {
  const a = view(TARGETS[3]!, 1e-2), b = { ...a, aim: undefined };
  expect(cameraFrame(a).eye).toEqual(cameraFrame(b).eye);
  expect(projectedFraction(a)).toBe(projectedFraction(b));
});

it('keeps the projected fraction when an eye at the same range turns', () => {
  const toward: CameraState = { ...defaultCamera(W, W), mode: 'fly', flyPos: [9, 0, 0] };
  aimCamera(toward, [0, 0, 0]);
  const away = { ...toward };
  aimCamera(away, [18, 0, 0]);
  expect(projectedFraction(toward)).toBeGreaterThan(0);
  expect(projectedFraction(toward)).toBeLessThan(1);
  expect(projectedFraction(away)).toBe(projectedFraction(toward));
});
