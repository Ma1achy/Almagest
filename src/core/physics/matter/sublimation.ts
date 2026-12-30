import { boltzmannJK } from '../constants';
import { exp } from '../../math/det';
import { exitanceWm2, temperatureKFromFlux } from '../light/stellar';
import { type VapourRecord, saturationVapourPressurePa, waterPressurePa } from './vapour';

interface Ice {
  readonly moleculeKg: number;
  readonly latentJKg: number;
  readonly pressurePa: (temperatureK: number) => number;
}

// source: Fanale & Salvail 1984, water ice. Fray & Schmitt 2009, CO ice.
export const waterIce: Ice = {
  moleculeKg: 2.9915e-26, latentJKg: 2.83e6, pressurePa: t => waterPressurePa(t, true),
};
export const carbonMonoxideIce: Ice = {
  moleculeKg: 4.6517e-26, latentJKg: 2.13e5, pressurePa: t => 1.26e9 * exp(-764 / t),
};

// source: specific gas constant k/m.
export function volatileOf(vapour: VapourRecord): Ice {
  return {
    moleculeKg: boltzmannJK / vapour.gasConstantJKgK,
    latentJKg: vapour.latentHeatJKg,
    pressurePa: t => saturationVapourPressurePa(vapour, t),
  };
}

// source: Hertz–Knudsen mass flux into vacuum, grey emission and latent cooling in equilibrium, 53 bits in a binary64 significand.
export function sublimation(ice: Ice, absorbedWm2: number, emissivity: number) {
  if (absorbedWm2 <= 0) return { kgM2S: 0, temperatureK: 0 };
  const rate = (t: number) => ice.pressurePa(t) * Math.sqrt(ice.moleculeKg / (2 * Math.PI * boltzmannJK * t));
  let low = 0;
  let high = temperatureKFromFlux(absorbedWm2, emissivity);
  for (let i = 0; i < 53; i++) {
    const t = (low + high) / 2;
    if (exitanceWm2(t, emissivity) + ice.latentJKg * rate(t) > absorbedWm2) high = t;
    else low = t;
  }
  return { kgM2S: low > 0 ? rate(low) : 0, temperatureK: low };
}
