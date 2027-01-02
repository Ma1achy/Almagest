import { seconds, steps, type Moment } from '../../../universe/time/clock';
import { FLASH } from './flash';
import { succeeded, type Result } from '../../../core/result';
import type { LightFault } from '../../../core/physics/light/spectrum/fault';
import type { PlaceKey } from '../../../universe/address/place-key';
import type { CandidateLightSource, DatedLight } from '../../../makers/shared/light/sources/records';
import type { GivesReading } from '../../../makers/shared/light/reading';
import type { Vec3 } from '../../../makers/shared/light/records';
import { carriedLampGives } from './photometry';

export function carriedSource(address: PlaceKey, positionAt: CandidateLightSource['positionAt'], beamAxis: Vec3,
  lamp: Parameters<typeof carriedLampGives>[0] | { flashPeak: Moment }, dated?: DatedLight): CandidateLightSource {
  if ('flashPeak' in lamp) {
    // source: The integral of the triangular datedShare pulse is its half-duration.
    const peak = lamp.flashPeak, half = steps(FLASH.seconds / 2);
    return carriedSource(address, positionAt, beamAxis, { flashShutterS: seconds(half) },
      { start: peak - half, peak, end: peak + half });
  }
  return { id: address, address, positionAt, beamAxis, dated,
    emission(moment, band): Result<GivesReading, LightFault> {
      const reading = carriedLampGives(lamp, moment, band);
      return reading.ok ? succeeded({ ...reading.value, address }) : reading;
    },
  };
}
