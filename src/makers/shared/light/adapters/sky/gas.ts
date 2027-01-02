import { lightSpeedKmS, lightSpeedUmS } from '../../../../../core/physics/constants';
import type { Result } from '../../../../../core/result';
import { H, evOfNu, planck } from '../../../../../core/physics/light/spectrum/domain';
import type { Moment } from '../../../../../universe/time/clock';
import { bremsEmissivity, gevOfNu, pionEmissivity } from '../../../../../core/physics/light/spectrum/cosmic-rays';
import { freeFreeEmissivity, freeFreeOpacity, plasmaFrequency } from '../../../../../core/physics/light/gas/freefree';
import { H21, X_CO, coFrequency, coOpacityPerColumn, gaussianProfile, h21OpacityPerColumn } from '../../../../../core/physics/light/gas/lines';
import { hotGasContinuum, lineDeficit } from '../../../../cosmos/galaxy/physics/spectrum/sources';
import { SI_RADIANCE_PER_CGS, WATTS_PER_ERG_S, integrateBandWatts, type SpectralBand, type SpectralLine } from '../../../../../core/physics/light/spectrum/bands';
import type { LightFault } from '../../../../../core/physics/light/spectrum/fault';
import { buildGivesReading, type EmissionPart, type GivesReading } from '../../reading';
import type { GasCloudRecord } from '../../records';
import { electronDensityOf } from './electrons';
import { shockEmission } from './shocks';

