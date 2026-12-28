import { lightSpeedUmS } from '../../../../../core/physics/constants';
import type { Result } from '../../../../../core/result';
import { EV, H, KB, evOfNu, umOfNu } from '../../../../../core/physics/light/spectrum/domain';
import { bellDraw, draw } from '../../../../../core/random/chain';
import { steps, window, words, type Moment } from '../../../../../universe/time/clock';
import { freeFreeEmissivity, plasmaFrequency } from '../../../../../core/physics/light/gas/freefree';
import { photoionisation } from '../../../../../core/physics/light/spectrum/opacity';
import { lineDeficit } from '../../../../cosmos/galaxy/physics/spectrum/sources';
import {
  STEFAN_BOLTZMANN_W_M2_K4,
  WATTS_PER_ERG_S,
  integrateBandMean,
  integrateBandWatts,
  maxPlanckArgumentInBand,
  planckRadianceSiWPerM2SrHz,
  type SpectralBand,
  type SpectralLine,
} from '../../../../../core/physics/light/spectrum/bands';
import type { LightFault } from '../../../../../core/physics/light/spectrum/fault';
import { buildGivesReading, buildTakesReading, type EmissionPart, type GivesReading, type TakesReading } from '../../reading';
import type { StarCoronaRecord } from '../../records';

// source: Rossby activity saturation spotted(T, day) adapted from Wright et al. 2011, ApJ 743, 48 & stars-look-3 spots.ts.
function magneticActivityShare(temperatureK: number, rotationDayS: number): number {
  if (temperatureK > 7500 || rotationDayS <= 0) return 0;
  const convective = Math.min(1, Math.max(0, (7500 - temperatureK) / 1500));
  const turnoverS = 86400 * (temperatureK < 3800 ? 35 : 12 * Math.max(0.3, (5772 / temperatureK) ** 2));
  const rossby = rotationDayS / turnoverS;
  const raw = rossby < 0.13 ? 0.3 : 0.3 * (0.13 / rossby) ** 2.1;
  return convective * Math.min(0.3, Math.max(1e-4, raw));
}

function deterministicFlareStrength(seed: number, activity: number, moment: Moment): number {
  if (activity <= 1e-4) return 0;
  const win = window(moment, steps(10800), steps(137));
  const [lo, hi] = words(win.number);
  const flareSeed = (lo ^ hi ^ Math.imul(seed >>> 0, 0x27d4eb2f)) >>> 0;
  const prob = Math.min(0.85, Math.max(0.002, activity * 4.5));
  if (draw(flareSeed, 'star.flare-chance') > prob) return 0;
  const startShare = 0.4 * draw(flareSeed, 'star.flare-start');
  const elapsedS = (win.share - startShare) * 10800;
  if (elapsedS < 0 || elapsedS > 3600) return 0;
  const amp = Math.exp(0.6 * Math.abs(bellDraw(flareSeed, 'star.flare-amp')));
  const env = elapsedS < 60 ? elapsedS / 60 : Math.exp(-(elapsedS - 60) / 480);
  return amp * env;
}

// source: Photospheric continuum: Planck with TiO molecular redistribution below 4800 K (stars-look-3) and H/He Lyman jump above 13.6 eV (Kurucz 1979; Verner et al. 1996).
function photosphereWPerHz(nuHz: number, r: StarCoronaRecord): number {
  const areaM2 = 4 * Math.PI * r.radiusM * r.radiusM;
  const eV = evOfNu(nuHz);
  const coolShift = 0.8 + 0.2 * Math.min(1, Math.max(0, (r.temperatureK - 3600) / 1200));
  const baseWPerHz =
    coolShift === 1
      ? Math.PI * areaM2 * planckRadianceSiWPerM2SrHz(nuHz, r.temperatureK)
      : (Math.PI * areaM2 * planckRadianceSiWPerM2SrHz(nuHz, coolShift * r.temperatureK)) / coolShift ** 4;
  if (eV < 13.6) return baseWPerHz;
  // source: Neutral H column above tau_Ross = 2/3 drops rapidly above 10,000 K as hydrogen ionises (Saha equation).
  const neutralFraction = 1 / (1 + Math.exp((r.temperatureK - 10500) / 1400));
  const columnH = neutralFraction * 2e18 * 10 ** (-0.3 * r.metalsDex);
  const tauLyman = columnH * (photoionisation('HI', eV) + 0.085 * photoionisation('HeI', eV));
  return tauLyman > 700 ? 0 : baseWPerHz * Math.exp(-tauLyman);
}

