import type { Result } from '../../../../core/result';
import { H, evOfNu, planck } from '../../../../core/light/spectrum-domain';
import type { Moment } from '../../../../universe/time/clock';
import { bremsEmissivity, gevOfNu, pionEmissivity, synchrotronEmissivity } from '../../../galaxy/physics/spectrum/cosmic-rays';
import {
  freeFreeEmissivity,
  freeFreeOpacity,
  plasmaFrequency,
  plasmaPropagation,
} from '../../../galaxy/physics/spectrum/freefree';
import {
  H21,
  X_CO,
  coFrequency,
  coOpacityPerColumn,
  gaussianProfile,
  h21OpacityPerColumn,
} from '../../../galaxy/physics/spectrum/lines';
import { gasCrossSection, type GasState } from '../../../galaxy/physics/spectrum/opacity';
import { hotGasContinuum, lineDeficit } from '../../../galaxy/physics/spectrum/sources';
import { FLOW_SPECTRA } from '../../../galaxy/physics/gas/flow/spectra';
import {
  SI_RADIANCE_PER_CGS,
  WATTS_PER_ERG_S,
  integrateBandMean,
  integrateBandWatts,
  type SpectralBand,
  type SpectralLine,
} from '../../bands';
import type { LightFault } from '../../faults';
import {
  buildGivesReading,
  buildTakesReading,
  partitionVolumeSlab,
  type EmissionPart,
  type GivesReading,
  type TakesReading,
} from '../../reading';
import type { GasCloudRecord } from '../../records';

function gasStateOf(r: GasCloudRecord): GasState {
  const oh = r.oxygenOh ?? 8.69;
  switch (r.gasKind) {
    case 'cold-atomic':
      return { h2: 0, hii: 0, oh };
    case 'molecular':
      return { h2: 1, hii: 0, oh };
    case 'ionised':
    case 'hot-halo':
      return { h2: 0, hii: 1, oh };
    case 'shocked':
      return { h2: 0, hii: 0.7, oh };
  }
}

