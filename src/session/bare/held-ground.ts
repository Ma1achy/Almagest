import type { BareParts } from '../../engine/bare-choice';
import { heldGrounds, holdPage } from '../../kinds/planet/land/held';
import { heldGlobes, takeMap, type MapNote } from '../../kinds/planet/living/relief';
import type { GroundDelivery } from './ground';

export interface News { page?: GroundDelivery; map?: MapNote }
/** What the page keeps of the ground that the workers made, to stand on. */
export const groundHeld = {
  buffers: () => ({ heldGrounds: heldGrounds(), pageMaps: heldGlobes() }),
  learn(news: unknown) {
    const { page, map } = news as News;
    if (map) takeMap(map);
    if (page) holdPage(page.land, page.radiusM, page.name, page.page);
  },
} satisfies Partial<BareParts>;
