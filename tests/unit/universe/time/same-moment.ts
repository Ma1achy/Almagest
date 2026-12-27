// The test of docs/clock.md, section 7, for the parts of a kind that the processor makes: its records at a moment are the same
// bits whether that moment was waited for, jumped to, reached backwards or in uneven steps, on a fresh page or a used one.
import { expect } from 'vitest';
import { filmMoment, steps, YEAR_S, type Moment } from '../../../../src/universe/time/clock';

/** One page of a kind: asked for a moment, it gives everything that exists then. It may keep what it likes from before. */
export interface Page { at(t: Moment): unknown }
/** Near now, a billion years back and a billion ahead; off the round seconds. */
export const MOMENTS: Moment[] = [0.37, -1e9 * YEAR_S - 12345.678, 1e9 * YEAR_S + 98765.4321].map(steps);

const plain = (x: unknown) => JSON.stringify(x, (_, v) => typeof v === 'bigint' ? `${v}n` : ArrayBuffer.isView(v) ? Array.from(v as Float64Array) : typeof v === 'number' && !Number.isFinite(v) ? `${v}` : Object.is(v, -0) ? '-0' : v);
/** frameS: world seconds that pass in a frame while this kind is watched. */
export function sameMoment(open: () => Page, frameS: number, frames = 600, moments = MOMENTS) {
  for (const t of moments) {
    const jump = (from: Moment[]) => { const p = open(); for (const f of from) p.at(f); return plain(p.at(t)); };
    const start = filmMoment(t, -frames, frameS), end = filmMoment(t, frames, frameS), fresh = jump([]);
    let seed = 7, at = start;
    const uneven: Moment[] = [];
    for (let i = 0; i < frames && at < t; i++) {
      seed = Math.imul(seed ^ seed >>> 15, 0x2c1b3c6d) + 0x9e3779b9 >>> 0;
      uneven.push(at); if (i === frames >> 1) uneven.push(at, at);
      at += steps(frameS * 4 * seed / 2 ** 32);
    }
    expect(jump(Array.from({ length: frames }, (_, i) => filmMoment(start, i, frameS))), `waited for ${t}`).toBe(fresh);
    expect(jump([t + steps(1e6 * YEAR_S)]), `jumped to ${t}`).toBe(fresh);
    expect(jump(Array.from({ length: frames }, (_, i) => filmMoment(end, -i, frameS))), `backwards to ${t}`).toBe(fresh);
    expect(jump(uneven), `uneven steps to ${t}`).toBe(fresh);
  }
}
