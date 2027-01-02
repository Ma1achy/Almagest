import { atomicMassKg, boltzmannJK } from '../../../../core/physics/constants';
import { STUFF_ATOMIC_MASS_U, type StuffElement } from '../../../../core/physics/matter/substances/tables/elements';
import { EYES, lightLimit, type Eye } from '../../../../makers/shared/small/eyes';
import type { Moment } from '../../../../universe/time/clock';
import { diffusion, jostleIn, nowOf, Swimmer, WINDOW_S, type SWIMMERS } from '../motion';
import type { InwardEyeReading, InwardMotion, InwardSubject } from '../gives';

export interface ElementPhysics {
  readonly symbol: StuffElement;
  readonly atomicNumber: number;
  readonly massNumber: number;
  readonly atomicMassU: number;
  readonly radiusM: number;
  readonly nuclearRadiusM: number;
}

// source: Pyykko (2009) covalent radii in pm and Angeli & Marinova (2013) nuclear charge radii in fm (r0 = 1.25 fm for unmeasured)
const ELEMENT_DATA: Readonly<Record<StuffElement, readonly [z: number, massNumber: number, radiusPm: number, nuclearFm?: number]>> = {
  H: [1, 1, 32, 0.8409],
  He: [2, 4, 46, 1.6755],
  Li: [3, 7, 133, 2.444],
  C: [6, 12, 75, 2.4702],
  N: [7, 14, 71, 2.5582],
  O: [8, 16, 63, 2.6991],
  Ne: [10, 20, 67, 3.0055],
  Na: [11, 23, 155, 2.9936],
  Mg: [12, 24, 139, 3.057],
  Al: [13, 27, 126, 3.061],
  Si: [14, 28, 116, 3.1224],
  P: [15, 31, 111, 3.1889],
  S: [16, 32, 103, 3.2611],
  Cl: [17, 35, 99, 3.3654],
  Ar: [18, 40, 96, 3.4274],
  K: [19, 39, 196, 3.4349],
  Ca: [20, 40, 171, 3.4776],
  Ti: [22, 48, 136, 3.5921],
  Fe: [26, 56, 116, 3.7377],
  Ni: [28, 58, 110, 3.7757],
  Cu: [29, 63, 112, 3.8823],
  Zn: [30, 64, 118, 3.9283],
  Nb: [41, 93, 147, 4.324],
  Au: [79, 197, 124, 5.4371],
  Pb: [82, 208, 144, 5.5012],
  Th: [90, 232, 175, 5.7848],
  U: [92, 238, 170, 5.8571],
};

// source: nuclear charge radius empirical law R = r0 * A^(1/3), r0 = 1.25 fm
const NUCLEAR_R0_M = 1.25e-15;

export function elementPhysics(symbol: StuffElement): ElementPhysics {
  const [atomicNumber, massNumber, radiusPm, nuclearFm] = ELEMENT_DATA[symbol];
  return {
    symbol,
    atomicNumber,
    massNumber,
    atomicMassU: STUFF_ATOMIC_MASS_U[symbol],
    radiusM: radiusPm * 1e-12,
    nuclearRadiusM: nuclearFm !== undefined ? nuclearFm * 1e-15 : NUCLEAR_R0_M * Math.cbrt(massNumber),
  };
}

// source: Vogel-Fulcher-Tammann fit to liquid water dynamic viscosity (Kestin et al. 1978), Pa s
export function waterViscosityPaS(temperatureK: number): number {
  const clampedK = Math.max(250, Math.min(640, temperatureK));
  return 2.414e-5 * 10 ** (247.8 / (clampedK - 140));
}

// source: Sutherland formula for dry air dynamic viscosity (T0 = 273.15 K, mu0 = 1.716e-5 Pa s, S = 110.4 K)
export function airViscosityPaS(temperatureK: number): number {
  const clampedK = Math.max(40, temperatureK);
  const ratio = clampedK / 273.15;
  return 1.716e-5 * (ratio ** 1.5) * (273.15 + 110.4) / (clampedK + 110.4);
}

// source: equipartition theorem, v_rms = sqrt(3 k_B T / m), m/s
export function thermalRmsSpeedMS(temperatureK: number, massKg: number): number {
  if (!(temperatureK > 0 && massKg > 0)) return 0;
  return Math.sqrt(3 * boltzmannJK * temperatureK / massKg);
}

// source: Debye/Einstein lattice vibration amplitude u_rms = sqrt(k_B T / (m * omega_D^2)), omega_D = c_s * (6 pi^2 n)^(1/3)
export function latticeVibrationAmplitudeM(
  temperatureK: number,
  atomMassKg: number,
  soundSpeedMS: number,
  densityKgM3: number,
): number {
  if (!(temperatureK > 0 && atomMassKg > 0 && soundSpeedMS > 0 && densityKgM3 > 0)) return 0;
  const numberDensityM3 = densityKgM3 / atomMassKg;
  const debyeOmegaRadS = soundSpeedMS * Math.cbrt(6 * Math.PI * Math.PI * numberDensityM3);
  return Math.sqrt(boltzmannJK * temperatureK / (atomMassKg * debyeOmegaRadS * debyeOmegaRadS));
}

export interface MotionInput {
  readonly seed: number;
  readonly moment: Moment;
  readonly radiusM: number;
  readonly massKg: number;
  readonly temperatureK: number;
  readonly medium: 'solid' | 'water' | 'air';
  readonly soundSpeedMS: number;
  readonly densityKgM3: number;
  readonly swimmerKind?: keyof typeof SWIMMERS;
}

