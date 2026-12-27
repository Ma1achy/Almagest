import { positionAt, type FramePosition } from '../../core/camera/frames';
import { defaultContactOcclusion, type ContactOcclusionFace } from '../../makers/light/sources';
import type { Contact } from '../solid/contact';

export function contactShade(contact: Pick<Contact, 'cast'>, eye: FramePosition, reachM: number, beyond: ContactOcclusionFace = defaultContactOcclusion): ContactOcclusionFace {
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
