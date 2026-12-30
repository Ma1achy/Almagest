import { across, add, len, scale, sub, unit, dot, type Vector3 } from '../../../../core/math/vec';
import type { PointGiver } from '../../picture/contract';
import { behind, LEAST } from '../../../simulate/light/lens/second-images';
import type { RayTable } from '../../../simulate/light/lens/mass/table';

export function lensPoints(points: readonly PointGiver[], holeM: Vector3, rays: RayTable): PointGiver[] {
  const out: PointGiver[] = [], distanceM = len(holeM), to = unit(holeM);
  for (const point of points) {
    const past = behind(point.centreM, holeM);
    if (!past) { out.push(point); continue; }
    const reach = len(point.centreM), aside = sub(point.centreM, scale(to, dot(point.centreM, to)));
    const side = len(aside) > 1e-12 * reach ? unit(aside) : across(to);
    const images = rays.images(past.round, past.near);
    for (const [i, image] of images.entries()) {
      if (image.gain <= LEAST || distanceM <= 0) continue;
      const way = add(scale(to, Math.cos(image.turn)), scale(side, (i ? -1 : 1) * Math.sin(image.turn)));
      out.push({ ...point, centreM: scale(way, reach), irradianceWm2: scale(point.irradianceWm2, image.gain) });
    }
  }
  return out;
}
