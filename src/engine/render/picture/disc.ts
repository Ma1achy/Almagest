import { len, scale, type Vector3 } from '../../../core/math/vec';
import type { Picture } from './target';

export interface Disc {
  address: string;
  emitterId?: number;
  centreM: Vector3;
  radiusM: number;
  irradianceWm2: Vector3;
  transparent?: boolean;
  lampOnly?: boolean;
  motionPx?: readonly [number, number];
}

function circleAntideriv(t: number, r: number): number {
  const root = Math.sqrt(Math.max(0, r * r - t * t));
  return 0.5 * (t * root + r * r * Math.atan2(t, root));
}

function circleCap(a: number, b: number, r: number, c: number): number {
  if (b <= a) return 0;
  const r2 = r * r;
  const h0 = -c <= 0 ? r : -c >= r ? 0 : Math.sqrt(Math.max(0, r2 - c * c));
  const lo = Math.max(a, -h0);
  const hi = Math.min(b, h0);
  if (hi <= lo) return 0;
  const d1 = 1 - c;
  const h1 = d1 <= 0 ? r : d1 >= r ? 0 : Math.sqrt(Math.max(0, r2 - d1 * d1));
  const p = Math.min(hi, Math.max(lo, -h1));
  const q = Math.min(hi, Math.max(lo, h1));
  let area = q - p;
  if (p > lo) area += c * (p - lo) + (circleAntideriv(p, r) - circleAntideriv(lo, r));
  if (hi > q) area += c * (hi - q) + (circleAntideriv(hi, r) - circleAntideriv(q, r));
  return area;
}

// source: exact integral of clamp(dy +/- sqrt(r^2 - (x-dx)^2), 0, 1) over [0, 1]^2, matching compose.wgsl pic_disc_pixel_area.
export function discPixelArea(dx: number, dy: number, radiusPx: number): number {
  const nearX = Math.min(1, Math.max(0, dx)) - dx;
  const nearY = Math.min(1, Math.max(0, dy)) - dy;
  const r2 = radiusPx * radiusPx;
  if (nearX * nearX + nearY * nearY >= r2) return 0;
  const farX = Math.max(Math.abs(dx), Math.abs(1 - dx));
  const farY = Math.max(Math.abs(dy), Math.abs(1 - dy));
  if (farX * farX + farY * farY <= r2) return 1;
  const a = Math.max(-radiusPx, -dx);
  const b = Math.min(radiusPx, 1 - dx);
  if (b <= a) return 0;
  return Math.max(0, circleCap(a, b, radiusPx, dy) + circleCap(a, b, radiusPx, 1 - dy) - (b - a));
}

export function disc(picture: Picture, source: Disc) {
  const { width, height, focalPx } = picture.view;
  const { address, emitterId, centreM, radiusM, irradianceWm2, motionPx, lampOnly } = source;
  const [x, y, depthM] = centreM;
  const distanceM = len(centreM);
  if (depthM <= 0 || distanceM <= radiusM) return;
  const u = width / 2 + focalPx * x / depthM, v = height / 2 + focalPx * y / depthM;
  const radiusPx = focalPx * radiusM / depthM * distanceM / Math.sqrt((distanceM - radiusM) * (distanceM + radiusM));
  const left = Math.floor(u - radiusPx), top = Math.floor(v - radiusPx);
  const right = Math.floor(u + radiusPx) + 1, bottom = Math.floor(v + radiusPx) + 1;
  const single = right - left === 1 && bottom - top === 1;
  const area = Math.PI * radiusPx ** 2;
  if (right <= 0 || bottom <= 0 || top >= height || left >= width) return;
  picture.add((ray, i, j) => {
    const covered = single ? area : discPixelArea(u - i, v - j, radiusPx);
    if (!single && !covered) return;
    const share = single ? 1 : covered / area;
    const coverage = source.transparent ? 0 : Math.min(1, covered);
    const offset = Math.hypot(i + .5 - u, j + .5 - v);
    const fraction = radiusPx ? Math.min(1, offset / radiusPx) : 0;
    const nearM = distanceM - radiusM * Math.sqrt(1 - fraction ** 2);
    ray.add({ address, emitterId, motionPx, kind: 'point', distanceM: nearM, coverage, lampOnly, irradianceWm2: scale(irradianceWm2, share) });
  }, { left, top, right, bottom });
}
