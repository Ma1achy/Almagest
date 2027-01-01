import { boltzmannErgK, lightSpeedMS, stefanWm2K4 } from '../../constants';
import { erf } from '../../../math/integration/erf';
import { failed, succeeded, type Result } from '../../../result';
import {
  EV,
  H,
  NU_MAX,
  NU_MIN,
  evOfNu,
  nuOfEv,
  nuOfUm,
  planck,
  thermal,
  umOfNu,
} from './domain';
import type { LightFault } from './fault';

// source: 1 erg/s = 1e-7 W, 1 cm^2 = 1e-4 m^2, so 1 erg s^-1 cm^-2 sr^-1 Hz^-1 = 1e-3 W m^-2 sr^-1 Hz^-1.
export const WATTS_PER_ERG_S = 1e-7;
export const SI_RADIANCE_PER_CGS = 1e-3;
// source: CODATA 2018 speed of light in vacuum, m s^-1.
export const LIGHT_SPEED_M_S = lightSpeedMS;
// source: CODATA 2018 Stefan-Boltzmann constant, W m^-2 K^-4.
export const STEFAN_BOLTZMANN_W_M2_K4 = stefanWm2K4;

export interface SpectralBand {
  readonly id: string;
  readonly label: string;
  readonly nuLoHz: number;
  readonly nuHiHz: number;
  readonly umLo: number;
  readonly umHi: number;
  readonly evLo: number;
  readonly evHi: number;
}

export interface SpectralLine {
  readonly name: string;
  readonly nuCenterHz: number;
  readonly sigmaHz: number;
  readonly totalWatts: number;
}

export type BandId12 =
  | 'gamma'
  | 'hard-xray'
  | 'soft-xray'
  | 'far-uv'
  | 'near-uv'
  | 'visible'
  | 'near-ir'
  | 'mid-ir'
  | 'far-ir'
  | 'submm'
  | 'microwave'
  | 'radio';

const DOMAIN_TOL = 1 + 64 * Number.EPSILON;

export function bandFromHz(
  nuLoHz: number,
  nuHiHz: number,
  id = 'custom',
  label = id,
): Result<SpectralBand, LightFault> {
  if (!Number.isFinite(nuLoHz) || !Number.isFinite(nuHiHz) || nuLoHz <= 0 || nuHiHz < nuLoHz) {
    return failed({ kind: 'bad-band-range', what: 'frequency (Hz)', lo: nuLoHz, hi: nuHiHz });
  }
  if (nuLoHz < NU_MIN / DOMAIN_TOL) {
    return failed({
      kind: 'band-out-of-domain',
      nuLoHz,
      nuHiHz,
      minHz: NU_MIN,
      maxHz: NU_MAX,
      why: 'below 100 Hz a wave follows the magnetic field and is not light',
    });
  }
  if (nuHiHz > NU_MAX * DOMAIN_TOL) {
    return failed({
      kind: 'band-out-of-domain',
      nuLoHz,
      nuHiHz,
      minHz: NU_MIN,
      maxHz: NU_MAX,
      why: 'above 1e20 eV no parent particle is measured',
    });
  }
  const lo = Math.max(NU_MIN, Math.min(NU_MAX, nuLoHz));
  const hi = Math.max(lo, Math.min(NU_MAX, nuHiHz));
  return succeeded({
    id,
    label,
    nuLoHz: lo,
    nuHiHz: hi,
    umLo: umOfNu(hi),
    umHi: umOfNu(lo),
    evLo: evOfNu(lo),
    evHi: evOfNu(hi),
  });
}

export function bandFromUm(
  umA: number,
  umB: number,
  id = 'custom-um',
  label = id,
): Result<SpectralBand, LightFault> {
  if (!Number.isFinite(umA) || !Number.isFinite(umB) || umA <= 0 || umB <= 0) {
    return failed({ kind: 'bad-band-range', what: 'wavelength (um)', lo: umA, hi: umB });
  }
  const umLo = Math.min(umA, umB);
  const umHi = Math.max(umA, umB);
  return bandFromHz(nuOfUm(umHi), nuOfUm(umLo), id, label);
}

