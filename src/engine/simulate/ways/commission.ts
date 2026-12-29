import { dot, unit } from '../../../core/math/vec';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import { failed, succeeded, unhandled } from '../../../core/result';
import { chooseVehicle, type WorkshopOffer } from '../../../makers/built/vehicles/choose';
import type { VehicleCommission, WhyVehicle } from '../../../makers/built/vehicles/gives';
import { ageVehicle } from '../../../makers/built/vehicles/life';
import type { VehicleSite } from '../../../makers/built/vehicles/record';
import type { Answer, PlaceAsked, Take } from '../../../universe/address/faces';
import { atPlace } from '../../run/fields/addressed';
import { readVehicleHull } from './hull';

export async function commissionVehicle(
  take: Take, seed: number, place: PlaceAsked, commission: VehicleCommission,
): Promise<Answer<WhyVehicle>> {
  const built = { ...place, moment: commission.history.built };
  if (place.moment < built.moment) return failed({ kind: 'nothing-there', address: commission.address, what: 'a vehicle built by this date' });
  const people = await atPlace(take, 'peoples', built);
  if (!people.ok) return people;
  const substances = await atPlace(take, 'substances', built);
  if (!substances.ok) return substances;
  const { body, environment } = people.value.people.baseRecord;
  const { gravityMs2: gravityMS2, pressurePa } = people.value.people.causes;
  const { heading, conditions, address } = commission;
  const offers: WorkshopOffer[] = [];
  for (const offer of commission.offers) {
    if (offer.since > built.moment) continue;
    const measured = substances.value.stuff({ id: offer.craft.material.id });
    if (!measured.ok) return measured;
    const { density, strength } = measured.value;
    const material = { ...offer.craft.material, densityKgM3: density.value,
      allowableStressPa: Math.min(offer.craft.material.allowableStressPa, strength.pullPa.value) };
    offers.push({ ...offer, craft: { ...offer.craft, material } });
  }
  const crew = { massKg: body.massKg, occupiedWidthM: body.doorWidthM, occupiedHeightM: body.doorHeightM, reachM: body.reachM,
    limbs: body.limbs, breath: environment.medium };

  const onward = unit(heading);
  if (onward.every(component => component === 0))
    return failed({ kind: 'outside-law', law: 'heading', says: 'A commission needs a nonzero direction of travel.' });
  const air = await airAt(take, built, commission, pressurePa, onward);
  if (!air.ok) return air;
  const water = await waterAt(take, built, commission, onward);
  if (!water.ok) return water;
  const made = chooseVehicle({ seed, mission: { ...commission.mission, address, crew }, site: { ...conditions, gravityMS2, air: air.value, water: water.value } },
    built.moment, offers, readVehicleHull);
  if (!made.ok) {
    switch (made.error.kind) {
      case 'no-workshop': return failed({ kind: 'part-not-in-yet', what: 'a workshop with the required craft at the construction date' });
      case 'no-working-vehicle': return succeeded({ kind: 'no-design', address, rejected: made.error.rejected });
      default: return unhandled(made.error);
    }
  }
  const age = ageVehicle(made.value.vehicle.material, commission.history, place.moment);
  if (!age.ok) return failed({ kind: 'outside-law', law: 'vehicle history', says: age.error.says });
  return succeeded({ kind: 'working-design', address, design: made.value, age: age.value });
}

async function airAt(take: Take, place: PlaceAsked, commission: VehicleCommission, pressurePa: number, onward: Vec3):
  Promise<Answer<NonNullable<VehicleSite['air']>>> {
  if (pressurePa === 0) return succeeded({ densityKgM3: 0, pressurePa: 0, windAlongMps: 0, breathable: false });
  const weather = await atPlace(take, 'weather', place);
  if (!weather.ok) return weather;
  const air = weather.value.at(commission.spot, 'sustained');
  if (!air.ok) return air;
  if (!('densityKgM3' in air.value) || typeof air.value.densityKgM3 !== 'number')
    return failed({ kind: 'part-not-in-yet', what: 'air density at the working height' });
  return succeeded({ densityKgM3: air.value.densityKgM3, pressurePa: air.value.pressurePa, temperatureK: air.value.temperatureK,
    windAlongMps: dot(air.value.wind.velocityMS, onward), breathable: commission.conditions.airBreathable });
}

async function waterAt(take: Take, place: PlaceAsked, commission: VehicleCommission, onward: Vec3):
  Promise<Answer<VehicleSite['water']>> {
  if (commission.mission.medium !== 'water' && commission.mission.medium !== 'underwater') return succeeded(undefined);
  const waters = await atPlace(take, 'waters', place);
  if (!waters.ok) return waters;
  const wet = waters.value.at(commission.spot);
  if (!wet.ok) return wet;
  const { surfacePresent, liquid, depthM, column, flowVectorBodyMS, iceCoverShare } = wet.value;
  return succeeded(surfacePresent && liquid ? { liquid, depthM, densityKgM3: column.densityKgM3,
    currentAlongMps: dot(flowVectorBodyMS, onward), iceCoverShare } : undefined);
}
