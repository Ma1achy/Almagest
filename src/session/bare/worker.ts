import type { BareMessage } from '../../engine/bare-choice';
import { work } from '../../engine/work';
import { drawnMaker } from '../../kinds/planet/land/page-maker';
import { FlatBodies } from './bodies';
import { answerFrames } from './frames';
import { SIDE } from './ground';
import type { News } from './held-ground';
import { supplyKinds } from './kind-crew';
import { BareSelection } from './selection';
import { FlatThings } from './things';

supplyKinds();
const wake = (pages?: News['pages'], map?: News['map']) => {
  self.postMessage({ wake: true, news: pages || map ? { pages, map } satisfies News : undefined } satisfies BareMessage);
};
answerFrames(new BareSelection(new FlatBodies(wake, () => drawnMaker(SIDE)), new FlatThings(work(), () => wake())), {
  fields: async () => (await import('./field-crew')).fieldViews(() => wake()),
});
