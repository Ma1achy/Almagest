import { rememberStar, type StarNote } from '../../search/distance/notes';
import { work } from '../../engine/run/jobs/index';
import { FlatBodies } from '../bodies';
import { SIDE } from '../things/ground';
import { groundHeld, type News } from '../things/held-ground';
import { installJobPort } from './job-port';

async function groundCrew(wake: (news?: News) => void) {
  const { drawnMaker } = await import('../../kinds/land/planet/land/page/maker');
  return new FlatBodies((pages, map) => {
    if (pages) groundHeld.learn({ pages });
    wake(pages || map ? { pages, map } : undefined);
  }, () => drawnMaker(SIDE));
}

export function pageCrew(wake: (news?: News) => void) {
  installJobPort('frame worker');
  const jobs = work();
  return { jobs, ground: () => groundCrew(wake), opened: (star: StarNote) => rememberStar(star, jobs) };
}
