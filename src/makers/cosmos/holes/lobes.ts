import { pow } from '../../../core/math/det';
import { scale } from '../../../core/math/vec';
import { kiloparsecM, lightSpeedMS, solarMassKg } from '../../../core/physics/constants';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import { durationS, type Feeding } from './feeding';

export interface Lobes {
  readonly energyJ: number;
  readonly lengthKpc: number;
  readonly headsKpc: readonly [Vec3, Vec3];
  readonly meanAgeMyr: number;
  readonly radiusKpc: number;
}

// source: compact/agn.py jet_radius, parabolic to conical transition at 500000 gravitational radii.
export const jetBendRg = 5e5;
export const jetRadiusRg = (distanceRg: number) =>
  1.5 * pow(Math.min(distanceRg, jetBendRg), .58) * Math.max(1, distanceRg / jetBendRg);

export function lobesOf(history: readonly Feeding[], axis: Vec3, gravityRadiusM: number, gasSun: number, gasScaleKpc: number): Lobes {
  const now = history.at(-1)!;
  let energyJ = 0, momentJS = 0;
  for (let i = 1; i < history.length; i++) {
    const a = history[i - 1]!, b = history[i]!;
    const spanS = durationS(a.cosmicGyr, b.cosmicGyr);
    // source: time integral and first moment of linearly interpolated jet power, shared equally by two jets.
    const addedJ = (a.jetPowerW + b.jetPowerW) * spanS / 4;
    energyJ += addedJ;
    momentJS += addedJ * durationS(b.cosmicGyr, now.cosmicGyr) + (2 * a.jetPowerW + b.jetPowerW) * spanS ** 2 / 12;
  }
  // source: compact/agn.py lobe_length. Normalise rho(r) = A r^-1.5 by the gas mass inside one exponential scale length.
  const enclosedKg = gasSun * solarMassKg * (1 - 2 / Math.E);
  const densityScale = 1.5 * enclosedKg / (4 * Math.PI * pow(gasScaleKpc * kiloparsecM, 1.5));
  const ageS = energyJ > 0 ? momentJS / energyJ : 0;
  const duration = durationS(history[0]!.cosmicGyr, now.cosmicGyr);
  const causalM = duration * lightSpeedMS;
  const headM = !energyJ ? 0 : densityScale > 0 ? Math.min(causalM, 1.5 * pow(energyJ * (2 * ageS) ** 2 / densityScale, 1 / 3.5)) : causalM;
  const lengthKpc = headM / kiloparsecM;
  const radiusRg = jetRadiusRg(headM / gravityRadiusM);
  return { energyJ, lengthKpc, headsKpc: [scale(axis, lengthKpc), scale(axis, -lengthKpc)],
    meanAgeMyr: ageS / durationS(0, .001), radiusKpc: radiusRg * gravityRadiusM / kiloparsecM };
}
