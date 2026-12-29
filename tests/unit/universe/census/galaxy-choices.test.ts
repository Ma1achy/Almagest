import { valueOf } from '../../names/value';
import { expect, it } from 'vitest';
import { galaxy, haloPath, growthSpeed, arrivals, arrivalAt } from '../../../../src/universe/census/galaxy';
import { family, memberAt, momentAt, T_NOW } from '../../../../src/universe/catalogue/members';
import { commonIn } from '../../../../src/universe/common';
import { galaxiesOf, type GalaxyCauses } from '../../../../src/universe/census/causes';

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
    expect(valueOf(memberAt(n, p, member.slots, now))?.at).toEqual(member.at);
    expect(member.path.causes).toEqual(p.causes);
    if (member.from) expect(arrivalAt(member.slots.length === 1 ? n : valueOf(memberAt(n, p, member.slots.slice(0, 1), now))!.name, member.into!, member.from.slot)).toEqual(member.from);
  }
  expect(census({ mergers: 0 }).every(g => !g.last && !g.next)).toBe(true);
  expect(census({ mergers: 2 }).some(g => g.last)).toBe(true);
});
it('a lower cooling limit leaves an older, redder population', () => {
  const sample = (cooling: number) => census({ cooling }).reduce((sum, g) => ({
    age: sum.age + g.lightAge, red: sum.red + g.light.r / g.light.g,
  }), { age: 0, red: 0 });
  const now = sample(1), old = sample(.25);
  expect(old.age).toBeGreaterThan(now.age);
  expect(old.red).toBeGreaterThan(now.red);
});
