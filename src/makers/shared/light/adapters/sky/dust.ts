import { lightSpeedUmS } from '../../../../../core/physics/constants';
import type { Result } from '../../../../../core/result';
import { TAU_V_PER_H, nuOfUm, umOfNu } from '../../../../../core/physics/light/spectrum/domain';
import type { Moment } from '../../../../../universe/time/clock';
import dustIr from '../../../../cosmos/galaxy/physics/data/light/dust-ir.json';
import { DUST_BETA, dustOptics } from '../../../../../core/physics/light/spectrum/opacity';
import { dustTail, spinningDust } from '../../../../cosmos/galaxy/physics/spectrum/sources';
import {
  WATTS_PER_ERG_S,
  integrateBandMean,
  integrateBandWatts,
  type SpectralBand,
} from '../../../../../core/physics/light/spectrum/bands';
import type { LightFault } from '../../../../../core/physics/light/spectrum/fault';
import {
  buildGivesReading,
  buildTakesReading,
  partitionVolumeSlab,
  type EmissionPart,
  type GivesReading,
  type TakesReading,
} from '../../reading';
import type { DustCloudRecord } from '../../records';

// source: Draine & Li 2007 absorbed power per H at U = 1 (4.47e-24 erg/s) over tau_V per H (4.88e-22 cm^2), matching spectrum/passband.ts P1_PER_TAU.
const P1_PER_TAU_ERG_S_CM2 = 4.47e-24 / TAU_V_PER_H;
const LAMBDA_LN = dustIr.lambdaUm.map(Math.log);
const Q_PAH_DEFAULT = Math.max(0, dustIr.qPAH.indexOf(0.025));

function lerpSorted(xs: readonly number[], ys: readonly number[], x: number): number {
  let i = 1;
  while (i < xs.length - 1 && xs[i]! < x) i++;
  const f = (x - xs[i - 1]!) / (xs[i]! - xs[i - 1]!);
  return ys[i - 1]! + f * (ys[i]! - ys[i - 1]!);
}

// source: Draine & Li 2007 (ApJ 657, 810) PAH + silicate/graphite IR emission per unit absorbed power (Hz^-1), extended past 1 mm by kappa ~ nu^beta Planck tail.
function dl07PerAbsorbedWattHz(nuHz: number, heatingU: number): number {
  const um = umOfNu(nuHz);
  if (um < dustIr.lambdaUm[0]!) return 0;
  const lu = Math.min(Math.max(Math.log10(Math.max(heatingU, 0.01)), dustIr.log10U[0]!), 3);
  let idx = 1;
  while (idx < dustIr.log10U.length - 1 && dustIr.log10U[idx]! < lu) idx++;
  const frac = (lu - dustIr.log10U[idx - 1]!) / (dustIr.log10U[idx]! - dustIr.log10U[idx - 1]!);
  const table = dustIr.log10LnuPerP;
  const atLnUm = (lnUm: number) =>
    10 **
    ((1 - frac) * lerpSorted(LAMBDA_LN, table[idx - 1]![Q_PAH_DEFAULT]!, lnUm) +
      frac * lerpSorted(LAMBDA_LN, table[idx]![Q_PAH_DEFAULT]!, lnUm));
  if (um <= 1000) return atLnUm(Math.log(um));
  const dustTempK = 18 * 10 ** (lu / 5.7);
  return atLnUm(Math.log(1000)) * dustTail(nuHz, nuOfUm(1000), dustTempK, DUST_BETA);
}

