import { pow } from '../../../core/math/det';
import { dot } from '../../../core/math/vec';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import { synchrotronG } from '../../../core/physics/light/spectrum/cosmic-rays';
import { C, ME, MEC2, QE, SIGMA_T, T_CMB, integrateLog } from '../../../core/physics/light/spectrum/domain';
import { failed, succeeded, type Result } from '../../../core/result';
import type { JetFault } from './record';

// source: jets-nuclei/synch.py & holes/ageing.ts, Jaffe-Perola isotropic pitch-angle ageing table.
const AGE_MIN_LOG10 = -6;
const AGE_MAX_LOG10 = 3;
const AGE_SAMPLES = 240;
const AGE_STEP = (AGE_MAX_LOG10 - AGE_MIN_LOG10) / (AGE_SAMPLES - 1);
const AGE_INV_STEP = 1 / AGE_STEP;
// source: jets-nuclei/sources.py BN, typical dimensionless flux-tube field amplitude where emission peaks.
export const TYPICAL_TUBE_FIELD = 2.4;

const tableCache = new Map<number, Float64Array>();

function buildAgeTable(electronIndex: number): Float64Array {
  const key = Math.round(electronIndex * 1000);
  const hit = tableCache.get(key);
  if (hit) return hit;
  const share = (relative: number) => synchrotronG(1 / (relative * relative)) * pow(relative, -electronIndex);
  const fresh = integrateLog(share, 1 / 30, 1e3, 600);
  const logValues = new Float64Array(AGE_SAMPLES);
  for (let i = 0; i < AGE_SAMPLES; i++) {
    const ratio = pow(10, AGE_MIN_LOG10 + i * AGE_STEP);
    const cutoff = Math.sqrt(1 / ratio);
    if (cutoff <= 1 / 30) {
      logValues[i] = Math.log(1e-30);
      continue;
    }
    const aged = integrateLog(
      relative => share(relative) * pow(Math.max(0, 1 - relative / cutoff), electronIndex - 2),
      1 / 30,
      Math.min(1e3, cutoff),
      400,
    );
    logValues[i] = Math.log(Math.max(aged / fresh, 1e-30));
  }
  tableCache.set(key, logValues);
  return logValues;
}

// source: jets-nuclei/synch.py b_cmb, equivalent magnetic field of the CMB in microgauss: 3.24 * (1 + z)^2.
export function cmbFieldMicroG(redshiftZ: number): number {
  const stretch = 1 + redshiftZ;
  const uCmb = 7.5657e-15 * pow(T_CMB * stretch, 4);
  return Math.sqrt(8 * Math.PI * uCmb) * 1e6;
}

// source: jets-nuclei/synch.py & holes/radio.ts, Jaffe-Perola break frequency in GHz at field B (uG) and age (Myr).
export function breakFrequencyGHz(magneticMicroG: number, ageMyr: number, redshiftZ: number): Result<number, JetFault> {
  if (!(magneticMicroG > 0 && ageMyr > 0 && redshiftZ > -1 && Number.isFinite(magneticMicroG + ageMyr + redshiftZ))) {
    return failed({
      kind: 'invalid-jet-parameter',
      what: 'breakFrequencyGHz',
      says: 'Give positive magnetic field in microgauss, positive age in Myr, and redshift above -1.',
    });
  }
  const stretch = 1 + redshiftZ;
  const cmbMicroG = cmbFieldMicroG(redshiftZ);
  const root = 1590 * Math.sqrt(magneticMicroG / stretch) / ((magneticMicroG * magneticMicroG + cmbMicroG * cmbMicroG) * ageMyr);
  return succeeded(root * root);
}

// source: Jaffe & Perola 1973, exact break frequency in GHz from time-integrated magnetic and CMB loss integral (uG^2 Myr).
export function breakFrequencyFromLossGHz(
  magneticMicroGNow: number,
  lossIntegralMicroG2Myr: number,
  redshiftZNow: number,
): Result<number, JetFault> {
  if (
    !(
      magneticMicroGNow > 0 &&
      lossIntegralMicroG2Myr > 0 &&
      redshiftZNow > -1 &&
      Number.isFinite(magneticMicroGNow + lossIntegralMicroG2Myr + redshiftZNow)
    )
  ) {
    return failed({
      kind: 'invalid-jet-parameter',
      what: 'breakFrequencyFromLossGHz',
      says: 'Give positive present magnetic field in microgauss, positive loss integral in uG^2 Myr, and redshift above -1.',
    });
  }
  const root = (1590 * Math.sqrt(magneticMicroGNow / (1 + redshiftZNow))) / lossIntegralMicroG2Myr;
  return succeeded(root * root);
}

// source: jets-nuclei/sources.py nub, break frequency in GHz for 1 Myr in mean field B (uG) scaled by local field.
export function breakBaseGHz(magneticMicroG: number, redshiftZ: number): number {
  const stretch = 1 + redshiftZ;
  const cmbMicroG = cmbFieldMicroG(redshiftZ);
  const root = 1590 / ((magneticMicroG * magneticMicroG + cmbMicroG * cmbMicroG) * Math.sqrt(stretch));
  return root * root * magneticMicroG / TYPICAL_TUBE_FIELD;
}

