import { TAU } from '../../../../../core/math/vec';
import { EDDINGTON_W_PER_MSUN } from '../../../../../core/physics/light/stellar';
import { planckJs, boltzmannJK, gravityM3KgS2, lightSpeedMS } from '../../../../../core/physics/constants';
import type { Result } from '../../../../../core/result';
import { EV, H, KB, evOfNu } from '../../../../../core/physics/light/spectrum/domain';
import type { Moment } from '../../../../../universe/time/clock';
import { DISC_RG, SHADOW_RG, gravityRadius } from '../../../../../universe/systems/stars/hole';
import { SUN_KG } from '../../../../../universe/systems/record';
import { RADIO } from '../../../../cosmos/galaxy/physics/gas/flow/spectra';
import {
  FULL_SPECTRUM_BAND, STEFAN_BOLTZMANN_W_M2_K4,
  blackBodySurfaceWatts,
  integrateBandWatts,
  planckRadianceSiWPerM2SrHz,
  type SpectralBand,
} from '../../../../../core/physics/light/spectrum/bands';
import type { LightFault } from '../../../../../core/physics/light/spectrum/fault';
import { buildGivesReading, buildTakesReading, type EmissionPart, type GivesReading, type TakesReading } from '../../reading';
import type { HoleJetRecord } from '../../records';

// source: Reduced Planck constant h-bar = h / (2 pi).
const HBAR_J_S = planckJs / TAU;
const C_M_S = lightSpeedMS;
const G_SI = gravityM3KgS2;
const KB_J_K = boltzmannJK;

// source: Hawking 1975, CMP 43, 199: T_H = hbar * c^3 / (8 * pi * G * M * k_B).
export function hawkingTemperatureK(massKg: number): number {
  return (HBAR_J_S * C_M_S ** 3) / (8 * Math.PI * G_SI * massKg * KB_J_K);
}

// source: Shakura & Sunyaev 1973, A&A 24, 337 thin accretion disc radial temperature profile, matching kinds/cosmos/black-hole/disc/far.ts lnStar.
function discSpectralPowerWPerHz(nuHz: number, r: HoleJetRecord): number {
  if (!(r.eddington > 0) || !(r.massSun > 0)) return 0;
  const rgM = gravityRadius(r.massSun * SUN_KG);
  const spin = Math.min(0.998, Math.max(0, r.spin ?? 0));
  const rInRg = 6 * (1 - 0.65 * spin);
  const rOutRg = Math.max(rInRg * 2, r.outerRg ?? DISC_RG);
  const totalDiscW = r.eddington * EDDINGTON_W_PER_MSUN * r.massSun;
  const tScaleK = Math.pow(
    totalDiscW / (1 - Math.sqrt(8 / 9) + 0.02) / (4 * Math.PI * rgM * rgM * STEFAN_BOLTZMANN_W_M2_K4),
    0.25,
  );
  const rings = 28;
  const lnLo = Math.log(rInRg * 1.02);
  const lnHi = Math.log(rOutRg);
  const dLn = (lnHi - lnLo) / rings;
  let sum = 0;
  for (let i = 0; i < rings; i++) {
    const radRg = Math.exp(lnLo + (i + 0.5) * dLn);
    const boundary = Math.max(1e-4, 1 - Math.sqrt(rInRg / radRg));
    const tempK = tScaleK * Math.pow(radRg, -0.75) * Math.pow(boundary, 0.25);
    const ringAreaTwoFacesM2 = 4 * Math.PI * (radRg * rgM) ** 2 * dLn;
    const gravShift = Math.sqrt(Math.max(0.05, 1 - 2 / Math.max(2.1, radRg)));
    sum += ringAreaTwoFacesM2 * Math.PI * planckRadianceSiWPerM2SrHz(nuHz, tempK, 1, gravShift);
  }
  return sum;
}

