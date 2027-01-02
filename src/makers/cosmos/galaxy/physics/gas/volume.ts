import * as det from '../../../../../core/math/det';
import { PC_PER_KPC } from '../../../../../core/physics/frames/coordinates';
import { footprint } from './footprint';
import { add, scale } from '../../../../../core/math/vec';
import type { Vec3 } from '../../../../../core/physics/frames/coordinates';
import { failed, succeeded } from '../../../../../core/result';
import type { Answer } from '../../../../../universe/address/faces';
import type { Moment } from '../../../../../universe/time/clock';
import type { GalaxyLaws } from '../../laws/face';
import { galaxyAt } from '../../laws/place';
import { H_CM3_PER_MSUN_PC3 } from '../../laws/types';
import type { GasPlace } from '../nebular/gives';
import { inKiloparsecs, reading } from '../reading';

export function volumeAt(laws: GalaxyLaws, moment: Moment, atPc: Vec3, cellPc: number): Answer<GasPlace> {
  if (!(cellPc > 0 && Number.isFinite(det.whole(cellPc, 3))) || !atPc.every(Number.isFinite)) {
    return failed({ kind: 'outside-law', law: 'gas', says: 'Give a positive cell width in parsecs.' });
  }
  let atomic = 0, molecular = 0, ionised = 0, small = 0, large = 0, verySmall = 0;
  let mass = 0, heat = 0, dark = 0, light = 0, stars = 0, magnetic = 0, cosmic = 0;
  let flow: Vec3 = [0, 0, 0];
  const centre = inKiloparsecs(atPc);
  for (const { pointKpc, share } of footprint(laws.record.shape, centre, cellPc / PC_PER_KPC, true)) {
    const sample = reading(galaxyAt(laws, pointKpc, moment));
    if (!sample.ok) return sample;
    const { gas, dust, warmth, turning, pull, stars: population, magneticField, cosmicRays } = sample.value;
    atomic += share * gas.atomicMsunPc3;
    molecular += share * gas.molecularMsunPc3;
    ionised += share * gas.ionisedMsunPc3;
    mass += share * gas.totalMsunPc3;
    verySmall += share * dust.verySmallMsunPc3;
    small += share * dust.smallMsunPc3;
    large += share * dust.largeMsunPc3;
    heat += share * gas.totalMsunPc3 * warmth.massWeightedGasK;
    flow = add(flow, turning.velocityKmS, share * gas.totalMsunPc3);
    dark += share * pull.darkDensityMsunPc3;
    stars += share * population.numberPerPc3;
    light += share * population.lightLsunPc3;
    magnetic += share * magneticField.totalMicroG;
    cosmic += share * cosmicRays.energyDensityEvCm3;
  }
  if (!(mass > 0)) return failed({ kind: 'nothing-there', address: laws.record.address, what: 'gas in this cell' });
  const hydrogen = H_CM3_PER_MSUN_PC3;
  return succeeded({
    gasMsunPc3: mass, atomicCm3: atomic * hydrogen, molecularCm3: molecular * hydrogen, ionisedCm3: ionised * hydrogen,
    temperatureK: heat / mass, flowKmS: scale(flow, 1 / mass), dustPerGas: (verySmall + small + large) / mass,
    verySmallDustMsunPc3: verySmall, smallDustMsunPc3: small, largeDustMsunPc3: large,
    darkMsunPc3: dark, starsPerPc3: stars, lightLsunPc3: light,
    magneticMicroG: magnetic, cosmicEvCm3: cosmic,
  });
}
