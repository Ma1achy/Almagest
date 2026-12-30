import { expect, it } from 'vitest';
import { stuffById } from '../../../../../src/core/physics/matter/substances/face';
import { failed, succeeded } from '../../../../../src/core/result';
import { buildWorldInfrastructure } from '../../../../../src/makers/built/networks/grow/world';
import { momentAtElapsedYears } from '../../../../../src/makers/built/settlements/units';
import { buildWorldCivilisation } from '../../../../../src/makers/built/settlements/world';
import { footprintOf } from '../../../../../src/makers/built/towns/buildings/footprint';
import { makeHouse } from '../../../../../src/makers/built/towns/buildings/house';
import { serviceAt } from '../../../../../src/makers/built/towns/buildings/service';
import type { ChangeRecord } from '../../../../../src/names/change/record';
import { placeKey, placeParts } from '../../../../../src/universe/address/place-key';
import { YEAR_STEPS } from '../../../../../src/universe/time/clock';
import { sampleCauses } from '../../../engine/simulate/settlements/causes';
import { LAND } from '../../../engine/simulate/settlements/land';
import { contactFor } from '../../../../../src/engine/render/settlements/contact';

const addressing = { galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17], body: 'A1' } as const;
const address = placeKey({ ...addressing, star: [...addressing.star] });
const substances = {
  stuff: ({ id }: { id: string }) => {
    const reading = stuffById(id);
    return reading.ok ? reading : failed({ kind: 'part-not-in-yet', what: id });
  },
};

it('keeps one door and street address through four dates on a generated town plot', () => {
  const settlementSeed = 100, seed = 101;
  const date = 2400n * YEAR_STEPS;
  const causes = sampleCauses(settlementSeed, { bodyAddress: address });
  const people = buildWorldCivilisation(causes, { peoplesRarity: 1 }, date,
    { forcePresent: true, originMoment: 0n }, { ...LAND, regionCount: 1, gridSize: 32 });
  if (!people) throw new Error('The test town did not form');
  const networks = buildWorldInfrastructure(people, seed);
  if (!networks.ok) throw new Error(networks.error.kind);
  const region = people.regions[0]!;
  const first = region.settlements.sites[0]!;
  expect(region.town(first)).toBe(region.town(first));
  expect(region.town({ ...first, approaches: [] })).not.toBe(region.town(first));
  const { body } = people.record.baseRecord;
  const homes = networks.value.regions.flatMap(region => region.towns.flatMap(town => town.town.plots.flatMap(plot => {
    const street = town.houses.find(house => house.plotId === plot.id);
    return street && plot.use === 'home' ? [{ plot, street, founded: momentAtElapsedYears(people.record.originMoment, town.town.foundedYear) }] : [];
  })));
  const buildingAddress = address + '>thing region/0/settlement/0/bldg/p0-1';
  const buildingParts = placeParts(buildingAddress);
  if (!buildingParts.ok || !buildingParts.value.thing) throw new Error('The test address does not name a plot');
  const thing = buildingParts.value.thing;
  const suitable = homes.find(({ plot }) => plot.building.id === buildingAddress);
  if (!suitable) expect.fail('The first measured home is missing from its street');
  const { plot, street, founded } = suitable;
  expect(plot.building.architectureWayId).toBe('cedar-plank');
  const survey = footprintOf(plot);
  if (!survey.ok) throw new Error(survey.error.kind);
  const ground = { ...survey.value, undersideM: 0, heightAt: () => succeeded(plot.elevationM) };
  const site = { centreDir: [...networks.value.regions[0]!.centreDir] as [number, number, number], radiusM: causes.radiusM };
  const built = momentAtElapsedYears(founded, plot.builtYear);
  const dates = [built, built + 2n * YEAR_STEPS, built + 30n * YEAR_STEPS, built + 1300n * YEAR_STEPS];
  const work = ['started', 'opened', 'repaired', 'ruined'];
  const recorded = [...dates.slice(0, -1), built + 300n * YEAR_STEPS];
  const changes = recorded.map((moment, order): ChangeRecord => ({
    address: { galaxy: { level: 10, cell: [273, 448, 247], path: [0] }, body: 'A1', thing },
    field: '@buildings.' + work[order], since: String(moment), order, op: 'set', value: true,
  }));
  const visits = dates.map(moment => {
    const service = serviceAt(built, undefined, moment, changes);
    if (!service.ok) throw new Error(service.error.kind);
    const made = makeHouse({ seed, plot, body, gravityMS2: causes.gravityMs2, wet: 0.6, moment, ground, site, ...service.value }, substances);
    if (!made.ok) throw new Error(made.error.kind);
    return made.value.building;
  });
  expect(built).toBe(momentAtElapsedYears(0n, people.record.plan.steps.farming.firstReachedYears!));
  expect(street.streetId).toBe(address + '>thing region/0/settlement/0/street/main-0');
  expect(visits.map(visit => visit.stage)).toEqual(['building', 'use', 'repair', 'ruin']);
  expect(visits[1]!.doors[0]).toEqual(visits[2]!.doors[0]);
  expect(visits[1]!.doors[0]?.from).toBe('outside');
  expect(visits[3]!.rooms).toEqual([]);
  const occupied = contactFor(visits[1]!);
  const repaired = contactFor(visits[2]!);
  if (!occupied.ok || !repaired.ok) throw new Error('The building has no world contact');
  expect(occupied.value.doors[0]).toEqual(repaired.value.doors[0]);
  const contact = occupied.value.at({ direction: site.centreDir, cellM: body.stepRiseM });
  expect(contact.ok && contact.value.some(item => item.mesh.f.length > 0)).toBe(true);
});
