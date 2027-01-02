import { direction, directionInto, texelM } from '../../../../../core/math/geometry/cube';
import { TEXEL_PX, WHOLE_AT } from '../../../../../engine/run/level/texels';
import type { Vector3 } from '../../../../../core/physics/light/sunlight';

export interface GroundView { eye: Vector3; axes: readonly [right: Vector3, down: Vector3, back: Vector3]; focalPx: number; widthPx: number; heightPx: number; roundCoarser?: number; fineEdge?: boolean }
// source: ESTIMATE, the least share of its face that ground seen aslant shows, a ridge standing up in it
export const ASLANT = .05;
const UNSEEN = 0.075, MARGIN = 1.15;

export interface Patch { mid: Vector3; reach: number; low: number; high: number }

function standing(v: GroundView, radius: number, g: Patch, uneven: boolean, unsureKm: number) {
  const m = radius + (g.low + g.high) / 2;
  const wider = uneven ? Math.max(m / radius, 0.05) : 1;
  const r = Math.hypot(uneven ? g.reach * Math.max(1, 1 + g.high / radius) : g.reach, (g.high - g.low) / 2);
  const to = g.mid.map((x, i) => x * m - v.eye[i]!) as Vector3, l = Math.hypot(...to), d = Math.hypot(...v.eye);
  // source: OURS, the eye is as far from a page as from the flat block between its lowest and its highest ground; over a ball that is not round, from the ball about them
  const along = dot(v.eye, g.mid), beyond = Math.sqrt(Math.max(0, d * d - along * along)) - g.reach, over = Math.max(along - radius - g.high, radius + g.low - g.reach ** 2 / (2 * radius) - along, 0);
  const near = Math.max(uneven ? l - r : Math.max(l - r, Math.hypot(Math.max(0, beyond), over)), unsureKm);
  return { r, to, l, near, stretch: wider * Math.max(...g.mid.map(Math.abs)) ** 1.5 };
}

// source: a horizon is that of the lowest ground in sight, and what stands higher is seen from farther
export function overHorizon({ eye }: Pick<GroundView, 'eye'>, radius: number, floor: number, { mid, reach, high }: Pick<Patch, 'mid' | 'reach' | 'high'>): boolean {
  // source: a chord of length 2 r sin(angle / 2) on a sphere of radius r
  const d = Math.hypot(...eye), reachRad = 2 * Math.asin(Math.min(1, reach / (2 * radius))), bottom = Math.max(radius + floor, 0.01 * radius);
  const off = Math.acos(Math.min(1, Math.max(-1, dot(eye, mid) / d))) - reachRad;
  return off > Math.acos(Math.min(1, bottom / d)) + Math.acos(Math.min(1, bottom / Math.max(radius + high, bottom)));
}

export function reads(v: GroundView, radius: number, floor: number, texelPx: number, g: Patch, voxel: number, uneven = false, unsureKm = 0): boolean {
  const { r, to, l, near, stretch } = standing(v, radius, g, uneven, unsureKm), width = voxel * stretch, fine = (angle: number) => width > 0.5 * angle * near;
  if (!fine(texelPx / v.focalPx)) return false;
  if (l <= Math.max(r, unsureKm)) return true;
  if (overHorizon(v, radius, floor, g)) return false;
  const ahead = -dot(to, v.axes[2]), wide = Math.asin(Math.min(1, r / l)), beside = (across: number, half: number) => Math.atan2(Math.abs(across), ahead) - Math.atan(MARGIN * half / v.focalPx) - wide;
  return fine(Math.max(texelPx / v.focalPx, Math.min((v.roundCoarser ?? Infinity) * texelPx / v.focalPx, UNSEEN * Math.max(beside(dot(to, v.axes[0]), v.widthPx / 2), beside(dot(to, v.axes[1]), v.heightPx / 2)))));
}
export function patchOf(radiusKm: number, face: number, level: number, i: number, j: number): Pick<Patch, 'mid' | 'reach'> {
  const wide = 2 ** level, mid = direction(face, 2 * (i + 0.5) / wide - 1, 2 * (j + 0.5) / wide - 1);
  let reach = 0;
  for (let corner = 0; corner < 4; corner++) {
    const c = directionInto(CORNER, face, 2 * (i + (corner & 1)) / wide - 1, 2 * (j + (corner >> 1)) / wide - 1);
    reach = Math.max(reach, Math.hypot(c[0] - mid[0], c[1] - mid[1], c[2] - mid[2]));
  }
  return { mid, reach: radiusKm * reach };
}
const CORNER: Vector3 = [0, 0, 0];
const dot = (a: Vector3, b: Vector3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

export function fitted(texelPx: number, read: number, room: number): number {
  if (read > room) return texelPx * Math.min(Math.sqrt(read / (0.9 * room)), 1.5);
  return Math.max(TEXEL_PX, read < 0.75 * room ? texelPx * Math.max(Math.sqrt(Math.max(read, 1) / (0.85 * room)), 0.9) : texelPx);
}
export function detailShare(v: GroundView, radiusKm: number, parent: Patch, voxelKm: number, texelPx: number, uneven = false): number {
  const { near, stretch } = standing(v, radiusKm, parent, uneven, 0);
  const size = near > 0 ? 2 * voxelKm * stretch * v.focalPx / (texelPx * near) : Infinity;
  return Math.min(1, Math.max(0, (size - 1) / (WHOLE_AT - 1)));
}
export const texelKm = (radiusKm: number) => (level: number) => texelM(radiusKm, level);

export function onView(v: GroundView, n: readonly number[], radiusKm: number) {
  return v.axes.map(a => a.reduce((s,x,i) => s + x * (n[i]! * radiusKm - v.eye[i]!), 0));
}
