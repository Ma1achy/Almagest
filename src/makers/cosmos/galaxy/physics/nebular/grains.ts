import * as det from '../../../../../core/math/det';
import { parsecCm, stefanErgCm2SK4 } from '../../../../../core/physics/constants';
import { EV, planck } from '../../../../../core/physics/light/spectrum/domain';
import { dustOptics } from '../../../../../core/physics/light/spectrum/opacity';
import { ionisedShare } from './regions/front';
import type { Continuum } from './light';

// source: Draine (2011), ApJ 732, 100: 18 eV a photon that ionises, three times that power below 13.6 eV
const PHOTON_ERG = 18 * EV, BELOW = 3;
// source: every recombination ends in a Lyman-alpha photon that dust takes, Osterbrock & Ferland (2006), 0.7 of case B
const LYMAN_ERG = .7 * 10.2 * EV;
const ULTRAVIOLET_HZ = 2e15;
const absorbs = (nuHz: number) => { const { k, albedo } = dustOptics(nuHz); return k * (1 - albedo); };

const FROM_HZ = 1e11, TO_HZ = 3e14, STEPS = 96;
let nodes: readonly { readonly nuHz: number; readonly dNuHz: number; readonly k: number }[] | undefined;
const grid = () => nodes ??= Array.from({ length: STEPS }, (_, i) => {
  const dLn = det.log(TO_HZ / FROM_HZ) / STEPS, nuHz = FROM_HZ * det.exp((i + .5) * dLn);
  return { nuHz, dNuHz: nuHz * dLn, k: absorbs(nuHz) };
});
const given = (temperatureK: number) => 4 * Math.PI * grid().reduce((sum, { nuHz, dNuHz, k }) => sum + k * planck(nuHz, temperatureK) * dNuHz, 0);

// source: a grain gives back what it takes, 4 pi int k B(T) = c u k(uv)
export function grainTemperatureK(ergPerS: number, radiusPc: number): number {
  const flux = ergPerS / (4 * Math.PI * det.whole((radiusPc * parsecCm), 2)), takes = flux * absorbs(ULTRAVIOLET_HZ);
  let low = 5, high = 1500;
  for (let i = 0; i < 24; i++) {
    const middle = Math.sqrt(low * high);
    if (given(middle) < takes) low = middle; else high = middle;
  }
  return Math.sqrt(low * high);
}

const totals = new Map<number, number>();
// source: Draine (2011), the starlight that a region's dust meets, spread as the black body of its hottest star
export function starlight(photonsPerS: number, starK: number): Continuum {
  const power = photonsPerS * PHOTON_ERG * (1 + BELOW), step = 1000 * Math.round(starK / 1000);
  return { key: 'star ' + step, amount: power / (stefanErgCm2SK4 * det.whole(step, 4)), unit: nuHz => Math.PI * planck(nuHz, step) };
}

export function grainHeat(photonsPerS: number, densityCm3: number, radiusPc: number, dustToGas: number): Continuum {
  const starlight = photonsPerS * PHOTON_ERG * (1 + BELOW), ionises = ionisedShare(photonsPerS, densityCm3, dustToGas);
  const column = densityCm3 * radiusPc * parsecCm * dustToGas, depth = column * 1.6e-21;
  // source: ultraviolet cross-section a hydrogen atom, 1.6e-21 cm2, Weingartner & Draine (2001)
  const takes = photonsPerS * ((1 - ionises) * PHOTON_ERG + ionises * LYMAN_ERG) + photonsPerS * PHOTON_ERG * BELOW * -det.expm1(-depth);
  const temperatureK = Math.max(5, Math.round(grainTemperatureK(starlight, radiusPc)));
  let total = totals.get(temperatureK);
  if (total === undefined) totals.set(temperatureK, total = given(temperatureK));
  return { key: 'grains ' + temperatureK, amount: takes / total, unit: nuHz => 4 * Math.PI * absorbs(nuHz) * planck(nuHz, temperatureK) };
}
