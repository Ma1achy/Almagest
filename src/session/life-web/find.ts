import { succeeded } from '../../core/result';
import { firstGroundMatch } from '../../universe/address/ground-search';
import type { FindRequest } from '../../universe/address/find';

export function findForest(ask: FindRequest) {
  return ask.systems(async candidate => {
    const { body } = candidate;
    if (body.make !== 'sea' && body.make !== 'rock') return succeeded([]);
    const life = await ask.at('life', candidate);
    if (!life.ok) return life;
    return firstGroundMatch(candidate, spot => {
      const read = life.value.web(spot);
      if (!read.ok) return read;
      const { cover, stage } = read.value;
      if ((stage !== 'forest' && stage !== 'complex') || !(cover.heightM > 0 && cover.share > 0)) return succeeded(undefined);
      return succeeded({
        radiusM: cover.heightM, cover: cover.share, stage,
        why: `Canopy ${cover.heightM.toPrecision(3)} m high covers ${(100 * cover.share).toPrecision(3)}% of this sample.`,
      });
    });
  });
}
