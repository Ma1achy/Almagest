import { failed, succeeded } from '../../../../core/result';
import type { Answer, Face, PlaceAsked, Take, UniverseAsked } from '../../../../universe/address/faces';
import { placeKey, placeParts } from '../../../../universe/address/place-key';
import { SECOND, YEAR_S, steps } from '../../../../universe/time/clock';
import type { Building } from './gives';
import { surveyFoundation, type RegionDirection } from './foundation';
import { makeHouse } from './house';
import { serviceAt } from './service';

async function buildAt(take: Take, { seed }: UniverseAsked, asked: PlaceAsked, directionAt: RegionDirection): Promise<Answer<Building>> {
  const parts = placeParts(asked.address);
  if (!parts.ok || !parts.value.body || !parts.value.thing?.includes('/bldg/')) {
    return failed({ kind: 'nothing-there', address: asked.address, what: 'a building address from a town plan' });
  }
  const { galaxy, star, body } = parts.value;
  const world = { address: placeKey({ galaxy, star, body }), moment: asked.moment };
  const peopleFace = await take('peoples');
  if (!peopleFace.ok) return peopleFace;
  const people = await peopleFace.value.of(world);
  if (!people.ok) return people;

  const record = people.value.people;
  const abandoned = Number.isFinite(record.fall.years)
    ? record.originMoment + steps(Math.round(record.fall.years * YEAR_S)) : undefined;
  const planDate = abandoned !== undefined && asked.moment >= abandoned ? abandoned - SECOND : asked.moment;
  const networkFace = await take('networks');
  if (!networkFace.ok) return networkFace;
  const networks = await networkFace.value.of({ ...world, moment: planDate });
  if (!networks.ok) return networks;
  const infrastructure = networks.value.infrastructure?.('ground');
  if (!infrastructure) return failed({ kind: 'part-not-in-yet', what: 'dated town plots' });
  if (!infrastructure.ok) return infrastructure;

  for (const region of infrastructure.value.regions) {
    for (const town of region.towns) {
      const plot = town.town.plots.find(entry => entry.building.id === asked.address);
      if (!plot) continue;
      const climateFace = await take('climate');
      if (!climateFace.ok) return climateFace;
      const climate = await climateFace.value.of(world);
      if (!climate.ok) return climate;
      const sample = climate.value.at({ direction: [...region.centreDir], cellM: region.grid.stepM });
      if (!sample.ok) return sample;
      const stuffFace = await take('substances');
      if (!stuffFace.ok) return stuffFace;
      const stuff = await stuffFace.value.of(world);
      if (!stuff.ok) return stuff;
      const built = town.site.foundedMoment + steps(Math.round(plot.builtYear * YEAR_S));
      const changesFace = await take('changes');
      if (!changesFace.ok) return changesFace;
      const changes = await changesFace.value.of(asked);
      if (!changes.ok) return changes;
      const service = serviceAt(built, abandoned, asked.moment, changes.value.records);
      if (!service.ok) return service;
      const groundFace = await take('ground');
      if (!groundFace.ok) return groundFace;
      const ground = await groundFace.value.of(world);
      if (!ground.ok) return ground;
      const foundation = surveyFoundation(plot, ground.value, [...region.centreDir], record.baseRecord.body.stepRiseM, directionAt);
      if (!foundation.ok) return foundation;
      const read = makeHouse({ seed, plot, body: record.baseRecord.body, gravityMS2: record.causes.gravityMs2,
        wet: sample.value.soilWetness, ...service.value, moment: asked.moment, ground: foundation.value,
        site: { centreDir: [...region.centreDir], radiusM: ground.value.radiusM } }, stuff.value);
      return read.ok ? succeeded(read.value.building) : read;
    }
  }
  return failed({ kind: 'nothing-there', address: asked.address, what: 'a plot with this building at this date' });
}

export async function openBuildings(take: Take, universe: UniverseAsked, directionAt: RegionDirection): Promise<Face<Building>> {
  return { of: asked => buildAt(take, universe, asked, directionAt) };
}
