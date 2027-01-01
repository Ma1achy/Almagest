import * as det from '../../../../../core/math/det';
import { gathered, type Gather } from '../../physics/gas/gather';
import { spitzer } from '../../physics/nebular/regions/front';
import { CLOUD_N } from './birth';
import type { HiiCluster } from './population';

// source: 100 front maps (0.6-3.6x even-gas radius, pc)
export const frontReach = (c: HiiCluster) => Math.max(8 * c.sigmaPc, 2.5 * c.cloudPc, 30, 5 * spitzer(c.q, CLOUD_N, c.ageMyr));

export const apart = (a: readonly number[], b: readonly number[]) => det.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
export const farthest = (g: Gather) => { let m = 0; for (let i = 1; i < 40; i++) { const r = g.reach * i / 40; m = Math.max(m, gathered(g, r).from - r); } return m; };