export function holeJetGives(
  r: HoleJetRecord,
  moment: Moment,
  band: SpectralBand,
): Result<GivesReading, LightFault> {
  const massKg = r.massSun * SUN_KG;
  const rgM = gravityRadius(massKg);
  const shadowRadiusM = SHADOW_RG * rgM;
  const horizonAreaM2 = 4 * Math.PI * shadowRadiusM * shadowRadiusM;

  if (!(r.eddington > 0) && !((r.jetPowerW ?? r.jetStrength ?? 0) > 0)) {
    const tHawking = hawkingTemperatureK(massKg);
    const hawking = blackBodySurfaceWatts(band, tHawking, 4 * Math.PI * (2 * rgM) ** 2);
    const parts: EmissionPart[] =
      hawking.watts > 0
        ? [
            {
              name: 'Hawking radiation',
              family: 'holes-and-jets',
              mechanism: 'Quantum horizon Hawking blackbody emission',
              direction: 'isotropic',
              watts: hawking.watts,
              temperatureK: tHawking,
              basis: 'theory',
              source: 'Hawking 1975, CMP 43, 199',
            },
          ]
        : [];
    return buildGivesReading({
      address: r.address,
      family: 'holes-and-jets',
      band,
      moment,
      areaM2: horizonAreaM2,
      parts,
      darkBecause: `Dark, because the un-fed event horizon swallows all light and its Hawking temperature (${tHawking.toExponential(2)} K) produces zero photons in '${band.id}'`,
    });
  }

  const parts: EmissionPart[] = [];
  const totalBolometricW = Math.max(0, r.eddington) * EDDINGTON_W_PER_MSUN * r.massSun;

  if (r.eddington > 0) {
    const disc = integrateBandWatts(band, nuHz => discSpectralPowerWPerHz(nuHz, r));
    if (disc.watts > 0) {
      parts.push({
        name: 'Accretion disc',
        family: 'holes-and-jets',
        mechanism: 'Multi-temperature relativistic accretion disc thermal continuum',
        direction: 'disc',
        watts: disc.watts,
        axis: r.jetAxis ?? [0, 0, 1],
        basis: 'theory',
        source: 'Shakura & Sunyaev 1973 + kinds/cosmos/black-hole/disc/far.ts',
      });
    }

    // source: Hot Comptonising X-ray corona above inner accretion flow: ~18% of bolometric power, Gamma = 1.9, E_cut = 150 keV (Vasudevan & Fabian 2007, MNRAS 381, 1235; Ricci et al. 2017).
    const coronaTotalW = 0.18 * totalBolometricW;
    const coronaShapeNorm = 5.18;
    const corona = integrateBandWatts(band, nuHz => {
      const keV = evOfNu(nuHz) / 1e3;
      if (keV < 0.1) return 0;
      const shape = keV ** -0.9 * Math.exp(-keV / 150) * (1 - Math.exp(-keV / 0.15));
      return (coronaTotalW / coronaShapeNorm) * shape * (H / (1e3 * EV));
    });
    if (corona.watts > 0) {
      parts.push({
        name: 'Hot Compton corona',
        family: 'holes-and-jets',
        mechanism: 'Inverse-Compton upscattered inner-disc photons',
        direction: 'isotropic',
        watts: corona.watts,
        temperatureK: (1.5e5 * EV) / KB,
        basis: 'measured',
        source: 'Vasudevan & Fabian 2007 + Ricci et al. 2017',
      });
    }

    const torusCover = r.dustyTorusCover ?? (r.massSun >= 1e5 ? 0.28 : 0);
    if (torusCover > 0) {
      // source: AGN dusty torus reprocessing UV/optical into 180-1200 K IR (Netzer 2015, ARA&A 53, 365).
      const torusPowerW = torusCover * totalBolometricW;
      const hotTorusK = 1100;
      const warmTorusK = 220;
      const hotArea = (0.35 * torusPowerW) / (STEFAN_BOLTZMANN_W_M2_K4 * hotTorusK ** 4);
      const warmArea = (0.65 * torusPowerW) / (STEFAN_BOLTZMANN_W_M2_K4 * warmTorusK ** 4);
      const hotIr = blackBodySurfaceWatts(band, hotTorusK, hotArea);
      const warmIr = blackBodySurfaceWatts(band, warmTorusK, warmArea);
      if (hotIr.watts + warmIr.watts > 0) {
        parts.push({
          name: 'Dusty nuclear torus',
          family: 'holes-and-jets',
          mechanism: 'Sublimation-throat and parsec-scale dusty torus thermal infrared emission',
          direction: 'disc',
          watts: hotIr.watts + warmIr.watts,
          temperatureK: warmTorusK,
          axis: r.jetAxis ?? [0, 0, 1],
          basis: 'measured',
          source: 'Netzer 2015, ARA&A 53, 365',
        });
      }
    }
  }

  const jetStrength = Math.max(0, r.jetStrength ?? 0);
  if ((r.jetPowerW ?? jetStrength) > 0) {
    // source: Relativistic synchrotron + inverse-Compton jet (Blandford & Konigl 1979; flow-spectra.ts RADIO.slope = 0.65; Ghisellini et al. 2017 blazar sequence).
    const jetBaseW = r.jetPowerW ?? (totalBolometricW > 0
        ? 0.12 * jetStrength * totalBolometricW
        : jetStrength * 1e-4 * EDDINGTON_W_PER_MSUN * r.massSun);
    const nuSsaHz = 8e7;
    const nuSyncCutHz = (1e4 * EV) / H;
    const jetShape = (nuHz: number) => {
      const eV = evOfNu(nuHz);
      if (eV > 1e13) return 0;
      let sync = 0;
      if (nuHz <= nuSyncCutHz * 40) {
        const ssa = nuHz < nuSsaHz ? (nuHz / nuSsaHz) ** 2.5 : (nuHz / nuSsaHz) ** -RADIO.slope;
        sync = ssa * Math.exp(-nuHz / nuSyncCutHz);
      }
      let ssc = 0;
      if (eV >= 1e3) {
        const mev = eV / 1e6;
        ssc = 0.08 * Math.pow(Math.max(mev, 1e-3), -0.75) * Math.exp(-eV / 2e11);
      }
      return sync / (8.5 * nuSsaHz) + (0.25 * ssc * (H / (1e6 * EV))) / 18;
    };
    const normalization = integrateBandWatts(FULL_SPECTRUM_BAND, jetShape).watts;
    const jetWatts = jetBaseW * (integrateBandWatts(band, jetShape).watts / normalization);
    if (jetWatts > 0) {
      parts.push({
        name: 'Relativistic synchrotron and IC jet',
        family: 'holes-and-jets',
        mechanism: 'Twin collimated relativistic jets (synchrotron radio-to-X-ray + inverse-Compton gamma)',
        direction: 'beamed',
        watts: jetWatts,
        axis: r.jetAxis ?? [0, 0, 1],
        halfAngleRad: r.jetHalfAngleRad ?? 0.12,
        bipolar: true,
        basis: 'measured',
        source: 'Blandford & Konigl 1979 + makers/cosmos/galaxy/physics/gas/flow/spectra.ts RADIO',
      });
    }
  }

  const outerR = Math.max(SHADOW_RG, r.outerRg ?? DISC_RG) * rgM;
  return buildGivesReading({
    address: r.address,
    family: 'holes-and-jets',
    band,
    moment,
    areaM2: 2 * Math.PI * outerR * outerR,
    parts,
    darkBecause: `Dark, because neither the accretion flow nor the jet accelerates particles to emit measurable power in '${band.id}'`,
    monochromaticWattsPerHz: discSpectralPowerWPerHz(Math.sqrt(band.nuLoHz * band.nuHiHz), r),
  });
}

