import { expect, it } from 'vitest';
import { galaxy, haloPath, growthSpeed, arrivals, arrivalAt } from '../../src/universe/census/galaxy';
import { recall } from '../../src/universe/census/formation';
import { family, memberAt, momentAt, T_NOW } from '../../src/universe/members';
import { commonIn, galaxiesOf, type GalaxyCauses } from '../../src/universe/common';
import { openCatalogue, NOW } from '../../src/universe/catalogue';
import { universeWish } from '../../src/session/universe-wish';
import { drawnParams } from '../../src/makers/galaxy/census-drawn';

const names = Array.from({ length: 80 }, (_, lo) => ({ hi: 1, lo }));
const path = (how: GalaxyCauses, n = names[0]!) => haloPath(1e12, 0, growthSpeed(n), galaxiesOf(commonIn(how)));
const census = (how: GalaxyCauses) => names.map(n => galaxy({ name: n, path: path(how, n), t: T_NOW }));
it('uses the same merger rate to grow history, place companions and find them again', () => {
  const n = names[0]!, now = momentAt(0);
  const count = (mergers: number) => names.reduce((sum, name) => sum + arrivals(name, path({ mergers }, name), T_NOW).length, 0);
  expect(count(0)).toBe(0);
  expect(count(2)).toBeGreaterThan(count(1));
  const p = path({ mergers: 2, gas: 1.5 }), group = family(n, p, now, 4e9);
  expect(group.length).toBeGreaterThan(1);
  for (const member of group) {
    expect(memberAt(n, p, member.slots, now)?.at).toEqual(member.at);
    expect(member.path.causes).toEqual(p.causes);
    if (member.from) expect(arrivalAt(member.slots.length === 1 ? n : memberAt(n, p, member.slots.slice(0, 1), now)!.name, member.into!, member.from.slot)).toEqual(member.from);
  }
  expect(census({ mergers: 0 }).every(g => !g.last && !g.next)).toBe(true);
  expect(census({ mergers: 2 }).some(g => g.last)).toBe(true);
});
it('changes the catalogue and the galaxy made from its record', () => {
  const ours = openCatalogue(), at = ours.search({ satellite: false, logStars: [9, 11], reach: 60 }, NOW.origin, 1)[0]!;
  const causes = { gas: 1.5, cooling: .5, mergers: 2 }, sky = openCatalogue({ causes });
  sky.load(ours.save());
  const one = ours.recordNow(at, NOW.etaNow).galaxy, two = sky.recordNow(at, NOW.etaNow).galaxy;
  expect(two).toMatchObject({ causes });
  expect(one).not.toHaveProperty('causes');
  expect(universeWish(causes)).not.toBe(universeWish({}));
  expect(universeWish({ planets: 0 })).toBe(universeWish({}));
  const before = census({ mergers: 0 }), after = census({ mergers: 0, gas: 1.5 });
  expect(after[0]!.hi / before[0]!.hi).toBeCloseTo(1.5, 12);
  expect(after[0]!.h2 / before[0]!.h2).toBeCloseTo(1.5, 12);
  expect(drawnParams(after[0]!).gasFraction).toBeGreaterThan(drawnParams(before[0]!).gasFraction!);
  const changed = census(causes)[0]!;
  expect(recall(changed).galaxy.lightAge).toBeCloseTo(changed.lightAge, 9);
});
it('a lower cooling limit leaves an older, redder population', () => {
  const sample = (cooling: number) => census({ cooling }).reduce((sum, g) => ({
    age: sum.age + g.lightAge, red: sum.red + g.light.r / g.light.g,
  }), { age: 0, red: 0 });
  const now = sample(1), old = sample(.25);
  expect(old.age).toBeGreaterThan(now.age);
  expect(old.red).toBeGreaterThan(now.red);
});
