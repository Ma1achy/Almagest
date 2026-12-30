import { succeeded } from '../../../core/result';
import { firstGroundMatch } from '../../../universe/address/ground-search';
import type { FindRequest } from '../../../universe/address/find';
import { coverAtSpot, readHabitatFromFaces } from './habitat';

export function findReef(ask: FindRequest) {
  return ask.systems(candidate => {
    if (candidate.body.make !== 'sea') return succeeded([]);
    return firstGroundMatch(candidate, async spot => {
      const read = await readHabitatFromFaces(ask.take, candidate, spot, ask.seed, ask.how);
      if (!read.ok) {
        if (read.error.kind === 'nothing-there') return succeeded(undefined);
        return read;
      }
      const cover = coverAtSpot(read.value);
      if (!(cover.coralCover > 0)) return succeeded(undefined);
      return succeeded({
        radiusM: cover.roughnessM, cover: cover.coralCover,
        why: `${cover.community}, coral cover ${(100 * cover.coralCover).toPrecision(3)}%.`,
      });
    });
  });
}