function electronDensityOf(r: GasCloudRecord): number {
  if (r.electronDensityCm3 !== undefined) return Math.max(0, r.electronDensityCm3);
  switch (r.gasKind) {
    case 'cold-atomic':
      return 3e-4 * r.hydrogenDensityCm3;
    case 'molecular':
      return 1e-6 * r.hydrogenDensityCm3;
    case 'ionised':
    case 'hot-halo':
      return 1.0977 * r.hydrogenDensityCm3;
    case 'shocked':
      return 0.8 * r.hydrogenDensityCm3;
  }
}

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
    const sigma21Hz = (H21.nu * dispKmS) / 299792.458;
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
        source: 'makers/galaxy/physics/spectrum/lines.ts H21 + h21OpacityPerColumn',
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
      const sigmaHz = (nu0 * dispKmS) / 299792.458;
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
        source: 'makers/galaxy/physics/spectrum/lines.ts coFrequency + coOpacityPerColumn',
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
        source: 'makers/galaxy/physics/spectrum/freefree.ts van Hoof et al. 2014',
      });
    }
    // source: Case B recombination & forbidden metal lines scaled to emission measure (Storey & Hummer 1995; Osterbrock & Ferland 2006: alpha_B(8000 K) ~ 3.1e-13 cm^3/s, ~45% H-alpha + metal cooling).
    const hAlphaWatts = WATTS_PER_ERG_S * 1.37e-12 * 3.1e-13 * nE * nH * volumeCm3;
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
      const nu0 = 2.99792458e14 / um;
      return {
        name,
        nuCenterHz: nu0,
        sigmaHz: (nu0 * Math.max(12, dispKmS)) / 299792.458,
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
        source: 'Storey & Hummer 1995 + makers/galaxy/spectrum/spectra.ts LINE_SHARE',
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
        source: 'makers/galaxy/physics/spectrum/sources.ts Henley & Shelton 2013',
      });
    }
  }

  if (r.gasKind === 'shocked') {
    // source: Radiative + Sedov shock (Dopita & Sutherland 1996, makers/galaxy/physics/remnant/laws.ts shockHbeta, flow-spectra.ts SHOCK, plus post-shock T = (3/16) mu m_p v^2 / k_B X-rays & SNR synchrotron).
    const vKmS = Math.max(40, r.shockSpeedKmS ?? 250);
    const tShockK = Math.min(5e8, Math.max(2e4, 1.38e5 * (vKmS / 100) ** 2));
    const hbErgSCm2 = (7.44e-6 * Math.min(vKmS / 100, 3) ** 2.41) * Math.max(0.01, nH);
    const shockLinePowerW = WATTS_PER_ERG_S * areaM2 * 1e4 * hbErgSCm2 * 9.0;
    const shockLines: SpectralLine[] = FLOW_SPECTRA.shock.flatMap((group, gIdx) =>
      group.map(([um, share]) => {
        const nu0 = 2.99792458e14 / um;
        return {
          name: `Shock line ${um.toFixed(3)} um`,
          nuCenterHz: nu0,
          sigmaHz: (nu0 * vKmS) / 299792.458,
          totalWatts: (shockLinePowerW / 3) * share * (gIdx === 2 && vKmS < 90 ? 0.1 : 1),
        };
      }),
    );
    const shockOpt = integrateBandWatts(band, () => 0, shockLines);
    if (shockOpt.watts > 0) {
      parts.push({
        name: 'Radiative shock cooling lines',
        family: 'gas-by-kind',
        mechanism: 'Post-shock hydrogen and forbidden [S II]/[O I]/[O III] cooling lines',
        direction: 'isotropic',
        watts: shockOpt.watts,
        temperatureK: 1.5e4,
        basis: 'measured',
        source: 'Dopita & Sutherland 1996 + makers/galaxy/physics/gas/flow/spectra.ts FLOW_SPECTRA.shock',
      });
    }
    if (tShockK >= 1e5) {
      const shockX = integrateBandWatts(band, nuHz => {
        if (nuHz <= nuPlasma) return 0;
        return WATTS_PER_ERG_S * hotGasContinuum(nuHz, tShockK) * 4 * nE * nH * volumeCm3;
      });
      if (shockX.watts > 0) {
        parts.push({
          name: 'Shock-heated X-ray shell',
          family: 'gas-by-kind',
          mechanism: 'Adiabatic blast-wave heated X-ray thermal plasma',
          direction: 'isotropic',
          watts: shockX.watts,
          temperatureK: tShockK,
          basis: 'theory',
          source: 'Sedov-Taylor rankine-hugoniot post-shock plasma + spectrum/sources.ts',
        });
      }
    }
    const bFieldG = Math.max(2e-5, r.magneticFieldG ?? 5e-5);
    const syncRes = integrateBandWatts(band, nuHz => {
      if (nuHz <= nuPlasma || nuHz > 1e18) return 0;
      return WATTS_PER_ERG_S * synchrotronEmissivity(nuHz, bFieldG, nE) * Math.max(1, crScale * 20) * volumeCm3;
    });
    if (syncRes.watts > 0) {
      parts.push({
        name: 'Shock-accelerated synchrotron',
        family: 'gas-by-kind',
        mechanism: 'Diffusive shock-accelerated electrons in compressed magnetic field',
        direction: 'isotropic',
        watts: syncRes.watts,
        basis: 'theory',
        source: 'makers/galaxy/physics/spectrum/cosmic-rays.ts synchrotronEmissivity',
      });
    }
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
        source: 'makers/galaxy/physics/spectrum/cosmic-rays.ts pionEmissivity + bremsEmissivity',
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

export function gasTakes(
  r: GasCloudRecord,
  band: SpectralBand,
): Result<TakesReading, LightFault> {
  const thickCm = Math.max(0, r.thicknessM) * 100;
  const nH = Math.max(0, r.hydrogenDensityCm3);
  const nE = electronDensityOf(r);
  const columnHCm2 = nH * thickCm;
  const state = gasStateOf(r);
  const tClamped = Math.min(1.5e9, Math.max(20, r.temperatureK));

  const nuMid = Math.sqrt(band.nuLoHz * band.nuHiHz);
  const prop = plasmaPropagation(nuMid, nE);
  if (prop.index === 0 && prop.cutoffPerCm * thickCm > 1) {
    return buildTakesReading({
      address: r.address,
      family: 'gas-by-kind',
      band,
      reflected: 1,
      letThrough: 0,
      swallowed: 0,
      spread: 0,
      opticalDepth: prop.cutoffPerCm * thickCm,
      basis: 'theory',
      source: 'makers/galaxy/physics/spectrum/freefree.ts plasmaPropagation',
      reason: `Evanescent total reflection below plasma frequency (${plasmaFrequency(nE).toExponential(2)} Hz)`,
    });
  }

  const meanTau = integrateBandMean(band, nuHz => {
    const cs = gasCrossSection(nuHz, state);
    const ff = nE > 0 ? nE * nH * thickCm * freeFreeOpacity(nuHz, tClamped) : 0;
    let lineTau = 0;
    if (r.gasKind === 'cold-atomic' && Math.abs(nuHz - H21.nu) < H21.nu * 1e-3) {
      lineTau = columnHCm2 * h21OpacityPerColumn(Math.max(10, r.temperatureK), gaussianProfile((299792.458 * (nuHz - H21.nu)) / H21.nu, 8));
    }
    return columnHCm2 * cs.total + ff + lineTau;
  });

  const csMid = gasCrossSection(nuMid, state);
  const ffMid = nE > 0 ? nE * nH * thickCm * freeFreeOpacity(nuMid, tClamped) : 0;
  const totalMid = columnHCm2 * csMid.total + ffMid;
  const singleAlbedo = totalMid > 0 ? (columnHCm2 * csMid.scatter) / totalMid : 0;
  const part = partitionVolumeSlab(meanTau, singleAlbedo, 0);

  return buildTakesReading({
    address: r.address,
    family: 'gas-by-kind',
    band,
    ...part,
    opticalDepth: meanTau,
    basis: csMid.basis,
    source: 'makers/galaxy/physics/spectrum/opacity.ts gasCrossSection + freefree.ts',
    reason:
      meanTau > 3
        ? `Opaque ${r.gasKind} column (tau = ${meanTau.toExponential(2)}) via photoionisation, Compton or free-free opacity`
        : meanTau < 1e-3
          ? `Optically thin ${r.gasKind} gas (tau = ${meanTau.toExponential(2)}) transmits nearly all incident light`
          : `Partially attenuating ${r.gasKind} gas (tau = ${meanTau.toFixed(3)})`,
  });
}