export function bandFromEv(
  evLo: number,
  evHi: number,
  id = 'custom-ev',
  label = id,
): Result<SpectralBand, LightFault> {
  if (!Number.isFinite(evLo) || !Number.isFinite(evHi) || evLo <= 0 || evHi < evLo) {
    return failed({ kind: 'bad-band-range', what: 'photon energy (eV)', lo: evLo, hi: evHi });
  }
  return bandFromHz(nuOfEv(evLo), nuOfEv(evHi), id, label);
}

export function bandAroundUm(
  centreUm: number,
  widthLn = 0.28,
  id = 'channel',
  label = id,
): Result<SpectralBand, LightFault> {
  if (!Number.isFinite(centreUm) || centreUm <= 0 || !Number.isFinite(widthLn) || widthLn < 0 || widthLn > 80) {
    return failed({ kind: 'bad-band-range', what: 'centre/width (um, ln)', lo: centreUm, hi: widthLn });
  }
  const cHz = nuOfUm(centreUm);
  if (cHz < NU_MIN / DOMAIN_TOL || cHz > NU_MAX * DOMAIN_TOL) {
    return bandFromHz(cHz, cHz, id, label);
  }
  const half = widthLn / 2;
  const loHz = Math.max(NU_MIN, cHz * Math.exp(-half));
  const hiHz = Math.min(NU_MAX, cHz * Math.exp(half));
  return bandFromHz(loHz, hiHz, id, label);
}

function mustBand<Id extends string>(nuLoHz: number, nuHiHz: number, id: Id, label: string): SpectralBand & { readonly id: Id } {
  const lo = Math.max(NU_MIN, nuLoHz);
  const hi = Math.min(NU_MAX, nuHiHz);
  return {
    id,
    label,
    nuLoHz: lo,
    nuHiHz: hi,
    umLo: umOfNu(hi),
    umHi: umOfNu(lo),
    evLo: evOfNu(lo),
    evHi: evOfNu(hi),
  };
}

// source: Partition of [NU_MIN (100 Hz), NU_MAX (1e20 eV)] matching DESIGN.md sec. 2 and standard astronomical passband boundaries.
const EDGE_RADIO_MICROWAVE_HZ = nuOfUm(1e5);
const EDGE_MICROWAVE_SUBMM_HZ = nuOfUm(1000);
const EDGE_SUBMM_FAR_IR_HZ = nuOfUm(250);
const EDGE_FAR_MID_IR_HZ = nuOfUm(25);
const EDGE_MID_NEAR_IR_HZ = nuOfUm(2.5);
const EDGE_NEAR_IR_VIS_HZ = nuOfUm(0.75);
const EDGE_VIS_NEAR_UV_HZ = nuOfUm(0.38);
const EDGE_NEAR_FAR_UV_HZ = nuOfUm(0.20);
const EDGE_FAR_UV_SOFT_X_HZ = nuOfEv(100);
const EDGE_SOFT_HARD_X_HZ = nuOfEv(1e4);
const EDGE_HARD_X_GAMMA_HZ = nuOfEv(3e5);

