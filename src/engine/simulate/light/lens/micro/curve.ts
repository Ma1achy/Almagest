import { DAY } from '../../../../../universe/systems/record';
import { seconds, type Moment } from '../../../../../universe/time/clock';
import type { MicrolensEvent } from './gives';
import { evenDisc, passing } from './single';

export function lightCurve(event: MicrolensEvent, dates: readonly Moment[]) {
  return dates.map(moment => {
    const separation = passing(seconds(moment - event.peak), 0, event.impact, event.einsteinDays * DAY);
    return { moment, separationEinstein: separation, magnification: evenDisc(separation, event.sourceRadiusEinstein) };
  });
}
