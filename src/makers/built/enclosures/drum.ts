import { diatomicHeatRatio } from '../../../core/physics/matter/gas-scale';
import { failed, succeeded } from '../../../core/result';
import type { EvaluatedStationWork } from '../space-works/levels';
import type { Answer } from '../../../universe/address/faces';
import { steps, YEAR_S } from '../../../universe/time/clock';
import { floorAt } from '../anywhere/deck';
import type { Deck } from '../anywhere/design';
import { gardenService } from '../anywhere/garden';
import { accelerationMS2 } from '../anywhere/section';
import { runM } from '../anywhere/survey';
import { rimGravityMS2 } from '../kit/strain';
import type { EnclosureSite, LandscapeService } from './gives';

export function fromDrum({ record, lifecycle, activePowerW }: EvaluatedStationWork): Answer<EnclosureSite> {
  const { spin, address, name, seed, recipe, medium } = record;
  const { stage, currentPressurePa: airPa, currentSpinOmegaRadS, passiveEquilibriumTempK } = lifecycle;
  if (stage === 'not-yet-begun' || stage === 'fallen') {
    return failed({ kind: 'nothing-there', address, what: 'this enclosure at this date' });
  }
  if (stage === 'building' || stage === 'breaking-up') {
    return failed({ kind: 'part-not-in-yet', what: 'the closed floor of this work at this date' });
  }
  const housing = lifecycle.activeParts?.find(part => part.kind === (spin ? 'spin-ring' : 'hull'));
  const farm = lifecycle.activeParts?.find(part => part.kind === 'farm');
  let deck: Deck;
  if (spin) {
    const { radiusM, lengthM, omegaRadS } = spin;
    if (![radiusM, lengthM, omegaRadS].every(value => Number.isFinite(value) && value > 0)) {
      return failed({ kind: 'outside-law', law: 'drum', says: 'Give a positive radius, length and design spin for the drum' });
    }
    deck = { shape: 'cylinder', radiusM, lengthM, widthM: lengthM, heightM: radiusM, copies: spin.pairedCounterRotating ? 2 : 1 };
  } else if (housing && record.crewCapacity > 0) {
    const [lengthM, widthM, heightM] = housing.boxM;
    deck = { shape: medium === 'water' ? 'sea-hull' : 'dome', lengthM, widthM, heightM, copies: 1 };
  } else return failed({ kind: 'part-not-in-yet', what: 'the landscape enclosure of this work' });
  const areaM2 = runM(deck) * deck.widthM * deck.copies;
  const gravityMS2 = spin ? rimGravityMS2(spin.rimGravityMs2, currentSpinOmegaRadS, spin.omegaRadS) : 0;
  const lostAt = stage !== 'kept' && record.abandonedAfterYears !== undefined
    ? record.foundedMoment + steps(record.abandonedAfterYears * YEAR_S) : undefined;
  return succeeded({
    address, name, seed, recipe, shape: deck.shape, areaM2, gravityMS2, lostAt,
    airPa, powerW: activePowerW, working: stage === 'kept' && activePowerW > 0,
    at: spot => floorAt(address, deck, spot),
    downAt: pointM => succeeded(accelerationMS2({ deck, omegaRadS: currentSpinOmegaRadS }, pointM, gravityMS2)),
    landscape(): Answer<LandscapeService> {
      if (!housing || !farm || medium !== 'air') return failed({ kind: 'part-not-in-yet', what: 'light, weather and soil inside this drum' });
      // source: constant-volume heat capacity of the original contained gas, pV / ((γ - 1) T).
      const thermalMassJPerM2K = record.internalPressurePa * housing.volumeM3 / ((diatomicHeatRatio - 1) * housing.temperatureK * areaM2);
      return gardenService({ thermalMassJPerM2K, waterDepthM: 0, temperatureK: housing.temperatureK, passiveK: passiveEquilibriumTempK,
        floorM2: areaM2, bedsM2: farm.areaM2, lampsW: farm.powerInW, daylightW: 0, heatWm2: housing.heatInW / areaM2,
        flooded: false, sealedShare: airPa / record.internalPressurePa });
    },
  });
}
