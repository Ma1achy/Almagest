import { boltzmannErgK, lightSpeedKmS, parsecM, solarMassG } from '../../../../../core/physics/constants';
import type { Result } from '../../../../../core/result';
import { EDDINGTON_W_PER_MSUN } from '../../../../../core/physics/light/stellar';
import { EV, H, KPC, PC, TAU_V_PER_H, evOfNu, umOfNu } from '../../../../../core/physics/light/spectrum/domain';
import type { Moment } from '../../../../../universe/time/clock';
import { hydrogen } from '../../../../../universe/time/light';
import { slabEscape } from '../../../../cosmos/galaxy/physics/spectrum/galaxy';
import { AL26, E511, H21, coFrequency } from '../../../../../core/physics/light/gas/lines';
import { CMB, EBL, dustOptics, gasCrossSection, photonPairOpacity } from '../../../../../core/physics/light/spectrum/opacity';
import { hotGasContinuum } from '../../../../cosmos/galaxy/physics/spectrum/sources';
import { WATTS_PER_ERG_S, integrateBandMean, integrateBandWatts, type SpectralBand, type SpectralLine } from '../../../../../core/physics/light/spectrum/bands';
import type { LightFault } from '../../../../../core/physics/light/spectrum/fault';
import { buildGivesReading, buildTakesReading, partitionVolumeSlab, type EmissionPart, type GivesReading, type TakesReading } from '../../reading';
import type { WebRegionRecord } from '../../records';
import { holeJetGives } from './holes-jets';
import { addGalaxyLight } from './galactic-light';

