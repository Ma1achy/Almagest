import { positionAt, type FramePosition } from '../../../core/physics/frames/coordinates';
import { defaultContactOcclusion, type ContactOcclusionFace } from '../../../makers/shared/emission-reflection/sources';
import type { Cast, CastAsk, Hit } from '../solid/contact';

type Obstruction = Pick<Hit, 'state' | 'what'> | Pick<Exclude<Cast, Hit>, 'state'>;

export function contactShade(contact: { cast(ask: CastAsk): Obstruction }, eye: FramePosition, reachM: number, beyond: ContactOcclusionFace = defaultContactOcclusion): ContactOcclusionFace {
  return {
    visibility(query) {
      const x = query.sourcePositionM[0] - query.observerPositionM[0], y = query.sourcePositionM[1] - query.observerPositionM[1], z = query.sourcePositionM[2] - query.observerPositionM[2];
      const distanceM = Math.sqrt(x * x + y * y + z * z), share = Math.min(1, reachM / distanceM);
      const cast = contact.cast({ moment: query.moment, from: positionAt(eye.frame, eye.offset), wayM: [x * share, y * share, z * share] });
      const far = beyond.visibility(query);
      return cast.state === 'hit' ? { ...far, visibleShare: 0, hiddenBehind: cast.what } : far;
    },
  };
}
