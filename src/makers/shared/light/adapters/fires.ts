import { lightSpeedUmS } from '../../../../core/physics/constants';
import type { Result } from '../../../../core/result';
import { evOfNu, umOfNu } from '../../../../core/physics/light/spectrum/domain';
import type { Moment } from '../../../../universe/time/clock';
import { integrateBandMean, integrateBandWatts, planckRadianceSiWPerM2SrHz } from '../../../../core/physics/light/spectrum/bands';
import type { SpectralBand, SpectralLine } from '../../../../core/physics/light/spectrum/bands';
import type { LightFault } from '../../../../core/physics/light/spectrum/fault';
import {
  buildGivesReading,
  buildTakesReading,
  partitionVolumeSlab,
  type EmissionPart,
  type GivesReading,
  type TakesReading,
} from '../reading';
import type { FireRecord } from '../records';

// source: Modest 2013, Radiative Heat Transfer ch. 12: Rayleigh-limit carbonaceous soot absorption tau(um) = tau_V * (0.55 / um)^1.22.
function sootOpticalDepthAtNu(nuHz: number, tauV: number): number {
  if (!(tauV > 0)) return 0;
  const um = umOfNu(nuHz);
  const eV = evOfNu(nuHz);
  if (eV >= 13.6) return tauV * 0.05 * Math.max(eV / 100, 0.2) ** -2.5;
  if (um > 500) return tauV * (0.55 / 500) ** 1.22 * (500 / um) ** 1.5;
  return tauV * Math.pow(0.55 / Math.max(um, 0.08), 1.22);
}

export function fireGives(
  r: FireRecord,
  moment: Moment,
  band: SpectralBand,
): Result<GivesReading, LightFault> {
  const areaM2 = Math.max(0, r.areaM2);
  if (!(areaM2 > 0) || (!(r.flameTemperatureK > 0) && !((r.emberTemperatureK ?? 0) > 0))) {
    return buildGivesReading({
      address: r.address,
      family: 'fires',
      band,
      moment,
      areaM2,
      parts: [],
      darkBecause: 'Dark, because no active combustion or molten lava stands at this address',
    });
  }

  const emberK = r.emberTemperatureK ?? (r.fireKind === 'lava-fissure' ? 1350 : 980);
  const flameK = Math.max(emberK, r.flameTemperatureK);
  const sootTauV = Math.max(0, r.sootOpticalDepthV);
  const parts: EmissionPart[] = [];

  const emberBed = integrateBandWatts(band, nuHz => {
    const flameTau = sootOpticalDepthAtNu(nuHz, sootTauV);
    const transThroughFlame = flameTau > 700 ? 0 : Math.exp(-flameTau);
    const charEmissivity = 0.94;
    return areaM2 * Math.PI * charEmissivity * transThroughFlame * planckRadianceSiWPerM2SrHz(nuHz, emberK);
  });
  if (emberBed.watts > 0) {
    parts.push({
      name: r.fireKind === 'lava-fissure' ? 'Molten lava fissure core' : 'Glowing char and ember bed',
      family: 'fires',
      mechanism: 'High-emissivity solid char/silicate melt Planck thermal continuum',
      direction: 'hemisphere',
      watts: emberBed.watts,
      temperatureK: emberK,
      basis: 'measured',
      source: 'Modest 2013 char/melt thermal emission + makers/land/terrain/lava-places',
    });
  }

  if (sootTauV > 0) {
    const flameSoot = integrateBandWatts(band, nuHz => {
      const tau = sootOpticalDepthAtNu(nuHz, sootTauV);
      const emissivity = 1 - (tau > 700 ? 0 : Math.exp(-tau));
      return areaM2 * Math.PI * emissivity * planckRadianceSiWPerM2SrHz(nuHz, flameK);
    });
    if (flameSoot.watts > 0) {
      parts.push({
        name: 'Sooty luminous flame plume',
        family: 'fires',
        mechanism: 'Rayleigh-limit incandescent soot particles in hot combustion gas',
        direction: 'isotropic',
        watts: flameSoot.watts,
        temperatureK: flameK,
        basis: 'theory',
        source: 'Modest 2013 Radiative Heat Transfer soot kappa ~ lambda^-1.22',
      });
    }
  }

  if (r.fireKind !== 'lava-fissure') {
    // source: Biomass fire potassium doublet (766.5/769.9 nm) and hot CO2 4.26 um vibrational spike (Wooster et al. 2021, RSE 267, 112694).
    const kDoubletHz = lightSpeedUmS / 0.7682;
    const co2BandHz = lightSpeedUmS / 4.26;
    const flameLines: SpectralLine[] = [
      { name: 'K I 766.5/769.9 nm biomass flame doublet', nuCenterHz: kDoubletHz, sigmaHz: kDoubletHz * 0.004, totalWatts: areaM2 * 45 },
      { name: 'Hot CO2 4.26 um combustion band', nuCenterHz: co2BandHz, sigmaHz: co2BandHz * 0.03, totalWatts: areaM2 * 650 },
    ];
    const gasBands = integrateBandWatts(band, () => 0, flameLines);
    if (gasBands.watts > 0) {
      parts.push({
        name: 'Flame potassium and CO2 gas bands',
        family: 'fires',
        mechanism: 'Thermally excited alkali K I doublet and CO2 4.3 um asymmetric stretch',
        direction: 'isotropic',
        watts: gasBands.watts,
        temperatureK: flameK,
        basis: 'measured',
        source: 'Wooster et al. 2021 wildfire spectroscopy',
      });
    }
  }

  return buildGivesReading({
    address: r.address,
    family: 'fires',
    band,
    moment,
    areaM2,
    parts,
    darkBecause: `Dark, because combustion and lava temperatures (${Math.round(flameK)} K) emit zero extreme-UV, X-ray or gamma-ray photons in '${band.id}'`,
  });
}

export function fireTakes(
  r: FireRecord,
  band: SpectralBand,
): Result<TakesReading, LightFault> {
  const totalTauV = Math.max(0, r.sootOpticalDepthV + (r.smokeColumnTauV ?? 1.5 * r.sootOpticalDepthV));
  const meanTau = integrateBandMean(band, nuHz => sootOpticalDepthAtNu(nuHz, totalTauV));
  const umMid = umOfNu(Math.sqrt(band.nuLoHz * band.nuHiHz));
  // source: Fresh black-carbon flame soot has low single-scatter albedo (~0.22), organic smoke ~0.65 in visible, dropping to ~0 in IR (Bond & Bergstrom 2006).
  const singleAlbedo = umMid <= 2.5 ? ((r.smokeColumnTauV ?? 0) > r.sootOpticalDepthV ? 0.62 : 0.24) : 0.02;
  const part = partitionVolumeSlab(meanTau, singleAlbedo, 0.55);

  return buildTakesReading({
    address: r.address,
    family: 'fires',
    band,
    ...part,
    opticalDepth: meanTau,
    basis: 'measured',
    source: 'Bond & Bergstrom 2006 soot optics + Modest 2013',
    reason:
      meanTau < 0.05
        ? `Smoke and flame are transparent in '${band.id}' (tau = ${meanTau.toExponential(2)}), allowing mid-IR/radio viewing through smoke`
        : `Soot and smoke column attenuates '${band.id}' (tau = ${meanTau.toFixed(2)})`,
  });
}
