import { expect, it } from 'vitest';
import { SECOND, type Moment } from '../../../../src/universe/time/clock';
import type { MindRegion, ScheduledMeeting } from '../../../../src/makers/minds';
import { openPlace, plainPlace } from './plain-place';

function meetingsOf(region: MindRegion, years: readonly bigint[]) { return years.flatMap(y => region.yearBook(y).meetings); }
const kinds = ['hunt', 'mating', 'quarrel', 'market'] as const;

it.each([86400, 88775.244, 53123.7])('has both sides at every meeting, on a world with a day of %d s, now and a thousand years on', daySeconds => {
  const options = { peoples: true, faces: plainPlace({ daySeconds }) }, book = openPlace(options), a = openPlace(options), b = openPlace(options);
  const all = meetingsOf(book, [0n, 1n, 1000n, -40n]);
  for (const kind of kinds) expect(all.some(m => m.kind === kind), kind).toBe(true);
  const some = all.filter((_, n) => n % 24 === 0), missed = some.filter(m => {
    const [one, other] = [a.beingAt(m.sideA.beingId, m.start)?.meeting, b.beingAt(m.sideB.beingId, m.start)?.meeting];
    return one?.meetingId !== m.id || other?.meetingId !== m.id || one.decisionAt !== other.decisionAt || one.outcome !== other.outcome;
  });
  expect(some.length).toBeGreaterThan(10);
  expect(missed.map(m => m.id)).toEqual([]);
}, 120_000);

it('brings hunter and prey to one spot at the moment both name, and ends the prey there', () => {
  const region = openPlace(), caught = meetingsOf(region, [1n, 2n, 3n]).filter(m => m.outcome === 'caught').slice(0, 6);
  expect(caught.length).toBeGreaterThan(2);
  for (const m of caught) {
    const { decisionAt, asPlanned } = region.solveScheduledMeeting(m), hunter = region.beingAt(m.sideA.beingId, decisionAt)!, prey = region.beingAt(m.sideB.beingId, decisionAt)!;
    expect(asPlanned).toBe(true);
    expect(Math.hypot(hunter.positionM[0] - prey.positionM[0], hunter.positionM[1] - prey.positionM[1])).toBeLessThan(3);
    expect(region.beingAt(m.sideB.beingId, decisionAt + 1n)).toBeNull();
  }
}, 60_000);

/** Fastest any member of the group goes between two looks a quarter of a second apart, over its own best. */
function fastest(region: MindRegion, speciesId: string, group: number, from: Moment, until: Moment, step = SECOND / 4n) {
  let most = 0, before = new Map<string, readonly number[]>();
  for (let t = from; t <= until; t += step) {
    const now = new Map(region.groupAt(speciesId, group, t).members.map(m => [m.id.key, m.positionM]));
    for (const [key, p] of now) {
      const q = before.get(key);
      if (q) most = Math.max(most, Math.hypot(p[0] - q[0]!, p[1] - q[1]!) * Number(SECOND) / Number(step));
    }
    before = now;
  }
  return most / region.recordsById.get(speciesId)!.body.topSpeedMps;
}

it('never moves anybody faster than its kind can go, through meetings and over the edges of a day\'s parts', () => {
  const region = openPlace({ peoples: true }), book = region.yearBook(2n), { grid } = region.world, sides: [string, ScheduledMeeting, number][] = [];
  for (const kind of kinds) for (const m of book.meetings.filter(x => x.kind === kind).slice(0, 2))
    for (const s of [m.sideA, m.sideB]) sides.push([s.speciesId, m, s.groupIndex]);
  const over: string[] = [];
  const note = (what: string, ratio: number) => { if (ratio > 1.15) over.push(`${what}: ${ratio.toFixed(2)} of its best`); };
  for (const [species, m, group] of sides) {
    note(`${m.id} ${species} begins`, fastest(region, species, group, m.start - 3n * SECOND, m.start + 20n * SECOND));
    note(`${m.id} ${species} ends`, fastest(region, species, group, m.end - 5n * SECOND, m.end + 20n * SECOND));
    const parts = region.recordsById.get(species)!.cycle.windowsPerDay, next = grid.windowStart(grid.windowOf(m.start, parts) + 1n, parts);
    note(`${m.id} ${species} next part`, fastest(region, species, group, next - 9n * SECOND, next + 20n * SECOND));
  }
  expect(over).toEqual([]);
}, 170_000);
