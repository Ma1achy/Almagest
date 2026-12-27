import { describe, expect, it } from 'vitest';
import { filmMoment, fromUnixMs, moment, phase, rate, read, SECOND, seconds, steps, tick, tickPart, toUnixMs, turns, UniverseClock, window, words, written, YEAR_S, ZERO_UNIX_MS } from '../../../../src/universe/time/clock';

/** Near now, a billion years back and a billion ahead; off the round seconds. */
const MOMENTS = [0.37, -1e9 * YEAR_S - 12345.678, 1e9 * YEAR_S + 98765.4321].map(steps);
const FAR = steps(13.787e9 * YEAR_S);
describe('the clock', () => {
  it('starts with 2026 and agrees with the calendar both ways', () => {
    expect(fromUnixMs(ZERO_UNIX_MS)).toBe(0n);
    for (const d of ['2026-12-24T03:34:05.678Z', '1969-07-20T20:17:40.001Z', '2999-01-01T00:00:00.999Z']) expect(new Date(toUnixMs(fromUnixMs(Date.parse(d)))).toISOString()).toBe(d);
  });
  it('keeps a step of a quarter nanosecond at the start of the universe and 292 billion years off, and refuses more', () => {
    for (const t of [-FAR, FAR, moment((1n << 95n) - 1n), moment(-(1n << 95n))]) expect(read(written(t))).toBe(t);
    expect(-FAR + 1n - -FAR).toBe(1n);
    expect(() => moment(1n << 95n)).toThrow(RangeError);
    expect(() => steps(NaN)).toThrow(RangeError); expect(() => read('1e3')).toThrow(RangeError);
  });
  it('splits into the ticks of orbits', () => {
    for (const t of [...MOMENTS, -1n, 0n, FAR]) { expect((tick(t) << 28n) + BigInt(tickPart(t) * 2 ** 28)).toBe(t); expect(tickPart(t)).toBeLessThan(1); }
    expect(tick(SECOND)).toBe(16n);
  });
  it('gives a phase that is exact after any time, forwards and backwards', () => {
    const day = 86400, r = rate(day);
    for (const n of [0n, 5n, -3n, 5_000_000_000_000n, -5_000_000_000_000n]) for (const part of [0, 0.25, 0.75]) {
      const t = (n * BigInt(day)) * SECOND + steps(part * day), p = phase(t, r);
      // Whole days are whole turns, to a hair on either side.
      expect(Math.min(Math.abs(p - part), 1 - Math.abs(p - part))).toBeLessThan(1e-13);
    }
    // A pulsar of 1.4 ms at the start of the universe still moves on by one step's share.
    const fast = rate(0.0013959);
    expect(phase(-FAR + 1n, fast) - phase(-FAR, fast)).toBeCloseTo(2 ** -32 / 0.0013959, 12);
    expect(phase(steps(0.3 * day), rate(-day))).toBeCloseTo(0.7, 9);
    expect(phase(FAR, rate(Infinity))).toBe(0); expect(turns(steps(2.5 * day), r)).toBe(2n); expect(turns(steps(-0.5 * day), r)).toBe(-1n);
    expect(() => rate(0)).toThrow(RangeError);
  });
  it('cuts time into windows that join without a gap', () => {
    const length = steps(8.3), offset = steps(1.1);
    for (const t of [...MOMENTS, 0n, -1n, FAR]) {
      const w = window(t, length, offset), first = offset + w.number * length;
      expect(first <= t && t < first + length).toBe(true); expect(w.share).toBeGreaterThanOrEqual(0); expect(w.share).toBeLessThan(1);
      expect(window(first, length, offset)).toEqual({ number: w.number, share: 0 });
      expect(window(first - 1n, length, offset).number).toBe(w.number - 1n);
    }
    expect(words(-1n)).toEqual([0xffffffff, 0xffffffff]); expect(words((5n << 32n) + 7n)).toEqual([7, 5]);
  });
  it('counts a film by its frames: the last is where it should be, to the step', () => {
    expect(filmMoment(3n, 24 * 3600, 1 / 24) - 3n).toBeGreaterThan(3600n * SECOND - 24n * 3600n); expect(filmMoment(0n, 1000, 0.5)).toBe(500n * SECOND);
    const c = new UniverseClock(5n); c.pass(0.5, 4); c.pass(0.5, -4); expect(c.now).toBe(5n); expect(seconds(3n * SECOND)).toBe(3);
  });
});
