import { expect, it } from 'vitest';
import { foodTrade } from '../../../../../src/makers/built/networks/food-trade';
import { buildWorldInfrastructure } from '../../../../../src/makers/built/networks/grow/world';
import { buildWorldCivilisation, momentAtElapsedYears } from '../../../../../src/makers/built/settlements';
import { sampleCauses } from '../settlements/causes';
import { LAND } from '../settlements/land';

it('trades farm surplus across real working ways without taking food from a synthetic freight yard', () => {
  const moment = momentAtElapsedYears(0n, 2600);
  const world = buildWorldCivilisation(sampleCauses(101), { peoplesRarity: 1 }, moment, { forcePresent: true, originMoment: 0n },
    { ...LAND, regionCount: 1, gridSize: 64, maxSitesPerRegion: 4 })!;
  const region = world.regions[0]!;
  const connected = region.routes.routes.find(route => route.kind === 'road');
  expect(connected).toBeDefined();
  const { fromAddress, toAddress } = connected!;
  const sites = region.settlements.sites.map(site => {
    if (site.address === fromAddress) return { ...site, localFoodCapacityHeads: site.populationCount + site.ruralPopulationCount + 240 };
    if (site.address === toAddress) return { ...site, localFoodCapacityHeads: site.populationCount + site.ruralPopulationCount - 480 };
    return { ...site, localFoodCapacityHeads: site.populationCount + site.ruralPopulationCount };
  });
  const foodWorld = { ...world, regions: [{ ...region, settlements: { ...region.settlements, sites } }] };
  const built = buildWorldInfrastructure(foodWorld, 1);
  if (!built.ok) throw new Error(built.error.kind);
  const open = foodTrade(built.value, 1);
  if (!open.ok) throw new Error(open.error.kind);
  const [table] = open.value;
  expect(table?.towns).toEqual(expect.arrayContaining([
    { address: fromAddress, suppliedTonnesPerHour: 0.01, receivedTonnesPerHour: 0, shortfallTonnesPerHour: 0 },
    { address: toAddress, suppliedTonnesPerHour: 0, receivedTonnesPerHour: 0.01, shortfallTonnesPerHour: 0.01 },
  ]));
  const cutIds = new Set(table!.corridors.map(corridor => corridor.id));
  const closed = buildWorldInfrastructure(foodWorld, 1, { cutIds });
  if (!closed.ok) throw new Error(closed.error.kind);
  const stopped = foodTrade(closed.value, 1);
  if (!stopped.ok) throw new Error(stopped.error.kind);
  expect(stopped.value[0]?.towns.find(town => town.address === toAddress)).toMatchObject({
    receivedTonnesPerHour: 0, shortfallTonnesPerHour: 0.02,
  });
  expect(foodTrade(built.value, 0)).toMatchObject({ ok: false, error: { kind: 'invalid-ration' } });
});
