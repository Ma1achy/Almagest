import { failed, succeeded } from '../../../core/result';
import { seconds, YEAR_S, type Moment } from '../../../universe/time/clock';
import type { Answer } from '../../../universe/address/faces';
import type { Recipe } from '../../shared/records/form';
import type { EnclosurePower, EnclosureSite } from '../enclosures/gives';
import { stoppedAt } from '../enclosures/power';
import { windowTransmission } from '../enclosures/window';
import { durability, unkept } from '../kit/exposure';
import { rimGravityMS2 } from '../kit/strain';
import { floorAt, type Interior } from './deck';
import type { Colony, HabitatBase, Surroundings } from './design';
import { celsius, gardenService } from './garden';
import { locationAt, restAt, type Location } from './location';
import { missing, refuse } from './support';
import { survey, type Survey } from './survey';

export interface HabitatPlan {
  readonly base: HabitatBase;
  readonly recipe: Recipe;
  readonly colony: Colony;
  readonly outside: Surroundings;
}

export interface Settlement {
  readonly reason: string;
  readonly carrier: HabitatBase['carrier'];
  readonly skin: HabitatBase['skin'];
  readonly source: HabitatBase['source'];
  readonly grown?: string;
  readonly people: number;
  readonly stage: 'building' | 'growing' | 'joined' | 'mended' | 'left' | 'fallen' | 'sunk' | 'flooded' | 'burst' | 'frozen' | 'wild';
  readonly began: Moment;
  readonly lastRepair?: Moment;
  readonly left?: Moment;
  readonly sealedShare: number;
  readonly location: Location;
  readonly survey: Survey;
  readonly services: { readonly heatOutW: number; readonly powerInW: number; readonly lightInW: number; readonly exhaustKgS: number };
}

// source: workshop service limit, seals fail inspection at half retained gas.
function loss(plan: HabitatPlan, sealedShare: number, resting: boolean): Settlement['stage'] {
  const { carrier } = plan.base;
  if (carrier.kind === 'lift') return resting ? 'fallen' : 'left';
  if (carrier.kind === 'float') return resting ? 'sunk' : 'left';
  if (sealedShare >= 0.5) return 'left';
  if (carrier.kind === 'bed' || carrier.kind === 'ice') return 'flooded';
  if (plan.outside.pressurePa < plan.colony.airPa / 2) return 'burst';
  return celsius(plan.outside.temperatureK) < 0 ? 'frozen' : 'wild';
}

export function habitatAt(plan: HabitatPlan, moment: Moment): Answer<EnclosureSite> {
  const { colony, outside } = plan;
  let { base, recipe } = plan;
  if (base.deck.followsOrbit) {
    if (!outside.orbit) return missing('the radius of the host orbit');
    const radiusM = outside.orbit.axisM;
    base = { ...base, deck: { ...base.deck, radiusM } };
    recipe = { ...recipe, numbers: { ...recipe.numbers, radiusM } };
  }
  const { deck, carrier, skin, collector, arrangement, reason, source, grown } = base;
  const { address, seed, began, joins, repairs, left, warmthK } = colony;
  if (moment < began) return failed({ kind: 'nothing-there', address, what: 'an enclosure before construction' });
  if (left !== undefined && left < began || joins.some(join => join.moment < began || !Number.isSafeInteger(join.people) || join.people <= 0) ||
      repairs.some(date => date < began || left !== undefined && date >= left))
    return refuse('history', 'Date arrivals and repairs from construction and stop repairs when the settlement is left.');
  const built = survey(base, outside, colony);
  if (!built.ok) return built;
  const measured = built.value;
  const { capacity, areaM2, spanM, inputW, lightW, support } = measured;
  const transmission = windowTransmission(collector, skin.wallM);
  const daylightW = transmission * (source === 'light' ? lightW - inputW : lightW);
  const arrived = joins.filter(join => join.moment <= moment);
  const population = arrived.reduce((sum, join) => sum + join.people, 0);
  if (population > capacity) return refuse('room', 'Increase deck area for the arriving population.');
  const lastRepair = repairs.reduce<Moment | undefined>((last, date) => date <= moment && (last === undefined || date > last) ? date : last, undefined);
  const exposed: Interior['outside'] = outside.sea && carrier.kind !== 'float' ? 'water' :
    base.roof ? 'rock' : outside.pressurePa === 0 ? 'space' : carrier.kind === 'lift' ? 'cloud' : 'air';
  function atPower(power: EnclosurePower): EnclosureSite {
    const { working, powerW, withoutPowerS } = power;
    // source: kit exposure model. Unit durability is the reference service schedule.
    const scales = durability(1, outside.lightWm2);
    const decay = unkept((withoutPowerS ?? 0) / YEAR_S, scales);
    const stop = restAt(carrier, deck.copies, outside, measured, stoppedAt(power, left), power.breachAt, scales.sealHalfLifeYears);
    const resting = stop !== undefined && stop <= moment;
    const breached = power.breachAt !== undefined && power.breachAt <= moment;
    const sealedShare = breached ? 0 : decay.pressureShare;
    const stage = !working ? loss(plan, sealedShare, resting) : !population ? 'building' :
      lastRepair !== undefined && arrived.every(join => join.moment <= lastRepair) ? 'mended' : arrived.length > 1 ? 'joined' : 'growing';
    const flooded = stage === 'flooded' || stage === 'sunk';
    const airPa = flooded ? 0 : colony.airPa * sealedShare;
    const pressurePa = flooded ? outside.pressurePa : airPa + outside.pressurePa * (1 - sealedShare);
    const location = locationAt(carrier, outside, measured, (resting ? stop : moment) - began, resting);
    const omegaRadS = measured.omegaRadS * decay.spinShare;
    const gravityMS2 = measured.omegaRadS ? rimGravityMS2(measured.gravityMS2, omegaRadS, measured.omegaRadS) :
      support.thrustN && !working ? 0 : measured.gravityMS2;
    const settlement: Settlement = {
      began, lastRepair, left, reason, carrier, skin, source, grown, location, survey: measured,
      people: working ? population : 0, stage, sealedShare,
      services: { heatOutW: working ? measured.heatW : lightW, powerInW: powerW, lightInW: lightW,
        exhaustKgS: working ? support.consumedKgS ?? 0 : 0 },
    };
    return {
      address, seed, name: base.name, recipe, shape: deck.shape, areaM2, gravityMS2, airPa, pressurePa, settlement,
      lostAt: left, powerW, working, at: here => floorAt(address, deck, here),
      interior: { deck, spanM, wallM: skin.wallM, bayM: skin.bayM, collector, arrangement, omegaRadS,
        outside: exposed, transmission },
      // source: closed garden design, half the floor in beds and half the service budget for lamps.
      landscape: () => gardenService({ temperatureK: warmthK, passiveK: outside.temperatureK, bedsM2: areaM2 / 2,
        floorM2: areaM2, lampsW: (inputW - measured.workW) / 2, daylightW, heatWm2: outside.heatWm2, flooded, sealedShare: pressurePa > 0 ? airPa / pressurePa : 0,
        waterDepthM: flooded ? deck.heightM : 0, thermalMassJPerM2K: measured.thermalMassJPerM2K }),
    };
  }
  const abandoned = left !== undefined && left <= moment;
  const site = atPower(abandoned ? { working: false, powerW: 0, withoutPowerS: seconds(moment - left) } : { working: true, powerW: inputW });
  return succeeded({ ...site, onPower: atPower });
}