// source: jets-nuclei/field.py age_cut, smooth log-space interpolation of the Jaffe-Perola ageing cutoff.
export function ageingCutoff(log10NuOverBreak: number, spectralIndex: number): number {
  const x = (log10NuOverBreak - AGE_MIN_LOG10) * AGE_INV_STEP;
  if (x <= 0) return 1;
  if (x >= AGE_SAMPLES - 1) return 0;
  const table = buildAgeTable(2 * spectralIndex + 1);
  const index = Math.floor(x);
  const frac = x - index;
  return Math.exp(table[index]! * (1 - frac) + table[index + 1]! * frac);
}

// source: Rybicki & Lightman / jets-nuclei/synch.py pol_fraction, maximum linear polarisation (p + 1) / (p + 7/3).
export function maxPolarisationShare(spectralIndex: number): number {
  const p = 2 * spectralIndex + 1;
  return (p + 1) / (p + 7 / 3);
}

// source: jets-nuclei/synch.py break_gamma, Lorentz factor where radiative loss time equals t_s.
export function breakLorentzFactor(ageSeconds: number, magneticGauss: number, redshiftZ: number): number {
  const uB = (magneticGauss * magneticGauss) / (8 * Math.PI);
  const uCmb = 7.5657e-15 * pow(T_CMB * (1 + redshiftZ), 4);
  return 1 / ((4 * SIGMA_T) / (3 * ME * C) * (uB + uCmb) * ageSeconds);
}

// source: jets-nuclei/synch.py nu_c, critical synchrotron frequency in Hz for Lorentz factor gamma and field B (G).
export function criticalFrequencyHz(gamma: number, magneticGauss: number): number {
  return (3 * QE * magneticGauss * gamma * gamma) / (4 * Math.PI * ME * C);
}

// source: jets-nuclei/field.py, relativistic Doppler factor and Lorentz-aberrated comoving B_perp.
export function relativisticBeaming(
  tangent: Vec3,
  viewToEye: Vec3,
  field: Vec3,
  betaC: number,
): { readonly doppler: number; readonly bPerpSquared: number; readonly bTotalSquared: number; readonly bPerpVec: Vec3 } {
  const beta = Math.min(Math.max(betaC, 0), 0.9975);
  const mu = dot(viewToEye, tangent);
  const gamma = 1 / Math.sqrt(1 - beta * beta);
  const doppler = 1 / (gamma * (1 - beta * mu));
  const aberr = gamma * doppler * (mu - beta) - doppler * mu;
  const wx = doppler * viewToEye[0] + aberr * tangent[0];
  const wy = doppler * viewToEye[1] + aberr * tangent[1];
  const wz = doppler * viewToEye[2] + aberr * tangent[2];
  const bw = field[0] * wx + field[1] * wy + field[2] * wz;
  const px = field[0] - bw * wx;
  const py = field[1] - bw * wy;
  const pz = field[2] - bw * wz;
  return {
    doppler,
    bPerpSquared: px * px + py * py + pz * pz,
    bTotalSquared: dot(field, field),
    bPerpVec: [px, py, pz],
  };
}

// source: jets-nuclei/synch.py b_equipartition, equipartition field (Gauss) where U_e * kappa = B^2 / (8 pi).
export function equipartitionFieldGauss(
  emissivityCgs: number,
  frequencyHz: number,
  spectralIndex: number,
  gammaMin = 100,
  gammaMax = 1e6,
  protonShare = 1,
): Result<{ readonly magneticGauss: number; readonly electronNorm: number }, JetFault> {
  if (!(emissivityCgs > 0 && frequencyHz > 0 && Number.isFinite(emissivityCgs + frequencyHz))) {
    return failed({
      kind: 'invalid-jet-parameter',
      what: 'equipartitionFieldGauss',
      says: 'Give positive synchrotron emissivity in erg/s/cm3/Hz/sr and positive frequency in Hz.',
    });
  }
  const p = 2 * spectralIndex + 1;
  const pref = Math.sqrt(3) * QE * QE * QE / (4 * Math.PI * MEC2);
  const gammaIntegral = integrateLog(g => pow(g, 2 - p), gammaMin, gammaMax, 240);
  let lo = -9, hi = 1;
  let lastK = 0;
  for (let step = 0; step < 50; step++) {
    const mid = 0.5 * (lo + hi);
    const fieldG = pow(10, mid);
    const bPerp = 0.8 * fieldG;
    const jUnit = pref * bPerp * integrateLog(
      g => synchrotronG(frequencyHz / criticalFrequencyHz(g, bPerp)) * pow(g, -p),
      gammaMin,
      gammaMax,
      240,
    );
    const electronK = jUnit > 0 ? emissivityCgs / jUnit : 0;
    lastK = electronK;
    const uParticles = protonShare * electronK * MEC2 * gammaIntegral;
    const uField = (fieldG * fieldG) / (8 * Math.PI);
    if (uParticles > uField) lo = mid;
    else hi = mid;
  }
  return succeeded({ magneticGauss: pow(10, 0.5 * (lo + hi)), electronNorm: lastK });
}
