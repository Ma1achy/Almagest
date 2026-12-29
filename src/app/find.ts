import { seedOf } from '../core/random/universe';
import { unusable } from '../session/agent-tools/answer';
import { addressOfVisit } from '../session/inquiry/visit-address';
import type { BareSession } from '../session';
import type { Digicam } from '../ui/camera/digicam';
import { FindMarks } from '../ui/search/marks';
import { searchRows } from '../ui/search/rows';
import { commonIn } from '../universe/common';
import type { Plug } from '../session/plug/contract';

const search: Plug = { id: 'find-page', name: 'Find', ticket: 'debug-hunt', reads: ['facts'] };

export function findOnPage(session: BareSession, canvas: HTMLCanvasElement, camera: Digicam) {
  const markers = new FindMarks(session, canvas);
  camera.find = searchRows({
    async ask(words, tags, nearby) {
      const address = addressOfVisit(session);
      if (!address) return unusable('Wait for the first picture');
      const [{ findPlaces }, { take }] = await Promise.all([import('../search/find/verb'), session.faces()]);
      const obs = session.travel?.obs ?? session.obs;
      return findPlaces({ args: [words], flags: { tags, ...nearby && { nearby: 'true' } }, address, moment: session.clock.now,
        seed: seedOf(obs), how: commonIn(obs), take: take(search) });
    },
    mark: marks => markers.mark(marks),
    changed: () => camera.touch(),
  });
  return markers;
}
