import { expect, it } from 'vitest';
import { bandsIn, bandWork, workAfter } from '../../../../../src/engine/render/light/band-clock.gpu';

const ROWS = 270, BAND = 8, ALL = Math.ceil(ROWS / BAND), AIM_MS = 20;

function flown(ms: (band: number) => number, work: (band: number) => number) {
  const each: number[] = [];
  for (let first = 0, room = 1, round = 0; round < 3;) {
    const sent = bandsIn(first, ALL, room, work);
    const took = Array.from({ length: sent.bands }, (_, i) => ms(first + i)).reduce((a, b) => a + b, 0);
    each.push(took);
    room = workAfter(sent.work, took, AIM_MS);
    first += sent.bands;
    if (first >= ALL) { first = 0; round++; }
  }
  return each;
}

it('never sends a stall of work when the empty sky ends and a dear star begins', () => {
  const star = { rowPx: 135, reachPx: 90 }, cost = (band: number) => bandWork((band + .5) * BAND, 480, [star]);
  const dear = (band: number) => .05 + 25 * Math.max(0, cost(band) - .02);
  expect(Math.max(...flown(dear, cost))).toBeLessThan(60);
  expect(Math.max(...flown(dear, () => 1)), 'the planted fault: every band counted alike').toBeGreaterThan(60);
});

it('fills the aim with cheap work', () => {
  const each = flown(() => 1.4, () => 1);
  expect(Math.max(...each)).toBeLessThanOrEqual(AIM_MS + 1);
  expect(each.length).toBeLessThan(14);
});
