import { exp, pow, whole } from '../../../../core/math/det';
import { len, type Vector3 } from '../../../../core/math/vec';
import { carbonMonoxideIce, waterIce } from '../../../../core/physics/matter/sublimation';
import { AU } from '../../../../universe/systems/record';
import { CO_LIFETIME_1AU_S, comesOff, ionAxis, WATER_LIFETIME_1AU_S } from '../comet';
import { inTailAxes, tailAxes, type TailAsk } from './axes';

export interface IonTail {
  readonly axis: Vector3;
  readonly carbonMonoxidePerS: number;
  readonly waterPerS: number;
  readonly madeWithinM: number;
  readonly pauseM: number;
  readonly waterMoleculesPerS: number;
  readonly leastMs: number;
}

// source: photoionisation at 1 au, H2O 3.31e-7 /s (arXiv:2008.08430 table of rates, quiet Sun) and CO 6e-7 /s (arXiv:2104.01035 table C.1)
const WATER_ION_PER_S = 3.31e-7, CARBON_MONOXIDE_ION_PER_S = 6e-7;
// source: arXiv:2211.03868 section 4.3, the cometopause lies at 6e4 km for 1e30 molecules a second and at 800 km for 5e27, and the power between them
const PAUSE_M = 6e7, PAUSE_PER_S = 1e30, PAUSE_POWER = .815;

export function ionTail(ask: TailAsk): IonTail {
  const distanceM = len(ask.fromStarM), { waterKgS, carbonMonoxideKgS, gasMs } = comesOff(ask, distanceM);
  const water = waterKgS / waterIce.moleculeKg, carbonMonoxide = carbonMonoxideKgS / carbonMonoxideIce.moleculeKg;
  return {
    axis: inTailAxes(tailAxes(ask), ionAxis(ask)),
    carbonMonoxidePerS: carbonMonoxide * (1 - exp(-CARBON_MONOXIDE_ION_PER_S * CO_LIFETIME_1AU_S)),
    waterPerS: water * (1 - exp(-WATER_ION_PER_S * WATER_LIFETIME_1AU_S)),
    madeWithinM: gasMs * CO_LIFETIME_1AU_S * whole(distanceM / AU, 2),
    pauseM: PAUSE_M * pow((water + carbonMonoxide) / PAUSE_PER_S, PAUSE_POWER),
    waterMoleculesPerS: water,
    leastMs: gasMs,
  };
}
