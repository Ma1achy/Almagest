/** Made-up ground where things grow, and where wood stands on it: the old maker's (../old/sites.ts, place.ts, forest.ts). Metres on the site's own axes, z up. */
import { hash4 } from '../../photometric/body/land/noise';
import { smooth } from '../kit';
import { stand } from '../old/forest';
import type { Site, Spot } from '../old/place';

export type { Site, Spot };
export { gentle } from '../old/sites';
export { stand };
/** How closely trees would stand at a place of the site, 0 to 1. */
export const denseAt = (site: Site, x: number, y: number, p: Spot, dense = 1, fp = 1): number => stand(site.cover * (site.land?.(x, y) ?? 1) * dense * smooth(0.02, 0.2, p.soil) * (site.water !== undefined ? smooth(-0.35, 0.15, p.z - site.water) : 1), x, y, Math.hypot(p.gx, p.gy), site.seed + 40, fp);
export const u01 = (i: number, j: number, k: number, s: number) => hash4(i, j, k, s) / 4294967296, bell = (x: number) => Math.exp(-0.5 * x * x);