export function holeJetTakes(
  r: HoleJetRecord,
  band: SpectralBand,
): Result<TakesReading, LightFault> {
  if (!(r.eddington > 0)) {
    return buildTakesReading({
      address: r.address,
      family: 'holes-and-jets',
      band,
      reflected: 0,
      letThrough: 0,
      swallowed: 1,
      spread: 0,
      opticalDepth: 1e12,
      basis: 'theory',
      source: 'General-relativistic event horizon capture cross-section 27*pi*r_g^2',
      reason: 'Black hole event horizon swallows 100% of captured radiation with zero reflection or transmission',
    });
  }
  // source: Fed hole + disc: shadow captures central fraction, hot electron disc scatters part of incident X-ray/optical flux (Compton reflection hump ~ 0.15 in hard X-rays).
  const midEv = evOfNu(Math.sqrt(band.nuLoHz * band.nuHiHz));
  const comptonReflect = midEv >= 5e3 && midEv <= 1e5 ? 0.14 : 0.04;
  const thinLetThrough = r.eddington < 1e-3 ? 0.25 : 0;
  const swallowed = Math.max(0, 1 - comptonReflect - thinLetThrough);
  return buildTakesReading({
    address: r.address,
    family: 'holes-and-jets',
    band,
    reflected: comptonReflect,
    letThrough: thinLetThrough,
    swallowed,
    spread: 0,
    opticalDepth: thinLetThrough > 0 ? -Math.log(thinLetThrough) : 100,
    basis: 'theory',
    source: 'Event horizon capture + accretion-disc electron/Compton reflection',
    reason:
      thinLetThrough > 0
        ? 'Optically thin low-Eddington flow transmits part of incident light while horizon and hot electrons absorb or scatter the rest'
        : 'Optically thick accretion disc and central event horizon absorb incident light with Compton reflection',
  });
}
