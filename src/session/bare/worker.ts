import '../../makers/alien/ossar-code';
import { PageCrew } from '../../kinds/planet/land/page-crew';
import type { BareMessage } from '../../engine/bare-choice';
import { FlatBodies } from './bodies';
import { answerFrames } from './frames';
import type { News } from './held-ground';
import { BareSelection } from './selection';
import { FlatThings, kindJobs } from './things';

const jobs = kindJobs(), crew = new PageCrew(jobs);
const wake = (page?: News['page'], map?: News['map']) => {
  self.postMessage({ wake: true, news: page || map ? { page, map } satisfies News : undefined } satisfies BareMessage);
};
answerFrames(new BareSelection(new FlatBodies(wake, () => crew.maker()), new FlatThings(jobs, () => wake())), { crew });
