import type { SoundEventKind } from '../events';
import type { Making } from '../making';
import { samePower } from '../wave/medium';
import { joulesPerPa2S, powerInW } from '../wave/power';
import { heardEvents } from '../schedule';
import { drawFour } from '../time';

export const PULSE_LENGTHS = 10;
// source: the integral of ((1 - u) exp(-u))^2 from 0 on is 1 / 4: a Friedlander push of length T and peak 1 has T / 4.
export const PUSH_SQUARE = 0.25;
// source: Friedlander 1946, Proc. R. Soc. A 186, 322: (1 - t / T) exp(-t / T) behind a front.
export function blast(sinceS: number, pushS: number, riseS: number): number {
  const u = sinceS / pushS, rise = sinceS < riseS ? 0.5 - 0.5 * Math.cos(Math.PI * sinceS / riseS) : 1;
  return rise * (1 - u) * Math.exp(-u);
}

export function renderCrackle(m: Making, kind: SoundEventKind): void {
  const { pushS = 0.001, riseS = 1e-4, loudPa = 0, outwardShare = 0.7 } = m.numbers, longest = 2 * pushS;
  const inW = powerInW(m.numbers), eachJ = inW === undefined ? undefined : (m.numbers.soundShare ?? 0) * inW / (m.numbers.rateHz ?? 1);
  for (const { event, startsAt } of heardEvents(m, kind, PULSE_LENGTHS * longest)) {
    const [length, side] = drawFour(event.seed, 'sound.crackle', 0n), push = pushS * (0.5 + 1.5 * length);
    const peak = eachJ === undefined ? loudPa * samePower(m.medium) : Math.sqrt(eachJ / (joulesPerPa2S(m.medium) * push * PUSH_SQUARE)), loud = (side < outwardShare ? 1 : -1) * peak * Math.sqrt(event.energyOverMean);
    const from = Math.max(0, startsAt), to = Math.min(m.out.length, startsAt + Math.floor(PULSE_LENGTHS * push * m.sampleRateHz));
    for (let i = from; i < to; i++) m.out[i]! += loud * blast((i - startsAt) / m.sampleRateHz, push, Math.min(riseS, 0.35 * push));
  }
}
