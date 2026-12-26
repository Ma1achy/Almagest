/**
 * The universe's one time (docs/clock.md). A moment is a whole number of steps of 2^-32 s, at most 96 bits with its sign, counted
 * from 1 January 2026, 00:00 UTC. Everything seen is a function of it, so it never passes through a double: at the universe's
 * age a double moves in steps of 64 s. Things that repeat ask for their phase, things that live and die for their window.
 */
export type Moment = bigint;

const PART = 32;
/** Steps in a second. */
export const SECOND: Moment = 1n << 32n;
/** Zero of the clock, in the ordinary calendar's milliseconds. */
export const ZERO_UNIX_MS = Date.UTC(2026, 0, 1);
/** Seconds in a Julian year. */
export const YEAR_S = 31557600;
const MOST = (1n << 95n) - 1n;

/** Refuses a time more than 292 billion years off: 96 bits with the sign. */
export function moment(steps: bigint): Moment {
  if (steps > MOST || steps < -MOST - 1n) throw new RangeError('A moment outside the 96 bits of the clock');
  return steps;
}
/** A double as m x 2^e with a whole m: nothing is rounded. */
function whole(x: number): [m: bigint, e: number] {
  if (!Number.isFinite(x)) throw new RangeError(`Not a time: ${x}`);
  let e = 0;
  while (!Number.isInteger(x)) { x *= 2; e--; }
  return [BigInt(x), e];
}
const shifted = (m: bigint, by: number) => by >= 0 ? m << BigInt(by) : m >> BigInt(-by);
/** Division that rounds down on both sides of zero, for b above 0. */
const floorDiv = (a: bigint, b: bigint) => { const q = a / b; return a < 0n && q * b !== a ? q - 1n : q; };

/** Steps in a length of time given in seconds, rounded down to a step. */
export function steps(seconds: number): bigint { const [m, e] = whole(seconds); return shifted(m, e + PART); }
/** A length of time in seconds, for small lengths and for showing: a double. */
export const seconds = (length: bigint) => Number(length) / 2 ** PART;

export const fromUnixMs = (ms: number): Moment => moment(floorDiv(steps(ms - ZERO_UNIX_MS), 1000n));
export const toUnixMs = (t: Moment) => Number((t * 1000n + (SECOND >> 1n)) >> 32n) + ZERO_UNIX_MS;

/** The clock's unit for orbits, 1/16 s, and how far into it a moment lies (0 to under 1). */
export const tick = (t: Moment) => t >> 28n;
export const tickPart = (t: Moment) => Number(t & 0xfffffffn) / 2 ** 28;

/** Turns a step x 2^160: with that many bits a phase is good to 1e-19 of a turn over the whole range. */
export type Rate = bigint;
const TURN = 160, MASK = (1n << 160n) - 1n;
/** Rate of what comes round once in this many seconds; negative: the other way; Infinity: never. */
export function rate(periodS: number): Rate {
  if (periodS === Infinity) return 0n;
  const [m, e] = whole(Math.abs(periodS));
  if (m === 0n) throw new RangeError('A period of nothing');
  const r = shifted(1n, TURN - PART - e) / m;
  return periodS < 0 ? -r : r;
}
/** Share of a turn done at t, 0 to under 1: the same bits however t was reached. */
export const phase = (t: Moment, r: Rate) => Number(((t * r) & MASK) >> 107n) / 2 ** 53;
/** Whole turns done since the clock's zero. */
export const turns = (t: Moment, r: Rate): bigint => (t * r) >> 160n;

/** number: which window, counted through zero. share: how far into it, 0 to under 1. */
export interface Window { number: bigint; share: number }
/** Time cut into pieces of `length` steps; number 0 starts at `offset`. */
export function window(t: Moment, length: bigint, offset: bigint = 0n): Window {
  if (length <= 0n) throw new RangeError('A window without a length');
  const number = floorDiv(t - offset, length), rest = t - offset - number * length;
  return { number, share: Number((rest << 53n) / length) / 2 ** 53 };
}
/** A window's number as two words, for a seed. */
export const words = (n: bigint): [low: number, high: number] => [Number(BigInt.asUintN(32, n)), Number(BigInt.asUintN(32, n >> 32n))];

/** The moment of frame n of a film: from the frame's number, never by adding frames up. */
export function filmMoment(start: Moment, n: number, secondsAFrame: number, pace = 1): Moment {
  if (!Number.isSafeInteger(n)) throw new RangeError('A frame needs a whole number');
  return moment(start + rounded(scaled(n * secondsAFrame, pace)));
}

/** As text for a saved picture, and back. */
export const written = (t: Moment) => String(t);
export function read(text: string): Moment {
  if (!/^-?\d+$/.test(text)) throw new RangeError('Not a moment');
  return moment(BigInt(text));
}

export function validMoment(text: unknown): text is string {
  if (typeof text !== 'string' || !/^-?\d{1,30}$/.test(text)) return false;
  const value = BigInt(text);
  return value >= -MOST - 1n && value <= MOST;
}

/** Where the universe's time stands in a session. */
export class UniverseClock {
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
