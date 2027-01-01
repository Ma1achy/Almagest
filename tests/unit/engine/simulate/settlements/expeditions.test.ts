import { expect, it } from 'vitest';
import { failed, succeeded } from '../../../../../src/core/result';
import { draw, childOf } from '../../../../../src/core/random/chain';
import type { StarNear, StarsNearAsk } from '../../../../../src/makers/cosmos/galaxy/subsystems/stars/gives';
import { deriveWorldPeople, expeditionSites, isWorldHabitableForPeople, momentAtElapsedYears, starFromPeoples, type Polity, type WorldPeopleRecord } from '../../../../../src/makers/built/settlements';
import { MOST_REACH_PC, nearExpeditions } from '../../../../../src/makers/built/settlements/people/polities';
import { mayRaisePeople, maySettle } from '../../../../../src/makers/built/settlements/people';
import { spaceDistance3Pc } from '../../../../../src/makers/built/settlements/units';
import { openCivilisations } from '../../../../../src/engine/simulate/settlements/civilisations';
import { galaxySeed, type StarPlace } from '../../../../../src/universe/address';
import type { PlaceAsked, Take } from '../../../../../src/universe/address/faces';
import { placeKey } from '../../../../../src/universe/address/place-key';
import { catalogueAddress } from '../../../../../src/universe/catalogue/address';
import { NONE } from '../../../../../src/universe/common';
import { valueOf } from '../../../names/value';
import { EARTH, WORLDS } from '../../../makers/built/settlements/civilisation-worlds';

const galaxy = '10/273/448/247/0', seed = 1, moment = 0n, STARS = 32, WORLD_SHARE = .2;
const seedOfGalaxy = galaxySeed(seed, valueOf(catalogueAddress(galaxy)));

it.each([.1, .5, 1])('finds the same people at 60 places with peoples at %f, whoever cannot matter left out', async peoples => {
  const how = { ...NONE, peoples }, count = { before: 0, after: 0, held: 0, sites: 0 };
  for (let k = 0; k < 60; k++) {
    const place: StarPlace = [8, k, 0, 0, 1], address = placeKey({ galaxy, star: place });
    const wanted = { address, place, atPc: [k * 300 - 9000, 2000 + 37 * k, 5 * k - 150] as [number, number, number], ageGyr: 5, massSun: 1, lightLsunR: 1, ironDex: 0 };
    const natives = new Map<string, WorldPeopleRecord>(), places = new Map<string, readonly (typeof wanted)[]>();
    // as many stars about each expedition as are ever asked, of all ages, and a people on a fifth of those that are old enough
    const around = (at: readonly number[]) => {
      const key = at.join(), had = places.get(key);
      if (had) return had;
      const list = Array.from({ length: STARS }, (_, n) => {
        const own = childOf(childOf(seedOfGalaxy, 'body', Math.round(at[0]! * 100) >>> 0), 'body', n), u = (i: number) => draw(own, 'test.expedition', i);
        const star: StarPlace = [9, Math.round(at[0]! * 10), Math.round(at[1]! * 10), Math.round(at[2]! * 10), n], ageGyr = 12 * u(0), home = placeKey({ galaxy, star });
        const world = { ...EARTH, bodyAddress: home + '>A1', worldSeed: own, systemAgeGyr: ageGyr };
        if (u(1) < WORLD_SHARE && isWorldHabitableForPeople(world, false).origin === 'native' && ageGyr >= 3) {
          const people = deriveWorldPeople(world, { peoplesRarity: 1 }, { originMoment: momentAtElapsedYears(moment, -1e6 * u(2)), forcePresent: true, development: { choosesToStay: false } });
          if (people) natives.set(home, people);
        }
        return { ...wanted, address: home, place: star, ageGyr, atPc: at.map((x, i) => x + 5 * u(3 + i) / 2) as [number, number, number] };
      });
      places.set(key, list);
      return list;
    };
    const asked = new Set<string>();
    const take = (async (face: string) => {
      if (face === 'star-around') return succeeded({ of: async () => succeeded({ star: wanted, near: async ({ points }: StarsNearAsk) => succeeded(points.map(around) as readonly (readonly StarNear[])[]) }) });
      if (face === 'ages') return succeeded({ of: async ({ address: star }: PlaceAsked) => { asked.add(star); return succeeded({ system: { system: { bodies: star === address ? [] : [{ id: 'A1', kind: 'planet', make: 'sea' }] } } }); } });
      if (face === 'native-peoples') return succeeded({ of: async ({ address: body }: PlaceAsked) => { const people = natives.get(body.split('>').slice(0, 2).join('>')); return people ? succeeded(people) : failed({ kind: 'nothing-there', address: body, what: 'native peoples' }); } });
      return failed({ kind: 'part-not-in-yet', what: face });
    }) as unknown as Take;
    const face = await openCivilisations(take, { seed, how }), found = await face.of({ address, moment });

    const sites = expeditionSites(seedOfGalaxy, how, wanted.atPc, moment), polities = new Map<number, Polity>(), read = new Set([address]);
    for (const [n, site] of sites.entries()) for (const star of nearExpeditions(sites).points.map(around)[n]!) {
      if (spaceDistance3Pc(star.atPc, wanted.atPc) > MOST_REACH_PC) continue;
      read.add(star.address);
      const people = natives.get(star.address);
      if (!people || people.plan.steps.stars.firstReachedYears === null || people.originMoment > site.born) continue;
      if (!polities.has(people.peopleSeed)) polities.set(people.peopleSeed, { seed: people.peopleSeed, home: { ...star, worlds: [people.causes] }, record: people, expeditionSince: site.born });
      break;
    }
    const whole = starFromPeoples({ ...wanted, worlds: [] }, moment, [...polities.values()], [], { beginnings: sites.length, starsAsked: read.size });
    const { cost: _now, ...told } = valueOf(found), { cost: _then, ...same } = whole;
    expect(told).toEqual(same);
    count.before += read.size; count.after += asked.size; count.held += Number(whole.status !== 'nobody'); count.sites += sites.length;
  }
  console.log('ok peoples', peoples, count);
  expect(count.held).toBeGreaterThan(0);
  expect(count.after).toBeLessThan(count.before);
});

it('leaves out no world that a people could rise on or settle', () => {
  const ages = [1, 2.99, 3, 5], airs = [0, 1e4, 1.5e4, 1e5, 6e5, 7e5], warmths = [150, 200, 254, 288, 326, 500, 600];
  for (const base of Object.values(WORLDS)) for (const systemAgeGyr of ages) for (const pressurePa of airs) for (const temperatureK of warmths) for (const others of [false, true]) {
    const world = { ...base, systemAgeGyr, pressurePa, temperatureK }, fits = isWorldHabitableForPeople(world, others);
    if (fits.fit && fits.origin === 'native') expect(mayRaisePeople({ air: pressurePa, ageGyr: systemAgeGyr })).toBe(true);
    if (fits.fit) expect(maySettle({ air: pressurePa, warmth: temperatureK, radius: world.radiusM }, world.gravityMs2, others)).toBe(true);
  }
});
