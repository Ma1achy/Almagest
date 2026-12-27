import type { CameraState } from './camera';

type Quat = [number, number, number, number];
const mul = (a: Quat, b: Quat): Quat => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1], a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3], a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
export function extrapolateCamera(a: CameraState, b: CameraState, n: number): CameraState {
  const c = { ...b, panGal: [...b.panGal] as CameraState['panGal'] };
  for (const k of ['azDeg', 'inclDeg', 'paDeg', 'galacticLatitudeDeg', 'flyBankRad'] as const) {
    const x = a[k], y = b[k];
    if (x === undefined || y === undefined) continue;
    c[k] = y + n * (k === 'flyBankRad' ? y - x : y - x - 360 * Math.round((y - x) / 360));
  }
  for (const k of ['zoom', 'baseScale256', 'orbitDistance', 'focalLength_mm', 'fovYDeg'] as const) {
    const x = a[k], y = b[k];
    if (x && y && x > 0 && y > 0) c[k] = y * (y / x) ** n;
  }
  for (let i = 0; i < 3; i++) c.panGal[i] = b.panGal[i]! + n * (b.panGal[i]! - a.panGal[i]!);
  if (a.flyPos && b.flyPos) c.flyPos = b.flyPos.map((x, i) => x + n * (x - a.flyPos![i]!)) as typeof b.flyPos;
  if (a.flyQuat && b.flyQuat) {
    let q = mul(b.flyQuat, [-a.flyQuat[0], -a.flyQuat[1], -a.flyQuat[2], a.flyQuat[3]]);
    if (q[3] < 0) q = q.map(x => -x) as Quat;
    const s = Math.hypot(q[0], q[1], q[2]);
    if (s > 1e-12) {
      const half = Math.atan2(s, q[3]) * n, r = Math.sin(half) / s;
      c.flyQuat = mul([q[0] * r, q[1] * r, q[2] * r, Math.cos(half)], b.flyQuat);
    }
  }
  return c;
}
