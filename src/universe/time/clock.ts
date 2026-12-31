import * as det from '../../core/math/det';
import { broken, failed, succeeded, type Result } from '../../core/result';
export type Moment = bigint;

const PART = 32;
export const SECOND: Moment = 1n << 32n;
export const ZERO_UNIX_MS = Date.UTC(2026, 0, 1);
// source: IAU Julian year of 365.25 days of 86,400 SI seconds.
export const YEAR_S = 31557600;
// source: IAU Julian year of 365.25 days of 86,400 SI seconds.
export const YEAR_STEPS = BigInt(YEAR_S) * SECOND;
const MOST = (1n << 95n) - 1n;

export function moment(steps: bigint): Moment {
  if (steps > MOST || steps < -MOST - 1n) broken('A moment outside the 96 bits of the clock', RangeError);
  return steps;
}
function whole(x: number): [m: bigint, e: number] {
  if (!Number.isFinite(x)) broken(`Not a time: ${x}`, RangeError);
  let e = 0;
  while (!Number.isInteger(x)) { x *= 2; e--; }
  return [BigInt(x), e];
}
const shifted = (m: bigint, by: number) => by >= 0 ? m << BigInt(by) : m >> BigInt(-by);
const floorDiv = (a: bigint, b: bigint) => { const q = a / b; return a < 0n && q * b !== a ? q - 1n : q; };

export function steps(seconds: number): bigint { const [m, e] = whole(seconds); return shifted(m, e + PART); }
export const nearestSteps = (lengthS: number): bigint => rounded(scaled(lengthS, 1));
export const seconds = (length: bigint) => Number(length) / det.two(PART);

export const fromUnixMs = (ms: number): Moment => moment(floorDiv(steps(ms - ZERO_UNIX_MS), 1000n));
export const toUnixMs = (t: Moment) => Number((t * 1000n + (SECOND >> 1n)) >> 32n) + ZERO_UNIX_MS;

export const tick = (t: Moment) => t >> 28n;
export const tickPart = (t: Moment) => Number(t & 0xfffffffn) / det.two(28);

export type Rate = bigint;
const TURN = 160, MASK = (1n << 160n) - 1n;
const RATES_HELD = 4096;
const rates = new Map<number, Rate>();
export function rate(periodS: number): Rate {
  const held = rates.get(periodS);
  if (held !== undefined) return held;
  const made = rateOf(periodS);
  if (rates.size >= RATES_HELD) rates.clear();
  rates.set(periodS, made);
  return made;
}
function rateOf(periodS: number): Rate {
  if (periodS === Infinity) return 0n;
  const [m, e] = whole(Math.abs(periodS));
  if (m === 0n) broken('A period of nothing', RangeError);
  const r = shifted(1n, TURN - PART - e) / m;
  return periodS < 0 ? -r : r;
}
export const phase = (t: Moment, r: Rate) => Number(((t * r) & MASK) >> 107n) / det.two(53);
export const turns = (t: Moment, r: Rate): bigint => (t * r) >> 160n;

export interface Window { number: bigint; share: number }
export function window(t: Moment, length: bigint, offset: bigint = 0n): Window {
  if (length <= 0n) broken('A window without a length', RangeError);
  const number = floorDiv(t - offset, length), rest = t - offset - number * length;
  return { number, share: Number((rest << 53n) / length) / det.two(53) };
}
export const words = (n: bigint): [low: number, high: number] => [Number(BigInt.asUintN(32, n)), Number(BigInt.asUintN(32, n >> 32n))];

export function filmMoment(start: Moment, n: number, secondsAFrame: number, pace = 1): Moment {
  if (!Number.isSafeInteger(n)) broken('A frame needs a whole number', RangeError);
  return moment(start + rounded(scaled(n * secondsAFrame, pace)));
}

export const written = (t: Moment) => String(t);
export function read(text: string): Result<Moment, { kind: 'time'; ticks: string; message: string }> {
  if (!validMoment(text)) return failed({ kind: 'time', ticks: text, message: 'Choose a time on the universe clock' });
  return succeeded(BigInt(text));
}

export function validMoment(text: unknown): text is string {
  if (typeof text !== 'string' || !/^-?\d{1,30}$/.test(text)) return false;
  const value = BigInt(text);
  return value >= -MOST - 1n && value <= MOST;
}

export class UniverseClock {
  get seconds() { return seconds(this.now); }
  private current: Moment;
  private pace = 0;
  private elapsed = 0;
  private correction = 0;
  private base: bigint;
  constructor(now: Moment = 0n) { this.current = moment(now); this.base = now << FRACTION; }
  get now() { return this.current; }
  set now(t: Moment) {
    this.current = moment(t);
    this.base = t << FRACTION;
    this.elapsed = this.correction = 0;
  }
  pass(realS: number, pace: number) {
    if (realS === 0 || pace === 0) return;
    const changed = pace !== this.pace;
    let base = changed ? this.base + scaled(this.elapsed, this.pace) : this.base;
    const wholeS = Math.trunc(realS);
    if (wholeS) base += scaled(wholeS, pace);
    // source: Kahan compensated summation of the real seconds before multiplying by the playback rate.
    const from = changed ? 0 : this.elapsed, add = realS - wholeS - (changed ? 0 : this.correction);
    const elapsed = from + add;
    const total = base + scaled(elapsed, pace);
    this.current = moment(rounded(total));
    this.correction = (elapsed - from) - add;
    this.elapsed = elapsed;
    this.pace = pace;
    this.base = base;
  }
}

// source: IEEE 754 binary64, two factors with minimum exponent −1074, in units of 2^-32 s.
const FRACTION = BigInt(2 * 1074 - PART);
function scaled(realS: number, pace: number) {
  const [a, i] = whole(realS), [b, j] = whole(pace);
  return shifted(a * b, i + j + PART + Number(FRACTION));
}
function rounded(n: bigint) {
  return (n + (1n << (FRACTION - 1n))) >> FRACTION;
}
