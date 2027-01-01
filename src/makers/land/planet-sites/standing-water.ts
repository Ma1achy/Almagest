import { recordedSite } from '../terrain/site';
import { PAINT_UM } from './land/paint';
import type { Land } from './land/ground/relief';
import { siteOf } from './site-place';
import { holdsSea } from './wet';

const SEA_M = 0;

// source: OURS, the height over the ball to which water stands wherever the ground is lower, so that what lies under a sea is asked for as far as the sea over it is seen
export function standingWaterM({ made, planet }: Pick<Land, 'made' | 'planet'>): number | undefined {
  const site = siteOf(made);
  if (site) return recordedSite(site.site, PAINT_UM).standing?.tableM;
  return planet && holdsSea(planet) ? SEA_M : undefined;
}