export function webGives(
  r: WebRegionRecord,
  moment: Moment,
  band: SpectralBand,
): Result<GivesReading, LightFault> {
  if (r.target === 'void' && !((r.stellarMassMsun ?? 0) > 0)) {
    const volMpc3 = Math.max(1, r.volumeMpc3 ?? 1000);
    const over = Math.max(0.05, r.overdensity ?? 0.12);
    // source: Intergalactic void photoionised gas at T ~ 1e4 K, n_H ~ 2e-7 * overdensity cm^-3: ultra-faint recombination/free-free.
    const nH = 2e-7 * over;
    const volCm3 = volMpc3 * (1e6 * PC) ** 3;
    const voidFf = integrateBandWatts(band, nuHz => {
      const eV = evOfNu(nuHz);
      if (eV > 50) return 0;
      return WATTS_PER_ERG_S * hotGasContinuum(nuHz, 1e4) * nH * nH * volCm3;
    });
    const parts: EmissionPart[] =
      voidFf.watts > 0
        ? [
            {
              name: 'Photoionised cosmic void intergalactic gas',
              family: 'the-web',
              mechanism: '1e4 K photoionised Lyman-alpha forest / underdense IGM free-free continuum',
              direction: 'isotropic',
              watts: voidFf.watts,
              temperatureK: 1e4,
              basis: 'theory',
              source: 'Photoionised IGM baryon density scaling + spectrum/sources.ts',
            },
          ]
        : [];
    return buildGivesReading({
      address: r.address,
      family: 'the-web',
      band,
      moment,
      areaM2: Math.pow(volMpc3, 2 / 3) * (1e6 * parsecM) ** 2,
      parts,
      darkBecause: `Dark, because cosmic void '${r.address}' (overdensity ${over}) holds no galaxies or relativistic particles emitting in '${band.id}'`,
    });
  }

  const parts: EmissionPart[] = [];

  if (r.target === 'cluster' || r.target === 'filament') {
    const haloMsun = Math.max(1e12, r.haloMassMsun ?? (r.target === 'cluster' ? 5e14 : 3e13));
    // source: Arnaud, Pointecouteau & Pratt 2005 (A&A 441, 893) virial M-T relation: kT ~ 4.8 keV * (M_500 / 5e14 Msun)^(2/3), L_X ~ 3e44 erg/s * (M / 5e14)^(4/3).
    const tIcmK = r.target === 'cluster' ? 5.5e7 * Math.pow(haloMsun / 5e14, 2 / 3) : 3.5e6;
    const icmBolometricW =
      r.target === 'cluster'
        ? 3e37 * Math.pow(haloMsun / 5e14, 4 / 3)
        : 2e34 * Math.pow(haloMsun / 3e13, 1.2);
    const tClamped = Math.min(1.5e9, Math.max(1e5, tIcmK));
    const norm = ((2 * boltzmannErgK * tClamped) / H) * hotGasContinuum((boltzmannErgK * tClamped) / H, tClamped);
    const emCm3 = norm > 0 ? icmBolometricW / WATTS_PER_ERG_S / norm : 0;
    const icm = integrateBandWatts(band, nuHz => WATTS_PER_ERG_S * emCm3 * hotGasContinuum(nuHz, tClamped));
    if (icm.watts > 0) {
      parts.push({
        name: r.target === 'cluster' ? 'Intracluster X-ray plasma (ICM)' : 'Warm-hot filament medium (WHIM)',
        family: 'the-web',
        mechanism: 'Virial-shock heated intergalactic bremsstrahlung plasma',
        direction: 'isotropic',
        watts: icm.watts,
        temperatureK: tClamped,
        basis: 'measured',
        source: 'Arnaud et al. 2005 cluster M-T scaling + spectrum/sources.ts',
      });
    }
  }

  const { gs, params } = addGalaxyLight(r, band, parts);

  // source: Additional galaxy emission channels listed in spectrum/passband.ts EMISSION: hot stars <912 A, 21 cm HI, CO(1-0..7-6), 511 keV & 26Al, pulsars, SNR shells, and AGN/jets.
  const sfr = gs.budget.sfr ?? 0;
  const nHAtoms = gs.budget.hydrogenAtoms ?? 0;
  const nH2Molecules = 0.5 * (gs.budget.h2Atoms ?? 0);
  const starErgS = gs.budget.starErgS ?? 0;

  // source: Kennicutt & Evans 2012 ARA&A 50, 531 (~2% ionising EUV escape from outer disc/halo cavities).
  if (band.evHi > 13.6 && (sfr > 0 || starErgS > 0)) {
    const euvIntrinsicW = WATTS_PER_ERG_S * (sfr * 1.2e43 + 2e-4 * starErgS);
    const euvEsc = slabEscape(45);
    const hotEuv = integrateBandWatts(band, nuHz => {
      const eV = evOfNu(nuHz);
      if (eV < 13.6 || eV > 200) return 0;
      const shape = Math.exp(-(eV - 13.6) / 18);
      return (euvIntrinsicW * euvEsc * shape) / (18 * 2.417989e14);
    });
    if (hotEuv.watts > 0) {
      parts.push({
        name: 'Hot OB and post-AGB EUV continuum (<912 A)',
        family: 'the-web',
        mechanism: 'Ionising extreme-ultraviolet starlight escaping outer disc and halo cavities',
        direction: 'disc',
        watts: hotEuv.watts,
        temperatureK: 38000,
        basis: 'theory',
        source: 'Kennicutt & Evans 2012 + spectrum/galaxy-spectrum.ts slabEscape',
      });
    }
  }

  const galLines: SpectralLine[] = [];
  if (nHAtoms > 0) {
    galLines.push({
      name: 'Galactic H I 21 cm hyperfine line',
      nuCenterHz: H21.nu,
      sigmaHz: (H21.nu * 90) / lightSpeedKmS,
      totalWatts: WATTS_PER_ERG_S * nHAtoms * 0.75 * H * H21.nu * H21.A * 0.82,
    });
  }
  if (nH2Molecules > 0) {
    // source: Milky Way CO(1-0) total luminosity ~ 1.8e39 erg/s = 1.8e32 W per 1e9 Msun H2, SLED peaking near J=3-2 (Carilli & Walter 2013 ARA&A 51, 105).
    const h2Msun = (nH2Molecules * 2 * 1.6735e-24) / solarMassG;
    const co10W = 1.8e32 * (h2Msun / 1e9);
    for (let j = 1; j <= 7; j++) {
      const nuCo = coFrequency(j);
      const sledRatio = j * j * Math.exp(-(j - 1) * 0.55);
      galLines.push({
        name: `Galactic CO(${j}-${j - 1}) rotational line`,
        nuCenterHz: nuCo,
        sigmaHz: (nuCo * 80) / lightSpeedKmS,
        totalWatts: co10W * sledRatio,
      });
    }
  }
  if (starErgS > 0 || sfr > 0) {
    // source: INTEGRAL/SPI Galactic 511 keV (~1.5e43 e+/s -> ~4e36 erg/s = 4e29 W, Knodlseder et al. 2005)
    // source: 26Al 1.809 MeV (~2.8 Msun steady state -> ~1.1e36 erg/s = 1.1e29 W, Diehl et al. 2006 Nature 439, 45).
    const nu511 = E511 / H;
    const nuAl26 = AL26.erg / H;
    const mScale = Math.max(0.01, starErgS / 1.5e44);
    const sfrScale = sfr / 1.65;
    galLines.push({
      name: 'Galactic 511 keV positron annihilation line',
      nuCenterHz: nu511,
      sigmaHz: nu511 * 2e-3,
      totalWatts: 4e29 * mScale,
    });
    if (sfrScale > 0) {
      galLines.push({
        name: 'Galactic 26Al 1.809 MeV nucleosynthesis decay line',
        nuCenterHz: nuAl26,
        sigmaHz: nuAl26 * 1e-3,
        totalWatts: 1.1e29 * sfrScale,
      });
    }
  }
  const lineSum = integrateBandWatts(band, () => 0, galLines);
  if (lineSum.watts > 0) {
    parts.push({
      name: 'Galactic atomic, molecular and nuclear lines (21 cm, CO, 511 keV, 26Al)',
      family: 'the-web',
      mechanism: 'Integrated H I 21 cm, CO J=1..7 rotational ladder, positron 511 keV and 26Al decay lines',
      direction: 'disc',
      watts: lineSum.watts,
      basis: 'measured',
      source: 'spectrum/lines.ts + Carilli & Walter 2013 + Diehl et al. 2006',
    });
  }

  // source: Abdo et al. 2013 ApJS 208, 17 Fermi-LAT 2PC (~8% of diffuse Galactic GeV luminosity from unresolved pulsars).
  if (band.evHi > 1e7 && (sfr > 0 || starErgS > 0)) {
    const pulsarTotalW = 7e30 * (0.7 * (sfr / 1.65) + 0.3 * (starErgS / 1.5e44));
    const pulsars = integrateBandWatts(band, nuHz => {
      const gev = evOfNu(nuHz) / 1e9;
      if (gev < 0.02 || gev > 100) return 0;
      const shape = Math.pow(gev, -0.5) * Math.exp(-gev / 2.8);
      return pulsarTotalW * shape * (H / (2.5 * 1e9 * EV));
    });
    if (pulsars.watts > 0) {
      parts.push({
        name: 'Galactic young and millisecond pulsar population',
        family: 'the-web',
        mechanism: 'Unresolved magnetospheric gamma-ray emission of galactic pulsar population',
        direction: 'disc',
        watts: pulsars.watts,
        basis: 'measured',
        source: 'Abdo et al. 2013 Fermi-LAT 2PC galactic pulsar synthesis',
      });
    }
  }

  const agnStrength = Math.max(0, params.agnStrength ?? 0);
  const jetStrength = Math.max(0, r.jetStrength ?? params.jetStrength ?? 0);
  const activeErgS = Math.max(0, r.activeNucleusErgS ?? 0);
  if (r.nucleus || agnStrength > 0 || jetStrength > 0 || activeErgS > 0) {
    // source: M_BH ~ 2e-3 M_bulge (Kormendy & Ho 2013 ARA&A 51, 511); Eddington ratio from activeErgS or agnStrength.
    const bulgeMassGuess = Math.max(1e8, (r.stellarMassMsun ?? 5e10) * Math.max(0.1, params.bulge));
    const bhMassSun = Math.max(1e6, 2e-3 * bulgeMassGuess);
    const eddFromErg = activeErgS > 0 ? activeErgS * WATTS_PER_ERG_S / (EDDINGTON_W_PER_MSUN * bhMassSun) : 0;
    const eddFromParam = agnStrength > 0 ? 0.02 * Math.pow(10, 1.5 * agnStrength) : jetStrength > 0 ? 3e-4 : 0;
    const eddington = Math.min(2, Math.max(eddFromErg, eddFromParam));
    const agnRes = holeJetGives(
      r.nucleus ?? {
        kind: 'holes-and-jets',
        address: `${r.address}/nucleus`,
        seed: params.seed,
        massSun: bhMassSun,
        eddington,
        jetStrength,
        dustyTorusCover: 0.3,
      },
      moment,
      band,
    );
    if (!agnRes.ok) return agnRes;
    if (agnRes.value.totalWatts > 0) {
      for (const p of agnRes.value.parts) {
        parts.push({
          ...p,
          name: `Active galactic nucleus: ${p.name}`,
          family: 'the-web',
        });
      }
    }
  }

  const radiusM = 15 * KPC * 0.01;
  return buildGivesReading({
    address: r.address,
    family: 'the-web',
    band,
    moment,
    areaM2: Math.PI * radiusM * radiusM,
    parts,
    darkBecause: `Dark, because above ~1e17 eV galactic cosmic-ray nuclei end and photon-photon pair production on the CMB absorbs ultra-high-energy gamma rays in '${band.id}'`,
  });
}

