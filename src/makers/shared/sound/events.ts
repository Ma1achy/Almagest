import { stream } from '../../../core/stream';
import type { Moment } from '../../../universe/time/clock';
import { drawFour, floorDiv, momentOf, sampleAt, samplesIn } from './time';

export type SoundEventKind = 'strike' | 'step' | 'burst' | 'call' | 'touchdown';
export interface SoundEvent {
  readonly at: Moment;
  readonly kind: SoundEventKind;
  readonly energyOverMean: number;
  readonly seed: number;
}
export interface EventStream { readonly maxEnergyOverMean?: number; eventsIn(start: Moment, end: Moment): readonly SoundEvent[] }

export interface Beat { readonly periodS: number; readonly phase: number; readonly jitterShare: number }
const lowWord = (index: bigint): number => Number(BigInt.asIntN(32, index));

export function regular(kind: SoundEventKind, beat: Beat, seed: number, sampleRateHz: number): EventStream {
  const period = samplesIn(beat.periodS, sampleRateHz), length = Number(period), first = BigInt(Math.round(beat.phase * length));
  return {
    eventsIn(start, end) {
      const out: SoundEvent[] = [], from = floorDiv(sampleAt(start, sampleRateHz) - first, period) - 1n, to = floorDiv(sampleAt(end, sampleRateHz) - first, period) + 1n;
      for (let k = from; k <= to; k++) {
        const [u, v] = drawFour(seed, 'sound.regular', k), at = momentOf(k * period + first + BigInt(Math.round((u - 0.5) * beat.jitterShare * length)), sampleRateHz);
        if (at >= start && at <= end) out.push({ at, kind, energyOverMean: 0.85 + 0.3 * v, seed: stream(seed, 'sound.regular-event', lowWord(k)) });
      }
      return out;
    },
  };
}

const MOST_IN_A_CELL = 64;
export const MAX_SCATTER_ENERGY = 1.6;
// source: Knuth, The Art of Computer Programming 3.4.1, a Poisson count by inversion.
function poissonCount(mean: number, u: number): number {
  let count = 0, chance = Math.exp(-mean), below = chance;
  while (u > below && count < MOST_IN_A_CELL) { count++; chance *= mean / count; below += chance; }
  return count;
}
export function scattered(kind: SoundEventKind, rateHz: number, seed: number, sampleRateHz: number): EventStream {
  const cell = samplesIn(Math.min(0.25, 2 / rateHz), sampleRateHz), mean = rateHz * Number(cell) / sampleRateHz;
  return {
    eventsIn(start, end) {
      const out: SoundEvent[] = [], last = floorDiv(sampleAt(end, sampleRateHz), cell);
      for (let c = floorDiv(sampleAt(start, sampleRateHz), cell); c <= last; c++) {
        const own = stream(seed, 'sound.scattered-cell', lowWord(c)), many = poissonCount(mean, drawFour(seed, 'sound.scattered', c)[0]);
        for (let j = 0; j < many; j++) {
          const [u, v] = drawFour(seed, 'sound.scattered', c, j + 1), at = momentOf(c * cell + BigInt(Math.floor(u * Number(cell))), sampleRateHz);
          if (at >= start && at <= end) out.push({ at, kind, energyOverMean: 0.4 + (MAX_SCATTER_ENERGY - 0.4) * v, seed: stream(own, 'sound.scattered-event', j) });
        }
      }
      return out;
    },
  };
}

export const listed = (events: readonly SoundEvent[]): EventStream => ({ maxEnergyOverMean: events.reduce((peak, e) => Math.max(peak, e.energyOverMean), 0), eventsIn: (start, end) => events.filter(e => e.at >= start && e.at <= end) });
export const onlyOf = (kind: SoundEventKind, all: EventStream): EventStream => ({ maxEnergyOverMean: all.maxEnergyOverMean, eventsIn: (start, end) => all.eventsIn(start, end).filter(e => e.kind === kind) });