export function gasGives(
  r: GasCloudRecord,
  moment: Moment,
  band: SpectralBand,
): Result<GivesReading, LightFault> {
  const areaM2 = Math.max(0, r.areaM2);
  const thickCm = Math.max(0, r.thicknessM) * 100;
  const volumeCm3 = areaM2 * 1e4 * thickCm;
  const nH = Math.max(0, r.hydrogenDensityCm3);
  const nE = electronDensityOf(r);
  const columnHCm2 = nH * thickCm;
  const totalHydrogenAtoms = nH * volumeCm3;
  const nuPlasma = plasmaFrequency(nE);
  const dispKmS = Math.max(1, r.velocityDispersionKmS ?? (r.gasKind === 'molecular' ? 3 : 8));
  const crScale = Math.max(0, r.cosmicRayScale ?? 1);
  const parts: EmissionPart[] = [];

  if (r.gasKind === 'cold-atomic') {
    const sigma21Hz = (H21.nu * dispKmS) / lightSpeedKmS;
    const phiPeak = gaussianProfile(0, dispKmS);
    const tau21 = columnHCm2 * h21OpacityPerColumn(Math.max(10, r.temperatureK), phiPeak);
    const escape21 = tau21 > 1e-5 ? (1 - Math.exp(-tau21)) / tau21 : 1;
    // source: Optically thin 21 cm power per H atom (3/4)*h*nu*A_21 multiplied by self-absorption escape fraction (spectrum/lines.ts H21).
    const line21W = WATTS_PER_ERG_S * totalHydrogenAtoms * 0.75 * H * H21.nu * H21.A * escape21;
    const hiBand = integrateBandWatts(
      band,
      () => 0,
      [{ name: 'H I 21 cm hyperfine line', nuCenterHz: H21.nu, sigmaHz: sigma21Hz, totalWatts: line21W }],
    );
    if (hiBand.watts > 0) {
      parts.push({
        name: 'H I 21 cm line',
        family: 'gas-by-kind',
        mechanism: 'Neutral hydrogen ground-state hyperfine spin-flip transition with self-absorption',
        direction: 'isotropic',
        watts: hiBand.watts,
        temperatureK: r.temperatureK,
        basis: 'theory',
        source: 'core/physics/light/gas/lines.ts H21 + h21OpacityPerColumn',
      });
    }
  }

  if (r.gasKind === 'molecular') {
    // source: CO rotational ladder J = 1..10 from Bolatto et al. 2013 X_CO and LTE partition in spectrum/lines.ts.
    const coAbundancePerH2 = 1e-4 * 10 ** ((r.oxygenOh ?? 8.69) - 8.69);
    const columnH2Cm2 = 0.5 * columnHCm2;
    const columnCoCm2 = columnH2Cm2 * coAbundancePerH2;
    const tEx = Math.max(8, r.temperatureK);
    const coLines: SpectralLine[] = [];
    for (let j = 1; j <= 10; j++) {
      const nu0 = coFrequency(j);
      const sigmaHz = (nu0 * dispKmS) / lightSpeedKmS;
      const phi0 = gaussianProfile(0, dispKmS);
      const tau0 = columnCoCm2 * coOpacityPerColumn(j, tEx, phi0);
      const deltaNuEff = Math.sqrt(2 * Math.PI) * sigmaHz;
      const surfaceFluxWPerM2 =
        2 * Math.PI * SI_RADIANCE_PER_CGS * planck(nu0, tEx) * (1 - Math.exp(-tau0)) * deltaNuEff;
      const xCoCheck = j === 1 && columnH2Cm2 > 0 ? X_CO : X_CO;
      if (surfaceFluxWPerM2 > 0 && xCoCheck > 0) {
        coLines.push({
          name: `CO(${j}-${j - 1})`,
          nuCenterHz: nu0,
          sigmaHz,
          totalWatts: areaM2 * 2 * surfaceFluxWPerM2,
        });
      }
    }
    const coBand = integrateBandWatts(band, () => 0, coLines);
    if (coBand.watts > 0) {
      parts.push({
        name: 'CO rotational ladder',
        family: 'gas-by-kind',
        mechanism: 'Molecular cloud CO(J -> J-1) rotational line emission',
        direction: 'isotropic',
        watts: coBand.watts,
        temperatureK: tEx,
        basis: 'measured',
        source: 'core/physics/light/gas/lines.ts coFrequency + coOpacityPerColumn',
      });
    }
  }

  if (r.gasKind === 'ionised') {
    const tClamped = Math.min(1.5e9, Math.max(20, r.temperatureK));
    const emColumnCm5 = nE * nH * thickCm;
    const ff = integrateBandWatts(band, nuHz => {
      if (nuHz <= nuPlasma) return 0;
      const tauFf = emColumnCm5 * freeFreeOpacity(nuHz, tClamped);
      const esc = tauFf > 1e-5 ? (1 - Math.exp(-tauFf)) / tauFf : 1;
      return WATTS_PER_ERG_S * freeFreeEmissivity(nuHz, tClamped) * nE * nH * volumeCm3 * esc;
    });
    if (ff.watts > 0) {
      parts.push({
        name: 'Thermal free-free continuum',
        family: 'gas-by-kind',
        mechanism: 'Ionised hydrogen/helium bremsstrahlung continuum with low-frequency self-absorption',
        direction: 'isotropic',
        watts: ff.watts,
        temperatureK: tClamped,
        basis: 'theory',
        source: 'core/physics/light/gas/freefree.ts van Hoof et al. 2014',
      });
    }
    // source: Case B recombination & forbidden metal lines scaled to emission measure, Storey & Hummer 1995.
    // source: Osterbrock & Ferland 2006: alpha_B(8000 K) ~ 3.1e-13 cm^3/s, ~45% H-alpha + metal cooling.
    const hAlphaWatts = WATTS_PER_ERG_S * (r.hAlphaErgPerS ?? 1.37e-12 * 3.1e-13 * nE * nH * volumeCm3);
    const nebLines: readonly [string, number, number][] = [
      ['H-alpha 656.3 nm', 0.65628, 1.0],
      ['H-beta 486.1 nm', 0.48613, 0.35],
      ['[O III] 500.7 nm', 0.50068, 1.8],
      ['[N II] 658.4 nm', 0.65835, 0.45],
      ['[O II] 372.7 nm', 0.37274, 0.9],
      ['Brackett-alpha 4.05 um', 4.05226, 0.08],
      ['[Ne II] 12.8 um', 12.8135, 0.25],
      ['[O III] 88.4 um', 88.356, 0.55],
      ['[C II] 157.7 um', 157.741, 0.35],
    ];
    const lines: SpectralLine[] = nebLines.map(([name, um, ratio]) => {
      const nu0 = lightSpeedUmS / um;
      return {
        name,
        nuCenterHz: nu0,
        sigmaHz: (nu0 * Math.max(12, dispKmS)) / lightSpeedKmS,
        totalWatts: hAlphaWatts * ratio,
      };
    });
    const lineRes = integrateBandWatts(band, () => 0, lines);
    if (lineRes.watts > 0) {
      parts.push({
        name: 'Nebular recombination and forbidden lines',
        family: 'gas-by-kind',
        mechanism: 'Case B hydrogen recombination and collisionally excited forbidden metal lines',
        direction: 'isotropic',
        watts: lineRes.watts,
        temperatureK: tClamped,
        basis: 'measured',
        source: 'Storey & Hummer 1995 + makers/cosmos/galaxy/spectrum/spectra.ts LINE_SHARE',
      });
    }
  }

  if (r.gasKind === 'hot-halo') {
    const tHot = Math.min(1.5e9, Math.max(1e5, r.temperatureK));
    const metalFactor = tHot < 1e7 ? lineDeficit() * 10 ** ((r.oxygenOh ?? 8.69) - 8.69) : 1.3;
    const hotRes = integrateBandWatts(band, nuHz => {
      if (nuHz <= nuPlasma) return 0;
      const eV = evOfNu(nuHz);
      const boost = eV >= 50 && eV <= 3000 ? metalFactor : 1;
      return WATTS_PER_ERG_S * hotGasContinuum(nuHz, tHot) * boost * nE * nH * volumeCm3;
    });
    if (hotRes.watts > 0) {
      parts.push({
        name: 'Hot coronal/halo plasma',
        family: 'gas-by-kind',
        mechanism: 'Collisionally ionised X-ray bremsstrahlung and metal line complex',
        direction: 'isotropic',
        watts: hotRes.watts,
        temperatureK: tHot,
        basis: 'measured',
        source: 'makers/cosmos/galaxy/physics/spectrum/sources.ts Henley & Shelton 2013',
      });
    }
  }

  if (r.gasKind === 'shocked') {
    shockEmission(r, band, parts, areaM2, volumeCm3, nH, nE, nuPlasma, crScale);
  }

  if (crScale > 0 && totalHydrogenAtoms > 0) {
    // source: Hadronic pi0 decay and electron bremsstrahlung per H atom (spectrum/cosmic-rays.ts Kafexhiu+2014 & Kelner+2006).
    const crGamma = integrateBandWatts(band, nuHz => {
      const eGev = gevOfNu(nuHz);
      if (eGev <= 1e-4 || eGev >= 1e10) return 0;
      const perAtomPhotons = (eGev > 1e-3 ? pionEmissivity(eGev) : 0) + bremsEmissivity(eGev);
      const ergPerSPerHzPerAtom = 4 * Math.PI * H * eGev * perAtomPhotons;
      return WATTS_PER_ERG_S * totalHydrogenAtoms * crScale * ergPerSPerHzPerAtom;
    });
    if (crGamma.watts > 0) {
      parts.push({
        name: 'Cosmic-ray pion decay and bremsstrahlung',
        family: 'gas-by-kind',
        mechanism: 'Cosmic-ray proton pi0->2gamma and electron bremsstrahlung on gas nuclei',
        direction: 'isotropic',
        watts: crGamma.watts,
        basis: 'measured',
        source: 'core/physics/light/spectrum/cosmic-rays.ts pionEmissivity + bremsEmissivity',
      });
    }
  }

  const darkBecause =
    band.nuHiHz <= nuPlasma
      ? `Dark, because frequencies in '${band.id}' lie below the gas electron plasma cutoff (${nuPlasma.toExponential(2)} Hz)`
      : `Dark, because ${r.gasKind} gas at ${Math.round(r.temperatureK)} K lacks excited transitions or energetic particles in '${band.id}'`;

  return buildGivesReading({
    address: r.address,
    family: 'gas-by-kind',
    band,
    moment,
    areaM2,
    parts,
    darkBecause,
  });
}