export function webTakes(
  r: WebRegionRecord,
  band: SpectralBand,
): Result<TakesReading, LightFault> {
  const z = Math.max(0, r.redshiftZ ?? 0);
  const pathCm = (r.target === 'galaxy' ? 10 * KPC : 2000 * KPC);
  const tauV = r.target === 'galaxy' ? (r.galaxyParams?.dust ?? 0.5) * 0.45 : 1e-4;
  const nHCol = r.target === 'galaxy' ? tauV / TAU_V_PER_H : 1e19;

  const meanTau = integrateBandMean(band, nuHz => {
    const d = dustOptics(nuHz);
    const g = gasCrossSection(nuHz);
    const pairCmb = pathCm * photonPairOpacity(nuHz, CMB);
    const pairEbl = EBL.reduce((s, f) => s + pathCm * photonPairOpacity(nuHz, f), 0);
    const igmTrans = z > 0 ? hydrogen(umOfNu(nuHz), z, 0) : 1;
    const igmTau = igmTrans > 0 ? -Math.log(igmTrans) : 50;
    return tauV * d.k + nHCol * g.total + pairCmb + pairEbl + igmTau;
  });

  const nuMid = Math.sqrt(band.nuLoHz * band.nuHiHz);
  const dMid = dustOptics(nuMid);
  const gMid = gasCrossSection(nuMid);
  const totMid = tauV * dMid.k + nHCol * gMid.total + 1e-30;
  const albedo = (tauV * dMid.k * dMid.albedo + nHCol * gMid.scatter) / totMid;
  const part = partitionVolumeSlab(meanTau, albedo, dMid.g * 0.5);

  return buildTakesReading({
    address: r.address,
    family: 'the-web',
    band,
    ...part,
    opticalDepth: meanTau,
    basis: dMid.basis,
    source: 'spectrum/opacity.ts (dust, gas, CMB & EBL Breit-Wheeler pairs) + universe/time/light.ts Madau 1995 IGM',
    reason:
      meanTau > 2
        ? `Attenuated by galactic dust/gas, Madau Lyman forest or gamma-ray pair production (tau = ${meanTau.toFixed(2)})`
        : `Mostly transparent intergalactic/galactic sightline in '${band.id}' (tau = ${meanTau.toExponential(2)})`,
  });
}
