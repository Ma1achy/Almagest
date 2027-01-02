import * as det from '../../../../../core/math/det';
import { clusterQ } from '../../physics/nebular/regions/front/photons';
import { leakedPhotons, regionPhotons } from '../../physics/nebular/regions/leaks';
import { CLUSTER_MAX, CLUSTER_MIN, HII_MIN_Q } from './birth';

export const undrawnShares = (() => {
  let all = 0, used = 0, leaked = 0;
  const n = 60, top = det.log(CLUSTER_MAX / CLUSTER_MIN);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
    const m = CLUSTER_MIN * det.exp(top * (i + .5) / n), ageMyr = 12 * (j + .5) / n, w = clusterQ(m, ageMyr) / m, c = { q: Math.max(clusterQ(m, ageMyr), HII_MIN_Q), ageMyr };
    all += w; used += w * regionPhotons(c) / c.q; leaked += w * leakedPhotons(c) / c.q;
  }
  return { used: used / all, leaked: leaked / all };
})();
