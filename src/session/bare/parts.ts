import type { BareParts } from '../../engine/bare-choice';
import type { BitmapFont } from '../../engine/flat-scene';
import { holdPage } from '../../kinds/planet/land/held';
import { takeMap, type MapNote } from '../../kinds/planet/living/relief';
import type { GroundDelivery } from './ground';

export interface News { page?: GroundDelivery; map?: MapNote }
export const bareParts = (font: BitmapFont): BareParts => ({
  font,
  worker: () => new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' }),
  learn(news) {
    const { page, map } = news as News;
    if (map) takeMap(map);
    if (page) holdPage(page.land, page.radiusM, page.name, page.page);
  },
});
