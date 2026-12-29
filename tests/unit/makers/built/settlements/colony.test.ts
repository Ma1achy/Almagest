import { expect, it } from 'vitest';
import {
  arrivalYears, deriveWorldPeople, LANDING_HEADS, YEAR_S, momentAtElapsedYears, settleYears, SHIP_KG, starFromPeoples,
  type Polity, type StarWorlds,
} from '../../../../../src/makers/built/settlements';
import { EARTH } from './civilisation-worlds';

const mother = deriveWorldPeople(EARTH, { peoplesRarity: 1 }, {
  originMoment: 0n, forcePresent: true, development: { choosesToStay: false },
})!;
const home: StarWorlds = { address: 'mother', atPc: [0, 0, 0], worlds: [EARTH] };
const target: StarWorlds = {
  address: 'daughter', atPc: [1, 0, 0], worlds: [{ ...EARTH, bodyAddress: 'daughter/world' }],
};
const polity: Polity = { home, seed: mother.peopleSeed, record: mother };
const landingYears = arrivalYears(polity, target.atPc)!;
const cutoffYears = landingYears + 1;
const shortLived = { ...polity, record: { ...mother, fall: { years: cutoffYears, cause: 'mother fell' } } };
const ask = (year: number, source = shortLived) =>
  starFromPeoples(target, momentAtElapsedYears(0n, year), [source], [], { beginnings: 1, starsAsked: 2 });

it('records who reached the target, what they knew and what remains to be supplied by the ship maker', () => {
  expect(ask(landingYears - 1)).toMatchObject({ status: 'nobody', record: null });
  const arrival = ask(landingYears + 0.5);
  expect(arrival).toMatchObject({ status: 'colony', snapshot: { alive: true }, record: { passage: {
    motherStar: home.address, motherBody: EARTH.bodyAddress, motherPeopleSeed: mother.peopleSeed,
    motherDesign: mother.baseRecord.id, landed: momentAtElapsedYears(0n, landingYears),
    founderHeads: LANDING_HEADS, shipMassKg: SHIP_KG, stores: { kind: 'part-not-in-yet' },
  } } });
  const passage = arrival.record!.passage!;
  expect(passage.departed).toBeLessThan(passage.landed);
  expect(passage.broughtKnowledge).toContain('stars');
  expect(passage.broughtKnowledge).not.toContain('beyond');
  expect(arrival.why.join()).toContain('stocked cargo');
});

it('ends a dependent colony when supply is cut off and preserves the reason in its ruins', () => {
  const before = ask(cutoffYears - 1 / YEAR_S);
  const after = ask(cutoffYears + 1 / YEAR_S);
  expect(before).toMatchObject({ status: 'colony', snapshot: { alive: true } });
  expect(after).toMatchObject({ status: 'ruins', snapshot: { alive: false, populationCount: 0 } });
  expect(after.record).toEqual(before.record);
  expect(after.why.join()).toContain('shipments from the mother people stopped');
});

it('requires local food as well as elapsed time to survive without the mother people', () => {
  const dry = { ...target, worlds: [{ ...target.worlds[0]!, waterShare: 0, arableShare: 0 }] };
  const cutoff = landingYears + settleYears(mother.baseRecord.demography.generationYears) + 100;
  const source = { ...polity, record: { ...mother, fall: { years: cutoff, cause: 'mother fell' } } };
  const answer = starFromPeoples(dry, momentAtElapsedYears(0n, cutoff + 1), [source], [], { beginnings: 1, starsAsked: 2 });
  expect(answer).toMatchObject({ status: 'ruins', record: { plan: { handFoodCapacityHeads: 0 } }, snapshot: { alive: false } });
  expect(answer.why.join()).toContain('shipments from the mother people stopped');
});

it('does not report ruins for a local record that has yet to reach its origin date', () => {
  const future = { ...mother, originMoment: momentAtElapsedYears(0n, 1) };
  expect(starFromPeoples(home, 0n, [], [future], { beginnings: 0, starsAsked: 1 }))
    .toMatchObject({ status: 'nobody', record: null, snapshot: null });
});