export function dustGives(
  r: DustCloudRecord,
  moment: Moment,
  band: SpectralBand,
): Result<GivesReading, LightFault> {
  const areaM2 = Math.max(0, r.areaM2);
  const areaCm2 = areaM2 * 1e4;
  const tauV = Math.max(0, r.tauV);
  const u = Math.max(0, r.heatingU);

  if (!(tauV > 0) || !(areaM2 > 0) || !(u > 0)) {
    return buildGivesReading({
      address: r.address,
      family: 'dust',
      band,
      moment,
      areaM2,
      parts: [],
      darkBecause:
        tauV <= 0
          ? 'Dark, because no dust column is present at this address (tau_V = 0)'
          : 'Dark, because unheated dust (U = 0) emits zero thermal or luminescence power',
    });
  }

  const absorbedPowerW = WATTS_PER_ERG_S * areaCm2 * tauV * P1_PER_TAU_ERG_S_CM2 * u;
  const dustTempK = 18 * 10 ** (Math.log10(Math.max(u, 0.1)) / 5.7);
  const parts: EmissionPart[] = [];

  const thermalAndPah = integrateBandWatts(band, nuHz => absorbedPowerW * dl07PerAbsorbedWattHz(nuHz, u));
  if (thermalAndPah.watts > 0) {
    parts.push({
      name: 'PAH and thermal grain emission',
      family: 'dust',
      mechanism: 'Draine & Li 2007 PAH aromatic bands and modified-blackbody silicate/carbon continuum',
      direction: 'isotropic',
      watts: thermalAndPah.watts,
      temperatureK: dustTempK,
      basis: band.umHi <= 1000 ? 'measured' : 'extrapolated',
      source: 'Draine & Li 2007 (dust-ir.json) + Li & Draine 2001 beta = 1.68',
    });
  }

  // source: Planck Collaboration XXV 2015 (arXiv:1506.06660) anomalous microwave spinning dust peaking at 21 GHz.
  const spin = integrateBandWatts(band, nuHz => {
    if (nuHz < 1e8 || nuHz > 3e12) return 0;
    return WATTS_PER_ERG_S * 4 * Math.PI * spinningDust(nuHz) * tauV * areaCm2;
  });
  if (spin.watts > 0) {
    parts.push({
      name: 'Spinning dust (AME)',
      family: 'dust',
      mechanism: 'Rotational electric-dipole microwave emission from ultra-small spinning grains',
      direction: 'isotropic',
      watts: spin.watts,
      basis: 'measured',
      source: 'Planck 2015 XXV (makers/cosmos/galaxy/physics/spectrum/sources.ts spinningDust)',
    });
  }

  if (r.uvIlluminated ?? true) {
    // source: Extended Red Emission photoluminescence at 0.6441 um, ~1.8% of absorbed UV/blue power (Gordon, Witt & Friedmann 1998; Chellew et al. 2022; makers/cosmos/galaxy/spectrum/spectra.ts RED_GLOW).
    const erePowerW = 0.018 * absorbedPowerW;
    const ereCenterUm = 0.6441;
    const ereWidthUm = 0.0968;
    const ere = integrateBandWatts(band, nuHz => {
      const um = umOfNu(nuHz);
      if (um < 0.45 || um > 0.95) return 0;
      const shape = Math.exp(-Math.PI * ((um - ereCenterUm) / ereWidthUm) ** 2) * ((um * um) / lightSpeedUmS);
      const norm = (ereWidthUm * ereCenterUm * ereCenterUm) / lightSpeedUmS;
      return (erePowerW * shape) / norm;
    });
    if (ere.watts > 0) {
      parts.push({
        name: 'Extended red emission (ERE)',
        family: 'dust',
        mechanism: 'Photoluminescence of UV-excited carbonaceous/silicate dust grains around 644 nm',
        direction: 'isotropic',
        watts: ere.watts,
        basis: 'measured',
        source: 'Gordon et al. 1998 + Chellew et al. 2022 (makers/cosmos/galaxy/spectrum/spectra.ts RED_GLOW)',
      });
    }
  }

  return buildGivesReading({
    address: r.address,
    family: 'dust',
    band,
    moment,
    areaM2,
    parts,
    darkBecause: `Dark, because solid dust grains (${dustTempK.toFixed(1)} K; sublimate above ~1800 K) emit no UV, X-ray or gamma-ray photons and fade below 100 MHz`,
    monochromaticWattsPerHz: absorbedPowerW * dl07PerAbsorbedWattHz(Math.sqrt(band.nuLoHz * band.nuHiHz), u),
  });
}

export function dustTakes(
  r: DustCloudRecord,
  band: SpectralBand,
): Result<TakesReading, LightFault> {
  const tauV = Math.max(0, r.tauV);
  const rV = r.rV ?? 3.1;
  const nuMid = Math.sqrt(band.nuLoHz * band.nuHiHz);
  const optMid = dustOptics(nuMid, rV);
  const meanTau = integrateBandMean(band, nuHz => tauV * dustOptics(nuHz, rV).k);
  const meanAlbedo = integrateBandMean(band, nuHz => dustOptics(nuHz, rV).albedo);
  const meanG = integrateBandMean(band, nuHz => dustOptics(nuHz, rV).g);
  const part = partitionVolumeSlab(meanTau, meanAlbedo, meanG);

  return buildTakesReading({
    address: r.address,
    family: 'dust',
    band,
    ...part,
    opticalDepth: meanTau,
    basis: optMid.basis,
    source: 'core/physics/light/spectrum/opacity.ts dustOptics (WD01/D03 + Bethell & Bergin 2011 + Draine 2003 X-ray halos)',
    reason:
      meanTau > 2
        ? `Optically thick dust column (tau = ${meanTau.toFixed(2)}) absorbs and scatters incident light`
        : meanTau < 1e-3
          ? `Dust is nearly transparent in '${band.id}' (tau = ${meanTau.toExponential(2)})`
          : `Dust attenuates and scatters '${band.id}' (tau = ${meanTau.toFixed(3)}, albedo = ${meanAlbedo.toFixed(2)})`,
  });
}