export function inwardMotionAt(input: MotionInput): InwardMotion {
  const { seed, moment, radiusM, massKg, temperatureK, medium, soundSpeedMS, densityKgM3, swimmerKind } = input;
  const safeT = Math.max(0, temperatureK);
  const rmsSpeedMS = thermalRmsSpeedMS(safeT, massKg);
  const now = nowOf(moment);

  if (medium === 'solid') {
    const vibrationAmplitudeM = latticeVibrationAmplitudeM(safeT, massKg, soundSpeedMS, densityKgM3);
    const omega = soundSpeedMS / Math.max(radiusM, 1e-15);
    const phase = (now.u + (now.k & 1023)) * Math.min(omega * WINDOW_S, 1e6);
    const sx = Math.sin(phase + (seed & 255) * 0.02454369);
    const sy = Math.cos(phase * 1.13 + ((seed >>> 8) & 255) * 0.02454369);
    const sz = Math.sin(phase * 0.87 + ((seed >>> 16) & 255) * 0.02454369);
    return {
      temperatureK: safeT,
      diffusionM2S: 0,
      rmsSpeedMS,
      vibrationAmplitudeM,
      displacementM: [vibrationAmplitudeM * sx, vibrationAmplitudeM * sy, vibrationAmplitudeM * sz],
      speedMS: 0,
      law: 'Debye lattice thermal oscillation u_rms = sqrt(k_B T / (m omega_D^2))',
    };
  }

  const viscosityPaS = medium === 'water' ? waterViscosityPaS(safeT) : airViscosityPaS(safeT);
  const diffusionM2S = safeT > 0 ? diffusion(Math.max(radiusM, 1e-11), safeT, viscosityPaS) : 0;
  const dx = diffusionM2S > 0 ? jostleIn(seed, 1, now.k, now.u, diffusionM2S, WINDOW_S, 10) : 0;
  const dy = diffusionM2S > 0 ? jostleIn(seed, 2, now.k, now.u, diffusionM2S, WINDOW_S, 10) : 0;
  const dz = diffusionM2S > 0 ? jostleIn(seed, 3, now.k, now.u, diffusionM2S, WINDOW_S, 10) : 0;

  if (swimmerKind && medium === 'water' && safeT >= 265 && safeT <= 395) {
    // source: Q10 = 2 metabolic temperature scaling for ectotherm/microbe motility around 293 K
    const q10 = 2 ** Math.max(-2, Math.min(2, (safeT - 293) / 10));
    const swimmer = new Swimmer(swimmerKind, seed, ((seed & 1023) / 1024) * 2 * Math.PI);
    const run = swimmer.run(now);
    const activeSpeedMS = swimmerKind === 'ciliate' ? 900e-6 * q10 : swimmerKind === 'whip' ? 110e-6 * q10 : 22e-6 * q10;
    return {
      temperatureK: safeT,
      viscosityPaS,
      diffusionM2S,
      rmsSpeedMS,
      vibrationAmplitudeM: 0,
      displacementM: [run.x * q10 + dx, run.y * q10 + dy, dz],
      speedMS: activeSpeedMS,
      law: 'Run-and-tumble motility scaled by Q10(T) plus Stokes-Einstein Brownian motion',
    };
  }

  return {
    temperatureK: safeT,
    viscosityPaS,
    diffusionM2S,
    rmsSpeedMS,
    vibrationAmplitudeM: 0,
    displacementM: [dx, dy, dz],
    speedMS: rmsSpeedMS,
    law: medium === 'water'
      ? 'Stokes-Einstein diffusion D = k_B T / (6 pi eta(T) r) in liquid water'
      : 'Maxwell-Boltzmann thermal speed and Sutherland-viscosity gas diffusion',
  };
}

// source: Rayleigh diffraction limit 0.61 * 550 nm / 1.4 = 240 nm; electron & probe limits from EYES
const LIGHT_SHARP_M = lightLimit(550e-9, 1.4);
// source: below ~3 Angstroms (3e-10 m) individual atomic electron clouds and nuclei are schematic drawings, not instrument images
const DRAWN_BELOW_M = 3.0e-10;

export function eyeForScale(sizeM: number, subject: InwardSubject): InwardEyeReading {
  let eye: Eye;
  if (sizeM >= 2e-2) {
    eye = 'camera';
  } else if (sizeM >= 2e-3) {
    eye = 'macro';
  } else if (sizeM >= LIGHT_SHARP_M) {
    if (subject === 'water') eye = 'dark field';
    else if (subject === 'leaf' && sizeM <= 5e-5 && sizeM >= 8e-6) eye = 'fluorescence';
    else if (subject === 'alien' && sizeM <= 2e-4) eye = 'polarised';
    else eye = 'light';
  } else if (sizeM >= EYES.sem.sharp) {
    if (subject === 'rock' || subject === 'soil' || subject === 'metal' || subject === 'shell' || subject === 'ice') {
      eye = 'sem';
    } else {
      eye = 'tem';
    }
  } else if (sizeM >= EYES.cryo.sharp) {
    eye = subject === 'rock' || subject === 'metal' || subject === 'ice' ? 'probe' : 'cryo';
  } else if (sizeM >= Math.max(EYES.probe.sharp, DRAWN_BELOW_M)) {
    eye = 'probe';
  } else {
    eye = 'drawn';
  }
  const info = EYES[eye];
  return {
    eye,
    label: info.label,
    resolutionM: info.sharp,
    schematic: eye === 'drawn',
  };
}

export const atomMassKgOf = (symbol: StuffElement): number => STUFF_ATOMIC_MASS_U[symbol] * atomicMassKg;