export const TWELVE_BANDS: readonly (SpectralBand & { readonly id: BandId12 })[] = [
  mustBand(EDGE_HARD_X_GAMMA_HZ, NU_MAX, 'gamma', 'Gamma rays'),
  mustBand(EDGE_SOFT_HARD_X_HZ, EDGE_HARD_X_GAMMA_HZ, 'hard-xray', 'Hard X-ray'),
  mustBand(EDGE_FAR_UV_SOFT_X_HZ, EDGE_SOFT_HARD_X_HZ, 'soft-xray', 'Soft X-ray'),
  mustBand(EDGE_NEAR_FAR_UV_HZ, EDGE_FAR_UV_SOFT_X_HZ, 'far-uv', 'Far ultraviolet'),
  mustBand(EDGE_VIS_NEAR_UV_HZ, EDGE_NEAR_FAR_UV_HZ, 'near-uv', 'Near ultraviolet'),
  mustBand(EDGE_NEAR_IR_VIS_HZ, EDGE_VIS_NEAR_UV_HZ, 'visible', 'Visible'),
  mustBand(EDGE_MID_NEAR_IR_HZ, EDGE_NEAR_IR_VIS_HZ, 'near-ir', 'Near infrared'),
  mustBand(EDGE_FAR_MID_IR_HZ, EDGE_MID_NEAR_IR_HZ, 'mid-ir', 'Middle infrared'),
  mustBand(EDGE_SUBMM_FAR_IR_HZ, EDGE_FAR_MID_IR_HZ, 'far-ir', 'Far infrared'),
  mustBand(EDGE_MICROWAVE_SUBMM_HZ, EDGE_SUBMM_FAR_IR_HZ, 'submm', 'Submillimetre'),
  mustBand(EDGE_RADIO_MICROWAVE_HZ, EDGE_MICROWAVE_SUBMM_HZ, 'microwave', 'Microwave'),
  mustBand(NU_MIN, EDGE_RADIO_MICROWAVE_HZ, 'radio', 'Radio'),
];

export const FULL_SPECTRUM_BAND: SpectralBand = mustBand(NU_MIN, NU_MAX, 'full-spectrum', 'Full spectrum');

const BY_NAME = new Map<string, SpectralBand>(TWELVE_BANDS.map(b => [b.id, b]));

export function bandByName(name: string): Result<SpectralBand, LightFault> {
  const key = name.trim().toLowerCase();
  if (key === FULL_SPECTRUM_BAND.id || key === 'all' || key === 'full' || key === 'bolometric') {
    return succeeded(FULL_SPECTRUM_BAND);
  }
  const hit = BY_NAME.get(key);
  if (hit) return succeeded(hit);
  return failed({
    kind: 'invalid-address',
    address: name,
    why: `unknown band name '${name}'; choose one of ${TWELVE_BANDS.map(b => b.id).join(', ')} or full`,
  });
}

export function bandWidthHz(band: SpectralBand): number {
  return Math.max(0, band.nuHiHz - band.nuLoHz);
}

// source: Gaussian line integral over [nuLoHz, nuHiHz] via error function erf((nu - nu0) / (sqrt(2) * sigma)).
export function narrowLineShare(band: SpectralBand, nuCenterHz: number, sigmaHz: number): number {
  if (!(band.nuHiHz > band.nuLoHz)) {
    return Math.abs(band.nuLoHz - nuCenterHz) <= Math.max(sigmaHz, band.nuLoHz * 1e-6) ? 1 : 0;
  }
  const safeSigma = Math.max(sigmaHz, nuCenterHz * 1e-9);
  if (band.nuHiHz < nuCenterHz - 12 * safeSigma || band.nuLoHz > nuCenterHz + 12 * safeSigma) return 0;
  if (band.nuLoHz <= nuCenterHz - 12 * safeSigma && band.nuHiHz >= nuCenterHz + 12 * safeSigma) return 1;
  const inv = 1 / (Math.SQRT2 * safeSigma);
  return Math.max(0, 0.5 * (erf((band.nuHiHz - nuCenterHz) * inv) - erf((band.nuLoHz - nuCenterHz) * inv)));
}

