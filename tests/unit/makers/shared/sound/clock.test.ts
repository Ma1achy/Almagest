import { describe, expect, it } from 'vitest';
import { listed } from '../../../../../src/makers/shared/sound/events';
import { SOUND_RECORDS } from '../../../../../src/makers/shared/sound/records/catalogue';
import { momentOf, sampleAt } from '../../../../../src/makers/shared/sound/time';
import { filmMoment, SECOND, steps, type Moment } from '../../../../../src/universe/time/clock';
import { heard, RATE } from '../../../engine/sound/ask';

const same = (a: Float32Array, b: Float32Array, what: string) => { expect(a.findIndex((x, i) => !Object.is(x, b[i])), what).toBe(-1); };
const later = (start: Moment, samples: number) => momentOf(sampleAt(start, RATE) + BigInt(samples), RATE);

describe('any piece alone is the piece of the whole', () => {
  it.each([...SOUND_RECORDS.keys()])('%s', id => {
    const start = steps(4.2), whole = heard(id, { start, count: 9000 });
    expect(whole.every(Number.isFinite)).toBe(true);
    for (const [from, count] of [[7000, 2000], [0, 513], [513, 6100]] as const) same(heard(id, { start: later(start, from), count }), whole.subarray(from, from + count), `${from}`);
  });
  it('with steps given by the world too', () => {
    const events = listed([0.02, 0.09, 0.3].map((t, seed) => ({ at: steps(t), kind: 'step' as const, energyOverMean: 1, seed })));
    const whole = heard('footstep', { count: 24000, events }); same(heard('footstep', { count: 9000, start: later(0n, 9000), events }), whole.subarray(9000, 18000), 'given');
  });
  it('at 30 and 240 pictures a second, last first', () => {
    const start = SECOND * 123456n, whole = heard('animal-call', { start, count: 9600 });
    for (const rate of [30, 240]) { const size = RATE / rate, out = new Float32Array(9600); for (let f = 9600 / size - 1; f >= 0; f--) out.set(heard('animal-call', { start: filmMoment(start, f, 1 / rate), count: size }), f * size); same(out, whole, `${rate}`); }
  });
  it('ten thousand million seconds off, both ways', () => {
    for (const at of [SECOND * 10_000_000_000n, SECOND * -5_000_000_000n]) for (const id of ['ship-hull', 'wind-leaves', 'rain-water']) { const whole = heard(id, { start: at, count: 4096 }); expect(whole.some(x => x !== 0)).toBe(true); same(heard(id, { start: later(at, 1500), count: 700 }), whole.subarray(1500, 2200), id); }
  });
});

it('two walkers of one kind do not keep step', () => {
  const loudest = (seed: number) => { const x = heard('footstep-boards', { seed, count: 26000 }); let at = 0; x.forEach((v, i) => { if (Math.abs(v) > Math.abs(x[at]!)) at = i; }); return at; };
  expect(new Set([1, 2, 3, 4, 5, 6].map(s => Math.round(loudest(s) / 500))).size).toBeGreaterThan(3);
});
