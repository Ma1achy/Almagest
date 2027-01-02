import { scale, sub, len } from '../../../core/math/vec';
import { parsecM } from '../../../core/physics/constants';
import { move, type FramePosition } from '../../../core/physics/frames/coordinates';
import { defaultContactOcclusion, type ContactOcclusionFace } from '../../../makers/shared/light/sources';
import type { Cast, CastAsk, Hit } from '../solid/contact';

type Obstruction = Pick<Hit, 'state' | 'what'> | Pick<Exclude<Cast, Hit>, 'state'>;

export function contactShade(contact: { cast(ask: CastAsk): Obstruction }, eye: FramePosition, reachM: number, beyond: ContactOcclusionFace = defaultContactOcclusion): ContactOcclusionFace {
  return {
    visibility(query) {
      const way = sub(query.sourcePositionM, query.observerPositionM);
      const distanceM = len(way);
      const from = query.offsetFromEyeM ? move(eye, scale(query.offsetFromEyeM, 1 / (parsecM * eye.frame.unitPc))) : eye;
      const wayM = distanceM > reachM ? scale(way, reachM / distanceM) : way;
      const cast = contact.cast({ moment: query.moment, from, wayM });
      const far = beyond.visibility(query);
      if (cast.state === 'free') return far;
      if (cast.state === 'hit') return { ...far, visibleShare: 0, hiddenBehind: cast.what };
      return { ...far, incomplete: cast.state };
    },
  };
}
