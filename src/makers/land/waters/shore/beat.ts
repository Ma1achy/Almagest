import { phase, rate, steps, type Moment } from '../../../../universe/time/clock';
import type { ShoreMap } from './solve';

// source: OURS, the one seed of the waves of all shores, for their places already tell them apart
export const SHORE_SEED = 1;
// source: OURS, waves counted before the count begins anew, some days
const WAVES = 2 ** 15;

export function shoreBeat({ periodS, lateS }: Pick<ShoreMap, 'periodS' | 'lateS'>, now: Moment) {
  const beat = WAVES * phase(now, rate(periodS * WAVES)) - lateS / periodS, wave = Math.floor(beat);
  return { wave, share: beat - wave };
}
export const later = (now: Moment, seconds: number): Moment => seconds < 0 ? now - steps(-seconds) : now + steps(seconds);
