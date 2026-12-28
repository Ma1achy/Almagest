import type { BareParts } from '../../engine/render/frame/choice';
import { heldGrounds, holdPage } from '../../makers/land/planet-sites/land/ground/held';
import { heldGlobes, takeMap, type MapNote } from '../../makers/land/planet-sites/living/ground/relief';
import type { GroundDelivery } from './ground';

export interface News { pages?: GroundDelivery[]; map?: MapNote }
export const groundHeld = {
  buffers: () => ({ heldGrounds: heldGrounds(), pageMaps: heldGlobes() }),
  learn(news: unknown) {
    const { pages, map } = news as News;
    if (map) takeMap(map);
    for (const { land, radiusM, name, page } of pages ?? []) holdPage(land, radiusM, name, page);
  },
} satisfies Partial<BareParts>;
