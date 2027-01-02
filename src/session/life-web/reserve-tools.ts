import { failed, succeeded } from '../../core/result';
import { atPlace } from '../../engine/run/fields/addressed';
import { RESOURCE_SURVEY_LEVEL, surfaceCellIndex } from '../../makers/life/biospheres/fields';
import type { Field, Sample } from '../../search/field';
import type { Answer, PlaceAsked, Take } from '../../universe/address/faces';
import type { DoctorAsk, DoctorLine } from '../plug/cards';
import { sayFault } from '../plug/register';

async function reserves(asked: PlaceAsked, take: Take) {
  const life = await atPlace(take, 'life', asked);
  if (!life.ok) return life;
  return life.value.fuelSurvey?.() ?? failed({ kind: 'part-not-in-yet', what: 'dated fuel reserves' } as const);
}

export const fuelReserveField: Field = {
  id: 'planet.fossilCarbon', name: 'Mature buried carbon', unit: 'kg C', scale: 'planet', shape: 'globe',
  family: 'chemistry', science: 'life', range: 'sample', colour: 'powers of ten', state: 'used',
  finest: 'Burial survey region', cost: 'One burial survey per world and date',
  source: 'Carbon fixed by life and surviving burial', reads: [], faces: ['life'],
  async from(asked, take): Promise<Answer<Sample>> {
    const supply = await reserves(asked, take);
    if (!supply.ok) return supply;
    return succeeded(({ point }) => point.dir ? supply.value.regions[surfaceCellIndex(point.dir, RESOURCE_SURVEY_LEVEL)]?.fossilFuelKgC : undefined);
  },
};

export async function fuelDoctor({ address, moment }: DoctorAsk, take?: Take): Promise<DoctorLine> {
  const of = 'life-web', next = 'life reserves';
  if (!address || !take) return { of, state: 'late', says: 'Choose a world for the life and burial survey.', next };
  const stock = await reserves({ address, moment }, take);
  return stock.ok ? { of, state: 'healthy', says: stock.value.why, next } : { of, state: 'late', says: sayFault(stock.error), next };
}
