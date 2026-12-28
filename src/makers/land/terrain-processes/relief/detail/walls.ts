import { type Vector3, cross, dot, sector, smooth, faceU, faceV, unit } from '../../planet-surfaces/core.ts';
import { type Rock, face, faceNormal, faceOut, faceTone } from '../../terrain/face.ts';

const base = { dip: [0.07, -0.04] as const, strike: 0.6 };
export const ROCKS: Record<string, Rock> = {
  bedded: { ...base, bed: 7, joint: 5, massive: 0.25, relief: 0.4, stain: 0.3, seed: 611 }, massive: { ...base, bed: 16, joint: 9, massive: 0.85, relief: 0.24, stain: 0.35, seed: 612 },
  ice: { ...base, bed: 12, joint: 11, massive: 0.9, relief: 0.2, dip: [0.02, 0.03], stain: 0, seed: 613 }, mars: { ...base, bed: 6, joint: 4.5, massive: 0.35, relief: 0.38, stain: 0, seed: 614 }, lava: { ...base, bed: 0.5, joint: 0.34, massive: 0.8, relief: 0.22, dip: [0, 0], stain: 0, seed: 615 },
};
export const SLOPE: readonly [number, number] = [0.8, 1.25], ICE = 0.55;
export const lean = (slope: number) => Math.min(slope, 3) * smooth(SLOPE[0], SLOPE[1], slope);
const front = (R: Rock) => 0.45 * R.relief * R.bed + 0.1;
export const place = { x: 0, y: 0, z: 0 };
export function locate(p: Vector3, r: number, R: number): void { const k = 1 / r; sector([p[0] * k, p[1] * k, p[2] * k]); place.x = faceU() * R; place.y = faceV() * R; place.z = r - R; }
export function gap(R: Rock, c: number, slope: number, fp: number): number { if (c > 0) return c; const s = lean(slope); if (s <= 0) return c; const f = front(R); return c + s * (f - Math.min(faceOut(R, place.x, place.y, place.z, fp), f)); }
export function carve(R: Rock, p: Vector3, n: Vector3, r: number, body: number, fp: number, k: number): Vector3 {
  locate(p, r, body); const u: Vector3 = [p[0] / r, p[1] / r, p[2] / r], f = sector(u), a: Vector3 = f < 2 ? [0, 1, 0] : f < 4 ? [0, 0, 1] : [1, 0, 0], q = dot(a, u), ex = unit([a[0] - q * u[0], a[1] - q * u[1], a[2] - q * u[2]]), ey = f & 1 ? cross(ex, u) : cross(u, ex), l: Vector3 = [dot(n, ex), dot(n, ey), dot(n, u)];
  faceNormal(R, place.x, place.y, place.z, fp, l, 0, k); faceTone(R, place.x, place.y, place.z, fp, l[2]); return unit([ex[0] * l[0] + ey[0] * l[1] + u[0] * l[2], ex[1] * l[0] + ey[1] * l[1] + u[1] * l[2], ex[2] * l[0] + ey[2] * l[1] + u[2] * l[2]]);
}
export { face };
