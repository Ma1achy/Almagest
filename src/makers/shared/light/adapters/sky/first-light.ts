import { lightSpeedKmS, planckErgS } from '../../../../../core/physics/constants';
import type { Result } from '../../../../../core/result';
import { KB, T_CMB } from '../../../../../core/physics/light/spectrum/domain';
import type { Moment } from '../../../../../universe/time/clock';
import {
  integrateBandWatts,
  maxPlanckArgumentInBand,
  planckRadianceSiWPerM2SrHz,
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
import type { FirstLightRecord } from '../../records';

// source: Planck 2018 I & VI (A&A 641, A1/A6): T_0 = 2.7255 K, solar dipole beta = 369.82 km/s / c, reionisation Thomson depth tau = 0.054.
const SOLAR_DIPOLE_BETA = 369.82 / lightSpeedKmS;

function dopplerFactor(beta: number, cosine: number): number {
  const b = Math.min(0.9999, Math.max(0, beta));
  return Math.sqrt(1 - b * b) / (1 - b * Math.min(1, Math.max(-1, cosine)));
}

function sunyaevZeldovichDeltaTOverT(nuHz: number, tempK: number): number {
  const x = (planckErgS * nuHz) / (KB * tempK);
  if (x < 1e-4) return -2;
  if (x > 50) return x - 4;
  return x / Math.tanh(x / 2) - 4;
}

export function firstLightGives(
  r: FirstLightRecord,
  moment: Moment,
  band: SpectralBand,
): Result<GivesReading, LightFault> {
  const areaM2 = Math.max(0, r.areaM2);
  const z = Math.max(0, r.redshiftZ ?? 0);
  const beta = r.observerBeta ?? SOLAR_DIPOLE_BETA;
  const cosine = r.dipoleCosine ?? 0;
  const baseTempK = T_CMB * (1 + z) * dopplerFactor(beta, cosine);
  const comptonY = r.clusterComptonY ?? 0;

  const cmb = integrateBandWatts(band, nuHz => {
    const szShift = comptonY !== 0 ? 1 + comptonY * sunyaevZeldovichDeltaTOverT(nuHz, baseTempK) : 1;
    const effTempK = Math.max(0.1, baseTempK * Math.max(0.1, szShift));
    return areaM2 * Math.PI * planckRadianceSiWPerM2SrHz(nuHz, effTempK);
  });

  const parts: EmissionPart[] = [];
  if (cmb.watts > 0) {
    parts.push({
      name: 'Cosmic microwave background (first light)',
      family: 'first-light',
      mechanism:
        comptonY !== 0
          ? 'Recombination blackbody radiation with Sunyaev-Zeldovich Compton shift'
          : 'Recombination blackbody radiation from the z ~ 1090 last-scattering surface',
      direction: 'isotropic',
      watts: cmb.watts,
      temperatureK: baseTempK,
      basis: 'measured',
      source: 'Mather et al. 1994 FIRAS + Planck 2018 I (T_0 = 2.7255 K) + kinds/cosmos/primordial/background/sky.ts',
    });
  }

  const xMin = maxPlanckArgumentInBand(band, baseTempK);
  const darkBecause =
    xMin > 700
      ? `Dark, because the ${baseTempK.toFixed(4)} K recombination blackbody has h*nu / (k_B*T) = ${xMin.toExponential(2)} > 700 in '${band.id}'`
      : `Dark, because collecting area (${areaM2} m^2) is zero`;

  const midNu = Math.sqrt(band.nuLoHz * band.nuHiHz);
  return buildGivesReading({
    address: r.address,
    family: 'first-light',
    band,
    moment,
    areaM2,
    parts,
    darkBecause,
    monochromaticWattsPerHz: areaM2 * Math.PI * planckRadianceSiWPerM2SrHz(midNu, baseTempK),
  });
}

export function firstLightTakes(
  r: FirstLightRecord,
  band: SpectralBand,
): Result<TakesReading, LightFault> {
  // source: Thomson electron scattering optical depth: tau ~ 1.0 inside the z ~ 1090 recombination visibility layer, tau_reion = 0.054 across post-reionisation universe (Planck 2018 VI).
  const tauThomson = r.insideVisibilitySlab ? 1.0 : 0.054;
  const part = partitionVolumeSlab(tauThomson, 1.0, 0);
  return buildTakesReading({
    address: r.address,
    family: 'first-light',
    band,
    ...part,
    opticalDepth: tauThomson,
    basis: 'measured',
    source: 'Planck 2018 VI reionisation & recombination Thomson optical depth',
    reason: r.insideVisibilitySlab
      ? 'Thomson scattering by free electrons inside the z ~ 1090 recombination visibility slab (tau = 1.0)'
      : 'Post-reionisation intergalactic free-electron Thomson scattering (tau = 0.054)',
  });
}
