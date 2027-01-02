import { draw } from '../../../core/random/chain';
import { stream } from '../../../core/stream';
import { window, words, type Moment } from '../../time/clock';

const DRAW_COUNT = 0x1_0000_0000;
const PATTERN_COUNT = 0x1_0000;

function eventKey(number: bigint): [index: number, upper: number] {
  const [low, high] = words(number);
  const index = low | 0;
  return [index, (high ^ (index >> 31)) >>> 0];
}

export function eventDraw(seed: number, use: string, number: bigint): number {
  const [index, upper] = eventKey(number);
  return draw(upper ? stream(seed, 'star-event.window', upper) : seed, use, index);
}

export function eventPatternSeed(seed: number, use: string, number: bigint): number {
  const [index, upper] = eventKey(number);
  return upper ? Math.floor(PATTERN_COUNT * eventDraw(seed, use, number)) : (index >>> 0) % PATTERN_COUNT;
}

export function eventMoment(seed: number, use: string, number: bigint, span: Moment): Moment {
  const offset = BigInt(eventDraw(seed, use, number) * DRAW_COUNT) * span;
  return number * span + (offset >> 32n);
}

export function lastWindowEvent(seed: number, use: string, span: Moment, time: Moment) {
  const { number } = window(time, span);
  const at = eventMoment(seed, use, number, span);
  return at <= time ? { number, at } : { number: number - 1n, at: eventMoment(seed, use, number - 1n, span) };
}
