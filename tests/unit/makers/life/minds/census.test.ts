import { expect, it } from 'vitest';
import { texelM } from '../../../../../src/core/math/geometry/cube';
import { failed, succeeded } from '../../../../../src/core/result';
import mindsPlug from '../../../../../src/engine/simulate/minds/plug';
import { earthLandFaunaBases } from '../../../../../src/makers/life/biospheres/bases/land-fauna';
import type { MindsSummary } from '../../../../../src/makers/life/biospheres/minds';
import type { PlaceWeb } from '../../../../../src/makers/life/biospheres/web';
import { slotsInGroup } from '../../../../../src/makers/life/minds/yield';
import type { FieldSite } from '../../../../../src/search/field/site';
import type { Spot, Take } from '../../../../../src/universe/address/faces';
import { placeKey } from '../../../../../src/universe/address/place-key';
import { openPlace, plainPlace } from './plain-place';

const address = placeKey({ galaxy: '10/273/448/247/0', star: [8, 12, 3, 0, 17], body: 'A1' });
const spot: Spot = { direction: [1, 0, 0], cellM: 100 };
const horse = earthLandFaunaBases(29, 9.81).find(species => species.name === 'steppe horse')!;
const faces = plainPlace({ yieldKgCm2Yr: 0 });
const asked = { address, moment: 0n };

it('uses every slot from the supplied life census and keeps near and far herds consistent through a year', async () => {
  const web = {
    species: [{ record: horse, variant: { massScale: 1.25, heightScale: 1.1 }, homeRangeM2: 1e6, speedMS: 2 }],
    meals: [],
  } as unknown as PlaceWeb;
  const numbers: MindsSummary = { moment: 0n, areaM2: 8192 ** 2, populations: [
    {
      speciesId: horse.id, name: horse.name, role: 'eater', media: horse.media, expectedCount: 7, count: 7, groupCount: 2,
      groupSize: 4, massKg: 475, speedMS: 2, homeRangeM2: 1e6, activityNow: 1, foods: [], eatenBy: [], shelterIds: [],
    },
  ] };
  const take = (async name => name === 'life' ? succeeded({ async of(place: typeof asked) {
    expect(place).toEqual(asked);
    return succeeded({ web: () => succeeded(web), numbers: (sample: Spot, areaM2: number) => {
      expect(sample).toEqual(spot);
      expect(areaM2).toBe(numbers.areaM2);
      return succeeded(numbers);
    } });
  } }) : failed({ kind: 'not-in-yet', face: name, asker: mindsPlug.id })) as Take;
  const minds = await mindsPlug.gives.minds.open(take);
  const reading = await minds.of(asked);
  if (!reading.ok) expect.fail(JSON.stringify(reading.error));
  if (!reading.value.census) expect.fail('Minds must publish their source counts');
  const census = reading.value.census(spot, numbers.areaM2, horse.id);
  if (!census.ok) expect.fail(JSON.stringify(census.error));
  const population = census.value[0]!;
  expect(population).toMatchObject({ capacityTotal: 7, groupCount: 2, record: { id: horse.id, body: { massKg: 475 } } });
  expect([slotsInGroup(population, 0), slotsInGroup(population, 1)]).toEqual([4, 3]);
  const region = openPlace({ regionAddress: address, faces, populations: census.value });
  expect(region.yearBook(0n).holders.size).toBe(7);

  const dates = Array.from({ length: 13 }, (_, month) => faces.climate.yearSteps * BigInt(month) / 12n);
  const followed = dates.map(date => {
    const far = region.farSummaryAt(date).groups.find(group => group.groupIndex === 0)!;
    const near = region.groupAt(horse.id, 0, date);
    expect(far.livingCount).toBe(near.members.length);
    expect(near.members.every(member => member.positionM[2] === faces.ground.heightM(member.positionM[0], member.positionM[1]))).toBe(true);
    for (const member of near.members) expect(region.beingAt(member.id.key, date)?.id).toEqual(member.id);
    return near.members.map(member => member.id.key);
  });
  expect(followed[0]!.length).toBeGreaterThan(0);
  expect(followed.at(-1)!.length).toBeGreaterThan(0);
  for (const date of [...dates].reverse()) {
    const again = region.groupAt(horse.id, 0, date).members.map(member => member.id.key);
    expect(again).toEqual(followed[dates.indexOf(date)]);
  }
  expect(reading.value.near(spot, 100, 5)).toEqual(failed({ kind: 'part-not-in-yet', what: 'daily routes for live herds' }));
});

it('samples animal density with the cell size and reports an unopened life sample', async () => {
  const [animalDensity] = await mindsPlug.fields.open();
  const radiusM = 6400000, groundLevel = 8, cellM = texelM(radiusM, groundLevel);
  const take = (async () => succeeded({
    async of() {
      return succeeded({ numbers: (sample: Spot, areaM2: number) => {
        expect(areaM2).toBe(1e6);
        return sample.direction[0] === 1
          ? succeeded({ populations: [{ expectedCount: sample.cellM === cellM ? 7.5 : 0 }] })
          : failed({ kind: 'part-not-in-yet', what: 'life in water' });
      } });
    },
  })) as Take;
  const opened = await animalDensity!.from!(asked, take);
  if (!opened.ok) expect.fail(JSON.stringify(opened.error));
  const site = { body: () => ({ radius: radiusM }), point: { dir: [1, 0, 0], groundLevel } } as FieldSite;
  expect(opened.value(site)).toBe(7.5);
  site.point.dir![0] = -1;
  expect(opened.value(site)).toBe('Not in yet: life in water');
});
