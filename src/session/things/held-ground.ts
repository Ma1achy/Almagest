import type { BareParts } from '../../engine/choice';
import { heldGrounds, holdPage } from '../../kinds/planet/land/ground/held';
import { heldGlobes, takeMap, type MapNote } from '../../kinds/planet/living/ground/relief';
import type { GroundDelivery } from '../bare/ground';

export interface News { pages?: GroundDelivery[]; map?: MapNote }
/** What the page keeps of the ground that the workers made, to stand on. */
export const groundHeld = {
  buffers: () => ({ heldGrounds: heldGrounds(), pageMaps: heldGlobes() }),
  learn(news: unknown) {
    const { pages, map } = news as News;
    if (map) takeMap(map);
    for (const { land, radiusM, name, page } of pages ?? []) holdPage(land, radiusM, name, page);
  },
} satisfies Partial<BareParts>;
