import { expect, it } from 'vitest';
import { draw } from '../../../../../src/core/random/chain';
import { SECOND, steps, YEAR_S } from '../../../../../src/universe/time/clock';
import { burstAt, COMPACTS, FLARE_S, flareAt, slipAt } from '../../../../../src/universe/systems/stars/compact';
import { betweenNovaeS, novaShell, novaeBetween } from '../../../../../src/universe/systems/stars/nova';

const CLOCK_WRAP = 1n << 32n;
const CRUST = COMPACTS['neutron-star-crust'].compact;
const MAGNETAR = COMPACTS['magnetar-flare'].compact;

it('keeps a glitch cooling through a clock window and uses a new schedule far in the future', () => {
  const seed = 7;
  const length = steps(YEAR_S * (2 + 6 * draw(seed, 'compact.slips')));
  const boundary = 9n * length;
  const before = slipAt(CRUST, seed, 0.2, boundary - SECOND);
  expect(before).toBeGreaterThan(0.05);
  expect(slipAt(CRUST, seed, 0.2, boundary + SECOND)).toBeCloseTo(before, 5);
  expect(slipAt(CRUST, seed, 0.2, boundary - SECOND + CLOCK_WRAP * length)).not.toBeCloseTo(before, 5);
});

it('keeps the same flare cooling across its scheduling boundary', () => {
  const seed = 29575953;
  const length = steps(80 * YEAR_S);
  const before = flareAt(MAGNETAR, seed, length - SECOND)!;
  const after = flareAt(MAGNETAR, seed, length + SECOND)!;
  expect(before.age).toBeGreaterThan(0);
  expect(after.age - before.age).toBeCloseTo(2, 5);
  expect(after.core).toBeLessThan(before.core);
  expect(flareAt(MAGNETAR, seed, length + steps(FLARE_S))).toBeNull();
  expect(flareAt(MAGNETAR, seed, (CLOCK_WRAP + 1n) * length - SECOND)).not.toEqual(before);
});

it('does not repeat a feeding neutron star’s bursts on the low clock word', () => {
  const seed = 7;
  const spanS = 3600 * (3 + 5 * draw(seed, 'compact.bursts'));
  const time = steps(0.9 * draw(seed, 'compact.burst', 0) * spanS + 2);
  const burst = burstAt(seed, time);
  expect(burst).not.toBeNull();
  expect(burstAt(seed, time + CLOCK_WRAP * steps(spanS))).not.toEqual(burst);
});

it('gives a feeding dwarf new nova dates and shells beyond the low clock word', () => {
  const rateKgS = 1e15;
  const seed = 9;
  const length = steps(betweenNovaeS(rateKgS));
  const later = CLOCK_WRAP * length;
  const [first] = novaeBetween(rateKgS, seed, 0n, length, 1);
  const [next] = novaeBetween(rateKgS, seed, later, later + length, 1);
  expect(next!.at - later).not.toBe(first!.at);

  const shellAge = steps(20 * YEAR_S);
  const shell = novaShell(rateKgS, seed, [], first!.at + shellAge);
  const nextShell = novaShell(rateKgS, seed, [], next!.at + shellAge);
  expect(shell?.years).toBe(20);
  expect(shell?.seed).toBe(0);
  expect(nextShell?.years).toBe(20);
  expect(nextShell?.speed).not.toEqual(shell?.speed);
  expect(nextShell?.seed).not.toEqual(shell?.seed);
});
