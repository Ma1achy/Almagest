import { failed, succeeded } from '../../../../core/result';
import type { Answer, Face, PlaceAsked, Spot, Take, UniverseAsked } from '../../../../universe/address/faces';
import { recolonisation } from './recolonisation';
import { surveyAt } from './survey';
import type { Building } from './gives';
import { surveyFoundation } from './foundation';
import { makeHouse } from './house';
import { serviceAt } from './service';

async function buildAt(take: Take, { seed }: UniverseAsked, asked: PlaceAsked): Promise<Answer<Building>> {
  const survey = await surveyAt(take, asked, '/bldg/');
  if (!survey.ok) return survey;
  const { world, abandoned, record, centreDir, town, builtAt, directionAt } = survey.value;
  const plot = town.plots.find(entry => entry.building.id === asked.address);
  if (!plot) return failed({ kind: 'nothing-there', address: asked.address, what: 'a plot with this building at this date' });
  const climateFace = await take('climate');
  if (!climateFace.ok) return climateFace;
  const climate = await climateFace.value.of(world);
  if (!climate.ok) return climate;
  const direction = directionAt([...centreDir], ...plot.centre, record.causes.radiusM);
  const spot: Spot = { direction: [...direction], cellM: Math.sqrt(plot.areaM2) };
  const sample = climate.value.at(spot);
  if (!sample.ok) return sample;
  const stuffFace = await take('substances');
  if (!stuffFace.ok) return stuffFace;
  const stuff = await stuffFace.value.of(world);
  if (!stuff.ok) return stuff;
  const built = builtAt(plot.builtYear);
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
  const foundation = surveyFoundation(plot, ground.value, [...centreDir], record.baseRecord.body.stepRiseM, directionAt);
  if (!foundation.ok) return foundation;
  const read = makeHouse({ seed, plot, body: record.baseRecord.body, gravityMS2: record.causes.gravityMs2,
    wet: sample.value.soilWetness, ...service.value, moment: asked.moment, ground: foundation.value,
    site: { centreDir: [...centreDir], radiusM: ground.value.radiusM, land: ground.value.land } }, stuff.value);
  if (!read.ok) return read;
  const { building } = read.value;
  if (building.stage !== 'ruin') return succeeded(building);
  const regrowth = await recolonisation(take, world, spot);
  return succeeded({ ...building, regrowth });
}

export async function openBuildings(take: Take, universe: UniverseAsked): Promise<Face<Building>> {
  return { of: asked => buildAt(take, universe, asked) };
}
