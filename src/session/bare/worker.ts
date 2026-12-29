import type { BareMessage } from '../../engine/bare-choice';
import { work } from '../../engine/work';
import { pageMaker } from '../../kinds/planet/land/page-maker';
import { FlatBodies } from './bodies';
import { answerFrames } from './frames';
import type { News } from './held-ground';
import { supplyKinds } from './kind-crew';
import { BareSelection } from './selection';
import { FlatThings } from './things';

supplyKinds();
const wake = (page?: News['page'], map?: News['map']) => {
  self.postMessage({ wake: true, news: page || map ? { page, map } satisfies News : undefined } satisfies BareMessage);
};
answerFrames(new BareSelection(new FlatBodies(wake, () => pageMaker()), new FlatThings(work(), () => wake())));