export function starGives(
  r: StarCoronaRecord,
  moment: Moment,
  band: SpectralBand,
): Result<GivesReading, LightFault> {
  const areaM2 = 4 * Math.PI * r.radiusM * r.radiusM;
  const bolometricW = areaM2 * STEFAN_BOLTZMANN_W_M2_K4 * r.temperatureK ** 4;
  const activity = magneticActivityShare(r.temperatureK, r.rotationDayS);
  const flare = deterministicFlareStrength(r.seed, activity, moment);

  // source: Coronal temperature & power scaling from magnetic spot filling (kinds/cosmos/star/layer.gpu.ts hotGas; Berghoefer et al. 1997 OB wind shocks 1e-7 L_bol).
  const isHotOb = r.temperatureK >= 10000;
  const xAct = Math.min(1, activity / 0.3);
  const coronaTempK = isHotOb ? 5.8e6 : 1.5e6 * (1 + 6 * Math.sqrt(xAct)) * (1 + 0.8 * flare);
  const coronaBolometricW = isHotOb
    ? 1e-7 * bolometricW
    : bolometricW * 1e-3 * Math.max(1e-3, xAct ** 1.25) * (1 + 4 * flare);

  const coronalElectronCm3 = 1e8 * (1 + 9 * xAct);
  const nuPlasma = plasmaFrequency(coronalElectronCm3);
  const metalBoost = Math.max(1, lineDeficit() * 10 ** (0.5 * r.metalsDex));

  // source: Coronal thermal bremsstrahlung + collisionally excited metal lines (Henley & Shelton 2013; Gudel & Benz 1993 L_R ~ 10^-15.5 L_X Hz^-1 gyrosynchrotron).
  const ffNormCgs =
    ((2 * KB * coronaTempK) / H) *
    freeFreeEmissivity(Math.max(1e14, (KB * coronaTempK) / H), Math.min(1e9, Math.max(1e4, coronaTempK)));
  const emissionMeasureCm3 =
    ffNormCgs > 0 ? coronaBolometricW / WATTS_PER_ERG_S / (ffNormCgs * (1 + 0.25 * metalBoost)) : 0;

  const coronaContinuumWPerHz = (nuHz: number): number => {
    if (nuHz <= nuPlasma) return 0;
    const eV = evOfNu(nuHz);
    if (eV > 2e5 && flare <= 0) return 0;
    const clampedT = Math.min(1e9, Math.max(1e4, coronaTempK));
    const x = (H * nuHz) / (KB * clampedT);
    const ffCgs = x > 700 ? 0 : freeFreeEmissivity(nuHz, clampedT) * (eV >= 40 && eV <= 2500 ? metalBoost : 1);
    let wattsPerHz = WATTS_PER_ERG_S * emissionMeasureCm3 * ffCgs;
    if (nuHz < 3e11) {
      const lRadio10GhzWPerHz = 10 ** -15.5 * coronaBolometricW;
      const shape = Math.exp(-0.5 * (Math.log(nuHz / 5e9) / 1.8) ** 2);
      wattsPerHz += lRadio10GhzWPerHz * shape;
    }
    return wattsPerHz;
  };

  // source: Five AIA EUV coronal iron/helium line families: 30.4, 17.1, 19.3, 21.1, 9.4 nm (kinds/star/corona.ts FAMILIES).
  const euvLineUms = [0.0304, 0.0171, 0.0193, 0.0211, 0.0094];
  const euvShareTotal = 0.22 * coronaBolometricW;
  const coronalLines: SpectralLine[] = euvLineUms.map((um, idx) => {
    const nu0 = lightSpeedUmS / um;
    return {
      name: `Coronal EUV ${(um * 1000).toFixed(1)} nm`,
      nuCenterHz: nu0,
      sigmaHz: nu0 * 3e-4,
      totalWatts: euvShareTotal / euvLineUms.length / (1 + 0.15 * idx),
    };
  });

  const photo = integrateBandWatts(band, nuHz => photosphereWPerHz(nuHz, r));
  const cor = integrateBandWatts(band, coronaContinuumWPerHz, coronalLines);

  const parts: EmissionPart[] = [];
  if (photo.watts > 0) {
    parts.push({
      name: 'Photosphere',
      family: 'stars-and-corona',
      mechanism: 'Thermal photospheric continuum with molecular and Lyman opacity',
      direction: 'isotropic',
      watts: photo.watts,
      temperatureK: r.temperatureK,
      basis: 'theory',
      source: 'core/physics/light/spectrum/domain.ts planck + kinds/cosmos/star/layer.gpu.ts leaves + Verner et al. 1996',
    });
  }
  if (cor.watts > 0) {
    parts.push({
      name: 'Corona and chromosphere',
      family: 'stars-and-corona',
      mechanism: isHotOb
        ? 'Shocked stellar-wind X-ray plasma'
        : 'Magnetic coronal free-free, EUV iron lines and gyrosynchrotron radio',
      direction: 'isotropic',
      watts: cor.watts,
      temperatureK: coronaTempK,
      basis: 'measured',
      source: 'kinds/star/corona.ts FAMILIES + Gudel & Benz 1993 + Berghoefer et al. 1997',
    });
  }

  if (flare > 0) {
    const flareAreaM2 = 0.002 * areaM2 * Math.min(1, flare);
    const ribbon = integrateBandWatts(band, nuHz => Math.PI * flareAreaM2 * planckRadianceSiWPerM2SrHz(nuHz, 9500));
    // source: Non-thermal flare electron bremsstrahlung tail above 10 keV up to ~10 MeV (Aschwanden 2002, SSRv 101, 1).
    const nonThermal = integrateBandWatts(band, nuHz => {
      const keV = evOfNu(nuHz) / 1e3;
      if (keV < 5 || keV > 2e4) return 0;
      const f = keV ** -2.2 * Math.exp(-keV / 800);
      return 0.05 * coronaBolometricW * flare * f * (H / (1e3 * EV));
    });
    if (ribbon.watts + nonThermal.watts > 0) {
      parts.push({
        name: 'Magnetic flare',
        family: 'stars-and-corona',
        mechanism: '9500 K flare ribbons and non-thermal reconnection bremsstrahlung',
        direction: 'dayside',
        watts: ribbon.watts + nonThermal.watts,
        temperatureK: 9500,
        basis: 'measured',
        source: 'kinds/cosmos/star/layer.gpu.ts flaresAt + Aschwanden 2002',
      });
    }
  }

  const xMin = maxPlanckArgumentInBand(band, Math.max(r.temperatureK, coronaTempK));
  const darkBecause =
    band.nuHiHz <= nuPlasma
      ? `Dark, because wave frequencies below ${nuPlasma.toExponential(2)} Hz cannot propagate out of the coronal plasma`
      : xMin > 700 || evOfNu(band.nuLoHz) > 2e5
        ? `Dark, because quiet stellar photosphere (${Math.round(r.temperatureK)} K) and corona (${coronaTempK.toExponential(2)} K) accelerate no particles into this gamma-ray band at this moment`
        : `Dark, because stellar emission in [${umOfNu(band.nuHiHz).toExponential(2)}, ${umOfNu(band.nuLoHz).toExponential(2)}] um underflows numerical radiance`;

  const midNu = Math.sqrt(band.nuLoHz * band.nuHiHz);
  const mono = photosphereWPerHz(midNu, r) + coronaContinuumWPerHz(midNu);

  return buildGivesReading({
    address: r.address,
    family: 'stars-and-corona',
    band,
    moment,
    areaM2,
    parts,
    darkBecause,
    monochromaticWattsPerHz: mono,
  });
}

export function starTakes(
  r: StarCoronaRecord,
  band: SpectralBand,
): Result<TakesReading, LightFault> {
  // source: Hot stellar atmospheres scatter incident photons weakly via Thomson/Rayleigh electron scattering; virtually all incident flux is absorbed by the opaque photosphere.
  const ionisedShare = 1 / (1 + Math.exp(-(r.temperatureK - 8500) / 1500));
  const scatterAlbedo = integrateBandMean(band, nuHz => {
    const eV = evOfNu(nuHz);
    if (eV > 1e5) return 0.08;
    return 0.01 + 0.12 * ionisedShare;
  });
  const reflected = Math.min(0.2, scatterAlbedo * 0.5);
  return buildTakesReading({
    address: r.address,
    family: 'stars-and-corona',
    band,
    reflected,
    letThrough: 0,
    swallowed: 1 - reflected,
    spread: 0,
    opticalDepth: 1e6,
    basis: 'theory',
    source: 'Opaque stellar photosphere with electron/Rayleigh scattering',
    reason: 'Opaque stellar interior absorbs incident radiation with minor atmospheric electron back-scatter',
  });
}
