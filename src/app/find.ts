import { addressed } from '../names';
import { seedOf } from '../core/random/universe';
import { unusable } from '../session/agent-tools/answer';
import { addressOfVisit, placeOfVisit } from '../session/inquiry/visit-address';
import type { BareSession } from '../session';
import type { Digicam } from '../ui/camera/digicam';
import { FindMarks } from '../ui/search/marks';
import { searchRows } from '../ui/search/rows';
import { commonIn } from '../universe/common';
import type { FindPage } from '../search/find/verb';
import type { Plug } from '../session/plug/contract';

const search: Plug = { id: 'find-page', name: 'Find', ticket: 'debug-hunt', reads: ['facts'] };

export function findOnPage(session: BareSession, canvas: HTMLCanvasElement, camera: Digicam) {
  const markers = new FindMarks(session, canvas);
  const ask = async (words: string, tags: string, nearby?: true, findStop?: AbortSignal, findProgress?: (page: FindPage) => void) => {
    const address = addressOfVisit(session);
    if (!address) return unusable('Wait for the first picture');
    const findEye = placeOfVisit(session), moment = session.clock.now;
    const obs = session.travel?.obs ?? session.obs;
    const [{ findPlaces }, { take }] = await Promise.all([import('../search/find/verb'), session.faces()]);
    const named = addressed(words.trim());
    if (named.ok) session.expect([named.value]);
    const found = await findPlaces({ args: [words], flags: { tags, ...nearby && { nearby: 'true' } }, address, moment,
      seed: seedOf(obs), how: commonIn(obs), take: take(search), findEye, findStop, findProgress });
    if (found.ok) session.expect(found.value.matches.map(({ address }) => address));
    return found;
  };
  camera.find = searchRows({
    ask, stream: ask,
    mark: marks => markers.mark(marks),
    over: address => markers.hover.over(address),
    changed: () => camera.touch(),
  });
  return markers;
}
