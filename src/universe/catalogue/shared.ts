import { BoundedMap } from '../../core/memory/cache';
import { profileMs } from '../../core/tape/profile';
import { deadlineAction } from '../../core/workers/deadline-action';
import type { CatalogueCauses } from './cosmology';
import { openCatalogue, type Sky } from './index';
import { catalogueKey } from './key';
import { release } from '../kernels';
import { hostsTold } from './told';

// source: tests/unit/engine/simulate/web/region.test.ts, the 93 tiles about two places make 17 fields with room for them and 199 with 30 MB
const FIELD_ROOM = 90e6;
// source: tests/unit/engine/simulate/web/rest.test.ts, the three fields above the finest weigh 8.8, 8.9 and 7.2 MB
const RESTED_ROOM = 30e6;
// source: OURS, as long without a question to a catalogue, then one field after another
const RESTS_MS = 3000, NEXT_MS = 100;

const skies = new BoundedMap<string, Sky>(3);
const resting = deadlineAction(profileMs);
function restSoon(ms: number) {
  resting.at(profileMs() + ms, () => {
    release();
    if ([...skies.values()].filter(({ web }) => web.letOneGo(RESTED_ROOM)).length) restSoon(NEXT_MS);
  });
}

export function catalogueOf(seed: number, causes?: CatalogueCauses): Sky {
  restSoon(RESTS_MS);
  const of = catalogueKey(seed, causes), sky = skies.getOrMake(of, () => openCatalogue({ seed, causes, fieldRoom: FIELD_ROOM, fieldMade: () => restSoon(RESTS_MS) }));
  for (const tile of hostsTold(of)) sky.holdHosts(tile);
  return sky;
}