// source: Composite Simpson's rule over ln(nu) with 48 panels per e-fold: integral f(nu) dnu = integral f(nu) * nu d(ln nu).
export function integrateBandWatts(
  band: SpectralBand,
  spectralPowerWPerHz: (nuHz: number) => number,
  lines: readonly SpectralLine[] = [],
): { readonly watts: number; readonly meanWattsPerHz: number } {
  const widthHz = bandWidthHz(band);
  if (!(widthHz > 0)) {
    const mono = Math.max(0, spectralPowerWPerHz(band.nuLoHz));
    return { watts: 0, meanWattsPerHz: mono };
  }
  const spanLn = Math.log(band.nuHiHz / band.nuLoHz);
  const rawSteps = Math.max(64, Math.min(2400, Math.ceil(spanLn * 48)));
  const n = rawSteps % 2 === 0 ? rawSteps : rawSteps + 1;
  const h = spanLn / n;
  let sum = 0;
  for (let i = 0; i <= n; i++) {
    const nu = i === 0 ? band.nuLoHz : i === n ? band.nuHiHz : band.nuLoHz * Math.exp(i * h);
    const weight = i === 0 || i === n ? 1 : i % 2 === 1 ? 4 : 2;
    const val = Math.max(0, spectralPowerWPerHz(nu));
    sum += weight * val * nu;
  }
  let watts = (sum * h) / 3;
  for (const line of lines) {
    if (line.totalWatts > 0) {
      watts += line.totalWatts * narrowLineShare(band, line.nuCenterHz, line.sigmaHz);
    }
  }
  return { watts, meanWattsPerHz: watts / widthHz };
}

export function integrateBandMean(
  band: SpectralBand,
  valueAtNu: (nuHz: number) => number,
  weightAtNu?: (nuHz: number) => number,
): number {
  if (!(band.nuHiHz > band.nuLoHz)) return valueAtNu(band.nuLoHz);
  const spanLn = Math.log(band.nuHiHz / band.nuLoHz);
  const rawSteps = Math.max(32, Math.min(512, Math.ceil(spanLn * 24)));
  const n = rawSteps % 2 === 0 ? rawSteps : rawSteps + 1;
  const h = spanLn / n;
  let num = 0;
  let den = 0;
  for (let i = 0; i <= n; i++) {
    const nu = i === 0 ? band.nuLoHz : i === n ? band.nuHiHz : band.nuLoHz * Math.exp(i * h);
    const simpson = i === 0 || i === n ? 1 : i % 2 === 1 ? 4 : 2;
    const w = simpson * (weightAtNu ? Math.max(0, weightAtNu(nu)) : 1);
    num += w * valueAtNu(nu);
    den += w;
  }
  return den > 0 ? num / den : valueAtNu(Math.sqrt(band.nuLoHz * band.nuHiHz));
}

export function planckRadianceSiWPerM2SrHz(
  nuHz: number,
  temperatureK: number,
  emissivity: number | ((nuSentHz: number) => number) = 1,
  shiftG = 1,
): number {
  if (!(temperatureK > 0)) return 0;
  return SI_RADIANCE_PER_CGS * thermal(nuHz, temperatureK, emissivity, shiftG);
}

// source: Lambertian exitance M_nu = pi * B_nu(T), multiplied by radiating area A (m^2).
export function blackBodySurfaceWatts(
  band: SpectralBand,
  temperatureK: number,
  areaM2: number,
  emissivity: number | ((nuSentHz: number) => number) = 1,
  shiftG = 1,
): { readonly watts: number; readonly meanWattsPerHz: number } {
  if (!(temperatureK > 0) || !(areaM2 > 0) || !(shiftG > 0) || maxPlanckArgumentInBand(band, shiftG * temperatureK) > 710) {
    return { watts: 0, meanWattsPerHz: 0 };
  }
  return integrateBandWatts(band, nuHz => Math.PI * areaM2 * planckRadianceSiWPerM2SrHz(nuHz, temperatureK, emissivity, shiftG));
}

export function maxPlanckArgumentInBand(band: SpectralBand, temperatureK: number): number {
  if (!(temperatureK > 0)) return Infinity;
  return (H * band.nuLoHz) / (boltzmannErgK * temperatureK);
}

export function planckCgsAt(nuHz: number, temperatureK: number): number {
  return temperatureK > 0 ? planck(nuHz, temperatureK) : 0;
}

export function photonEnergyErg(nuHz: number): number {
  return H * nuHz;
}

export function kevOfNu(nuHz: number): number {
  return (H * nuHz) / (1e3 * EV);
}
