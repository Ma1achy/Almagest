import { succeeded } from '../../core/result';
import type { Face } from '../../universe/address/faces';
import { seenAt } from '../../universe/ages/seen';
import type { OneClock } from '../../universe/time/gives';
import type { WebRequest } from '../../universe/web/gives';
import { galaxyPlace, observation, outsideTime } from './observation';

export function clockFace(request: WebRequest): Face<OneClock> {
  const observe = observation(request);
  return {
    async of(asked) {
      const found = observe(asked);
      if (!found.ok) return found;
      const { sky, now, eye } = found.value;
      return succeeded({
        mode: eye.mode,
        seen(address: string) {
          const target = galaxyPlace(sky, address, now.eta);
          if (!target.ok) return target;
          const time = seenAt(target.value, eye);
          return time.ok ? time : outsideTime(time.error);
        },
      });
    },
  };
}
