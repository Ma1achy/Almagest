// source: makers/life/flora/places/sites.ts, makers/life/flora/places/place.ts, makers/life/flora/forest/index.ts
import * as det from '../../../../core/math/det';
import { hash4 } from '../../../land/terrain/noise';
import { smooth } from '../kit';
import { stand } from '../forest/index';
import type { Site, Spot } from '../places/place';

export type { Site, Spot };
export { gentle } from '../places/sites';
export { stand };
type UnitShare = number;
export const denseAt = (site: Site, x: number, y: number, p: Spot, dense = 1, fp = 1): UnitShare =>
  stand(
    site.cover * (site.land?.(x, y) ?? 1) * dense * smooth(0.02, 0.2, p.soil)
      * (site.water !== undefined ? smooth(-0.35, 0.15, p.z - site.water) : 1),
    x,
    y,
    det.hypot(p.gx, p.gy),
    site.seed + 40,
    fp,
  );
export const u01 = (i: number, j: number, k: number, s: number) => hash4(i, j, k, s) / 4294967296, bell = (x: number) => det.exp(-0.5 * x * x);
