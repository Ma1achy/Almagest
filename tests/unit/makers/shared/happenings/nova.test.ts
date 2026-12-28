import { expect, it } from 'vitest';
import { HappeningCalendar } from '../../../../../src/makers/shared/happenings/calendar';
import { novae } from '../../../../../src/makers/shared/happenings/novae';
import { seconds, steps, YEAR_S } from '../../../../../src/universe/time/clock';
import { betweenNovaeS, lastNova, novaeBetween, novaShell } from '../../../../../src/universe/systems/stars/nova';
import { ownSeed, type StarSystem } from '../../../../../src/universe/systems/record';
import { SOL } from './earth';

const RATE = 6e15, YEAR = steps(YEAR_S), every = betweenNovaeS(RATE), span = steps(20 * every);
it('a nova has one date: the shell that is seen counts from the date that is told, at any moment', () => {
  const list = novaeBetween(RATE, 9, -span, span, 1000);
  expect(list.length).toBeGreaterThanOrEqual(39); expect(list.length).toBeLessThanOrEqual(41);
  let seen = 0;
  for (let t = -span + steps(3 * every), n = 0; t < span; t += span / 1500n, n++) {
    const last = list.filter(x => x.at <= t).at(-1)!, shell = novaShell(RATE, 9, [], t);
    expect(lastNova(RATE, 9, t)).toEqual(last);
    if (shell) { seen++; expect(shell.years).toBeCloseTo(seconds(t - last.at) / YEAR_S, 6); }
  }
  expect(seen).toBeGreaterThan(20);
});
it('the calendar tells the novae of a white dwarf that is fed', () => {
  const dwarf = { ...SOL, id: 'b', name: 'Dwarf', compact: { kind: 'white dwarf' } as never }, giver = { ...SOL, id: 'a', name: 'Giver', feeds: { to: 'b', rate: RATE } };
  const system: StarSystem = { spec: { seed: 1, mass: 1, age: 5, metals: 0 }, pairs: [], belts: [], bodies: [giver, dwarf] }, next = new HappeningCalendar([novae('sys', system)]).next(5n * YEAR, { kind: 'nova' });
  expect(next.ok && next.value.start).toBe(novaeBetween(RATE, ownSeed(system, dwarf), 5n * YEAR + 1n, span, 1)[0]!.at);
});
