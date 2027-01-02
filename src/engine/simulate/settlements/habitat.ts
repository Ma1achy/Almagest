import { failed, succeeded } from '../../../core/result';
import type { WorldCauses } from '../../../makers/built/settlements/people';
import type { Answer, PlaceAsked, Take } from '../../../universe/address/faces';
import { atPlace } from '../../run/fields/addressed';
import { mineralReserves, type PeopleLifeHistory } from './life-history';
import { causesFromReadings } from './stars/causes';

export async function habitatAt(take: Take, asked: PlaceAsked, seed: number,
  history: PeopleLifeHistory): Promise<Answer<WorldCauses>> {
  const ages = await atPlace(take, 'ages', asked);
  if (!ages.ok) return ages;
  const { body, system, ageGyr } = ages.value;
  const absent = failed({ kind: 'nothing-there', address: asked.address, what: 'a world for settlements at this date' });
  if (!body || !system || ageGyr === null || (body.kind !== 'planet' && body.kind !== 'moon')) return absent;
  const minerals = await atPlace(take, 'minerals', asked);
  if (!minerals.ok) return minerals;
  const reserves = mineralReserves(minerals.value);
  if (!reserves.ok) return reserves;
  const interior = await atPlace(take, 'interior', asked);
  if (!interior.ok) return interior;
  const crust = await atPlace(take, 'crust', asked);
  if (!crust.ok) return crust;
  const { fossilFuelJ, rainMYr, woodShare } = history;
  const { waterShare, arableShare, oreRichness, uraniumKg, reliefM } = reserves.value;
  const oxygenFraction = minerals.value.profile.airSea.gases.o2 ?? 0;
  const causes = causesFromReadings(system.system, body, asked.address, seed, ageGyr, interior.value.heat.surfaceFluxWm2, {
    waterShare, rainMYr, woodShare, arableShare, oreRichness, oxygenFraction,
    resources: { fossilFuelJ, uraniumKg, reliefM },
  }, crust.value.surface?.land);
  return causes ? succeeded(causes) : absent;
}
