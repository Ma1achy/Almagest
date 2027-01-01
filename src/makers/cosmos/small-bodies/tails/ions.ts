import { exp, pow, whole } from '../../../../core/math/det';
import { len, type Vector3 } from '../../../../core/math/vec';
import { carbonMonoxideIce, waterIce } from '../../../../core/physics/matter/sublimation';
import { AU } from '../../../../universe/systems/record';
import { CO_LIFETIME_1AU_S, comesOff, dioxideToWater, ionAxis, WATER_LIFETIME_1AU_S } from '../comet';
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
// source: arXiv:2209.09985 for how much CO2 there is; arXiv:1203.0723 table 1, sunlight sets CO free from it 1.2e-6 times a second at 1 au, and arXiv:2008.08430 makes ions of it .655e-6 times
const FREES_CO = 1.2 / (1.2 + .655);
// source: arXiv:2008.08430 table of reactions (Anicich 1993), H2O+ gives a proton to the next water it meets, 1.85e-15 m3/s at 300 K; the others are taken to do so as fast
const MEETS_M3S = 1.85e-15;
// source: arXiv:2211.03868 section 4.3, the cometopause lies at 6e4 km for 1e30 molecules a second and at 800 km for 5e27, and the power between them
const PAUSE_M = 6e7, PAUSE_PER_S = 1e30, PAUSE_POWER = .815;

export function ionTail(ask: TailAsk): IonTail {
  const distanceM = len(ask.fromStarM), { waterKgS, carbonMonoxideKgS, gasMs } = comesOff(ask, distanceM);
  const water = waterKgS / waterIce.moleculeKg, carbonMonoxide = carbonMonoxideKgS / carbonMonoxideIce.moleculeKg, far = whole(distanceM / AU, 2);
  const monoxideWithinM = gasMs * CO_LIFETIME_1AU_S * far, waterWithinM = gasMs * WATER_LIFETIME_1AU_S * far;
  const pauseM = PAUSE_M * pow((water + carbonMonoxide) / PAUSE_PER_S, PAUSE_POWER);
  // source: OURS after the rate above, an ion made nearer than this meets a water molecule while it goes out with the gas; past the cometopause the wind takes it along too fast for that
  const lostWithinM = Math.min(MEETS_M3S * water / (4 * Math.PI * gasMs * gasMs), pauseM), leaves = (madeWithinM: number) => exp(-lostWithinM / madeWithinM);
  return {
    axis: inTailAxes(tailAxes(ask), ionAxis(ask)),
    carbonMonoxidePerS: leaves(monoxideWithinM) * (carbonMonoxide + FREES_CO * (ask.dioxideToWater ?? dioxideToWater(ask.seed)) * water) * (1 - exp(-CARBON_MONOXIDE_ION_PER_S * CO_LIFETIME_1AU_S)),
    waterPerS: leaves(waterWithinM) * water * (1 - exp(-WATER_ION_PER_S * WATER_LIFETIME_1AU_S)),
    // source: Ershkovich, Niedner & Brandt 1982, ApJ 262, 396, the rays of a tail fold in on its axis; OURS, they bring the ions made far out along, so that CO+ stands as near to it as H2O+
    madeWithinM: waterWithinM,
    pauseM,
    waterMoleculesPerS: water,
    leastMs: gasMs,
  };
}
