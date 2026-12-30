import { len, scale, unit, type Vector3 } from '../../../core/math/vec';
import { discArea } from '../camera/meter/subject';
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
  shaded?(atM: Vector3): number;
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
  let whole = area;
  if (!single && top >= 0 && bottom <= height) {
    whole = 0;
    for (let j = top; j < bottom; j++) whole += discArea(radiusPx, v - j, radiusPx, 2 * radiusPx, 1);
  }
  picture.add((ray, i, j) => {
    const covered = single ? area : discArea(u - i, v - j, radiusPx, 1, 1);
    if (!single && !covered) return;
    const share = single ? 1 : covered / whole;
    const coverage = source.transparent ? 0 : Math.min(1, covered);
    const offset = Math.hypot(i + .5 - u, j + .5 - v);
    const fraction = radiusPx ? Math.min(1, offset / radiusPx) : 0;
    const nearM = distanceM - radiusM * Math.sqrt(1 - fraction ** 2);
    const lit = source.shaded && radiusM > 0 ? source.shaded(scale(unit([i + .5 - width / 2, j + .5 - height / 2, focalPx]), nearM)) : 1;
    ray.add({ address, emitterId, motionPx, kind: 'point', distanceM: nearM, coverage, lampOnly, irradianceWm2: scale(irradianceWm2, share * lit) });
  }, { left, top, right, bottom });
}
