import { kiloparsecM, lightSpeedMS, lightSpeedUmS, parsecCm, parsecM, protonKg, solarMassKg } from '../../../core/physics/constants';
import { EV } from '../../../core/physics/light/spectrum/domain';
import { across, cross, len, scale, unit } from '../../../core/math/vec';
import { smoothstep01 } from '../../../core/math/smooth';
import type { Vec3 } from '../../../core/physics/frames/coordinates';
import { grainOptics } from '../../../core/physics/light/dust/grain';
import { phaseHg } from '../../../core/physics/light/phase.twin';
import { planckUm } from '../../../core/physics/light/planck';
import { childOf, draw } from '../../../core/random/chain';
import { gravityRadius } from '../../../universe/systems/stars/hole';
import type { Moment } from '../../../universe/time/clock';
import type { Feeding } from '../holes/feeding';
import { jetBendRg, type Lobes } from '../holes/lobes';
import { fbmNoise3, gradNoiseValue3, gradNoiseValue3x3Into } from './noise';
import {
  buildSphericalOpticalTable,
  lookupSphericalOpticalTable,
  type SphericalOpticalTable,
} from './optical-depth';
import type {
  DustRingRecord,
  FlowShock,
  FlowTube,
  JetBaseRecord,
  JetPointPacket,
  JetSystemRecord,
  OutflowCavityRecord,
} from './record';
import { breakBaseGHz, breakFrequencyFromLossGHz, breakFrequencyGHz, cmbFieldMicroG } from './synchrotron';
import { buildFlowTube, helicalWander } from './tube';

export type TorusOpticalTable = SphericalOpticalTable;

export interface GalacticHeartJetInput {
  readonly address: string;
  readonly seed: number;
  readonly moment: Moment;
  readonly massSun: number;
  readonly spin: number;
  readonly eddington: number;
  readonly luminosityW: number;
  readonly jetPowerW: number;
  readonly torusCover: number;
  readonly dustRadiusM: number;
  readonly axis: Vec3;
  readonly lobes: Lobes;
  readonly history?: readonly Feeding[];
  readonly redshiftZ: number;
  readonly haloMassMsun: number;
  readonly ambientHydrogenCm3: number;
  readonly ambientTemperatureK: number;
  readonly ambientMagneticMicroG: number;
  readonly galaxyVelocityKmS: Vec3;
  readonly sheathFieldBoost?: number;
}

// source: Begelman, Rees & Blandford 1979, Nature 279, 770, Euler ram-pressure bending radius R_bend = r_j * P_jet / (pi r_j^2 c rho_icm v_gal^2).
export function ramPressureBendKpc(
  jetPowerW: number,
  jetRadiusKpc: number,
  ambientHydrogenCm3: number,
  galaxySpeedKmS: number,
): { readonly ramPressurePa: number; readonly bendRadiusKpc: number } {
  const rhoKgM3 = ambientHydrogenCm3 * 1e6 * 1.36 * protonKg;
  const speedMS = galaxySpeedKmS * 1000;
  const ramPressurePa = rhoKgM3 * speedMS * speedMS;
  if (!(ramPressurePa > 1e-18) || !(jetPowerW > 0)) {
    return { ramPressurePa, bendRadiusKpc: Infinity };
  }
  const rJetM = Math.max(jetRadiusKpc * kiloparsecM, 0.05 * kiloparsecM);
  const jetRamPa = jetPowerW / (Math.PI * rJetM * rJetM * lightSpeedMS);
  const bendM = rJetM * (jetRamPa / ramPressurePa);
  return { ramPressurePa, bendRadiusKpc: Math.max(1.5, bendM / kiloparsecM) };
}

// source: Ledlow & Owen 1996 / Bicknell 1995, continuous Fanaroff-Riley index [0 = FR-I plume, 1 = FR-II double].
export function fanaroffRileyIndex(jetPowerW: number, haloMassMsun: number): number {
  const thresholdW = 1e37 * Math.pow(Math.max(haloMassMsun, 1e10) / 1e13, 0.45);
  return smoothstep01(-0.8, 0.8, Math.log10(Math.max(jetPowerW, 1e25) / thresholdW));
}

function detectRestartedOutburst(history: readonly Feeding[] | undefined): {
  readonly restarted: boolean;
  readonly innerShare: number;
  readonly innerAgeMyr: number;
} {
  if (!history || history.length < 6) return { restarted: false, innerShare: 0, innerAgeMyr: 0 };
  const now = history[history.length - 1]!;
  if (!(now.jetPowerW > 1e35)) return { restarted: false, innerShare: 0, innerAgeMyr: 0 };
  let peakPower = now.jetPowerW;
  for (let i = 0; i < history.length; i++) {
    if (history[i]!.jetPowerW > peakPower) peakPower = history[i]!.jetPowerW;
  }
  if (now.jetPowerW < 0.15 * peakPower) return { restarted: false, innerShare: 0, innerAgeMyr: 0 };
  let troughIndex = -1;
  let troughPower = now.jetPowerW;
  for (let i = history.length - 2; i >= 1; i--) {
    const dtMyr = (now.cosmicGyr - history[i]!.cosmicGyr) * 1000;
    if (dtMyr > 260) break;
    if (history[i]!.jetPowerW < troughPower) {
      troughPower = history[i]!.jetPowerW;
      troughIndex = i;
    }
    if (troughPower < 0.20 * now.jetPowerW) break;
  }
  if (troughIndex <= 1 || troughPower >= 0.30 * now.jetPowerW) return { restarted: false, innerShare: 0, innerAgeMyr: 0 };
  let earlierPeak = 0;
  for (let i = troughIndex - 1; i >= 0; i--) {
    const dtMyr = (now.cosmicGyr - history[i]!.cosmicGyr) * 1000;
    if (dtMyr > 650) break;
    earlierPeak = Math.max(earlierPeak, history[i]!.jetPowerW);
  }
  if (earlierPeak < Math.max(2.5 * troughPower, 0.35 * now.jetPowerW)) return { restarted: false, innerShare: 0, innerAgeMyr: 0 };
  const innerAgeMyr = Math.max(1, (now.cosmicGyr - history[troughIndex]!.cosmicGyr) * 1000);
  const totalSpanMyr = Math.max(innerAgeMyr * 2, Math.min((now.cosmicGyr - history[0]!.cosmicGyr) * 1000, 650));
  return {
    restarted: true,
    innerShare: Math.min(0.45, Math.max(0.18, Math.sqrt(innerAgeMyr / totalSpanMyr))),
    innerAgeMyr,
  };
}

function headProfile(x: number, sharp: number): number {
  const clamped = Math.min(Math.max(x, 0), 1);
  return Math.pow(Math.max(0, 1 - Math.pow(clamped, sharp)), 1 / sharp);
}

const TORUS_NOISE = new Float64Array(3);

// source: jets-nuclei/nucleus.py torus, clumpy flared spiral dust sheet and hollow polar wind cone (tau_V per pc).
export function torusDustTauPerPc(xPc: number, yPc: number, zPc: number, timeMyr: number, ring: DustRingRecord): number {
  const r = Math.hypot(xPc, yPc, zPc);
  const rd = Math.max(ring.sublimationRadiusPc, 1e-4);
  if (r < 0.6 * rd || r > ring.outerRadiusPc) return 0;
  const rh = Math.hypot(xPc, yPc) + 1e-9;
  const phi = Math.atan2(yPc, xPc);
  const mu = Math.abs(zPc) / r;
  const lr = Math.log(r / rd);
  gradNoiseValue3x3Into((xPc / r) * 1.6 + 3, (yPc / r) * 1.6, 1.1 * lr + (zPc / r) * 1.3, ring.seed + 1, TORUS_NOISE);
  const w0 = TORUS_NOISE[0]!, w4 = TORUS_NOISE[1]!, w8 = TORUS_NOISE[2]!;
  const zz = zPc / rh + 0.16 * w0;
  const an = phi + 1.7 * lr + 0.35 * w4;
  const subScale = (0.35 + 0.75 * Math.sqrt((mu * (1 + 2 * mu)) / 3)) * (1 + 0.30 * w8);
  const front = 1 / (1 + Math.exp(-(r / rd - subScale) / 0.07));
  const u0 = 2.1 * Math.cos(an) + 0.5 * w4;
  const u1 = 2.1 * Math.sin(an) + 0.5 * w8;
  const u2 = 1.9 * lr + 0.7 * w0;
  const v = 2.6 * zz;
  const hh = 0.20 * Math.pow(r / rd, 0.13);
  let sheet = 0;
  const sheetEnv = Math.exp(-0.5 * (zz / hh) ** 2) * Math.pow(rd / r, 1.35) * Math.exp(-((r / (14 * rd)) ** 2));
  const oct = r < 4 * rd ? 3 : 2;
  if (sheetEnv > 1e-4) {
    const n1 = fbmNoise3(u0 * 1.5, u1 * 1.5 + 1.3 * v, u2 * 1.5 + v, ring.seed + 11, oct, 0.72);
    const ridge = 1 - 3.2 * Math.abs(gradNoiseValue3(u0 * 3 + n1, u1 * 3 + v, u2 * 3 + 2 * v, ring.seed + 31));
    sheet = sheetEnv * Math.exp(ring.roughness * 3.4 * n1 + 0.8 * ridge - 0.5 * ring.roughness * ring.roughness);
  }
  const c0 = Math.cos(ring.openHalfAngleRad + 0.10 * w4);
  const wall = Math.exp(-(((mu - c0) / (0.10 + 0.02 * Math.max(lr, 0))) ** 2));
  let wind = 0;
  const windEnv = ring.windShare * (wall + 0.05) * Math.pow(rd / r, 1.55) * Math.exp(-((r / (15 * rd)) ** 2)) * Math.min(1, r / rd - 0.6);
  if (windEnv > 1e-4) {
    const q0 = 3.4 * Math.cos(phi + 0.5 * lr) + 0.6 * w0;
    const q1 = 3.4 * Math.sin(phi + 0.5 * lr) + 0.6 * w4;
    const n2 = fbmNoise3(q0 * 1.3, q1 * 1.3 + 4 * mu, 1.15 * lr - 0.3 * timeMyr, ring.seed + 51, oct, 0.75);
    const thin = 1 - 3.0 * Math.abs(gradNoiseValue3(q0 * 2.4 + n2, q1 * 2.4 + 6 * mu, 1.6 * lr - 0.3 * timeMyr, ring.seed + 71));
    wind = windEnv * Math.exp(3.6 * n2 + 1.3 * thin - 1.6);
  }
  return (ring.opticalDepthV / rd) * front * (sheet + Math.max(wind, 0));
}

export function buildTorusOpticalDepthTable(
  ring: DustRingRecord,
  timeMyr = 0,
  grid: readonly [nPhi: number, nTheta: number, nR: number] = [48, 32, 36],
): TorusOpticalTable {
  return buildSphericalOpticalTable(
    0.3 * ring.sublimationRadiusPc,
    ring.outerRadiusPc,
    [0, 0, 1],
    (x, y, z) => torusDustTauPerPc(x, y, z, timeMyr, ring),
    grid,
  );
}

export function lookupTorusOpticalDepth(table: TorusOpticalTable, xPc: number, yPc: number, zPc: number): number {
  return lookupSphericalOpticalTable(table, xPc, yPc, zPc);
}

// source: jets-nuclei/nucleus.py march, equilibrium dust temperature T ~ F^(1/5.6) capped at 1700 K with 1500 K sublimation throat.
export function torusDustSample(
  xPc: number,
  yPc: number,
  zPc: number,
  rayDir: Vec3,
  tauFromCentreV: number,
  wavelengthUm: number,
  ring: DustRingRecord,
): { readonly temperatureK: number; readonly sourceFunctionCgs: number; readonly kappaRel: number } {
  const r = Math.max(Math.hypot(xPc, yPc, zPc), 0.05 * ring.sublimationRadiusPc);
  const mu = Math.abs(zPc) / Math.max(Math.hypot(xPc, yPc, zPc), 1e-9);
  const anisotropy = (2 * mu * (1 + 2 * mu)) / 3 + 0.03;
  const diffuse = 0.06 * Math.exp(-0.02 * tauFromCentreV);
  const subRatio = (ring.sublimationRadiusPc / r) ** 2 * (anisotropy / 0.67) * (Math.exp(-1.6 * tauFromCentreV) + diffuse);
  const temperatureK = Math.min(1500 * Math.pow(Math.max(subRatio, 1e-12), 1 / 5.6), 1700);
  const optics = grainOptics(wavelengthUm, 3.1);
  const thermalCgs = 1e3 * planckUm(wavelengthUm, temperatureK) * (wavelengthUm * wavelengthUm / lightSpeedUmS);
  const cosScatter = -(xPc * rayDir[0] + yPc * rayDir[1] + zPc * rayDir[2]) / Math.max(Math.hypot(xPc, yPc, zPc), 1e-9);
  const phase = 4 * Math.PI * phaseHg(cosScatter, optics.g);
  const rCm = r * parsecCm;
  const lumErgS = ring.luminosityW * 1e7;
  const nuRef = lightSpeedUmS / 0.54;
  const nu = lightSpeedUmS / wavelengthUm;
  const centreLnu = (lumErgS / (9 * nuRef)) * Math.pow(nu / nuRef, -0.3);
  const scattered = wavelengthUm > 3
    ? 0
    : optics.albedo * ((centreLnu * anisotropy) / (4 * Math.PI * rCm * rCm * 4 * Math.PI))
      * (Math.exp(-tauFromCentreV * optics.k) * phase + 0.22 * Math.exp(-0.30 * tauFromCentreV * optics.k));
  return {
    temperatureK,
    sourceFunctionCgs: thermalCgs * (wavelengthUm > 3 ? 1 : 0.45) + scattered,
    kappaRel: optics.k,
  };
}

// source: jets-nuclei/nucleus.py ion_cone, UV escape fraction along any direction through the clumpy torus.
export function torusEscapeAtDirection(table: TorusOpticalTable, dirInTorusFrame: Vec3): number {
  const d = unit(dirInTorusFrame);
  const outer = scale(d, table.rMax * 0.98);
  const tau = lookupTorusOpticalDepth(table, outer[0], outer[1], outer[2]);
  const mu = Math.abs(d[2]);
  const discAnisotropy = (2 * mu * (1 + 2 * mu)) / 3;
  return Math.exp(-1.2 * tau) * discAnisotropy;
}

// source: jets-nuclei/field.py icm, cluster hot-gas X-ray emissivity density^2 with swept-up ellipsoidal shock rim.
export function clusterHotGasDensitySquared(pointKpc: Vec3, cavity: OutflowCavityRecord): number {
  const r2 = pointKpc[0] ** 2 + pointKpc[1] ** 2 + pointKpc[2] ** 2;
  const core = Math.max(cavity.coreRadiusUnit, 2);
  let n = cavity.ambientHydrogenCm3 * Math.pow(1 + r2 / (core * core), -0.75);
  if (cavity.shockDensityJump > 1) {
    const along = pointKpc[0] * cavity.axis[0] + pointKpc[1] * cavity.axis[1] + pointKpc[2] * cavity.axis[2];
    const across2 = Math.max(0, r2 - along * along);
    const semiA = Math.max(cavity.lengthUnit * 1.1, 1);
    const semiB = Math.max(cavity.widthUnit * 1.5, 0.5);
    let ellip = Math.sqrt((along / semiA) ** 2 + across2 / (semiB * semiB));
    ellip *= 1 + 0.10 * gradNoiseValue3((3 * pointKpc[0]) / semiB, (3 * pointKpc[1]) / semiB, (3 * pointKpc[2]) / semiB, cavity.seed);
    if (ellip < 1) n *= cavity.shockDensityJump * (0.45 + 0.55 * Math.pow(ellip, 6));
  }
  return n * n;
}

function outburstAgeingState(
  history: readonly Feeding[] | undefined,
  lobeAgeMyr: number,
  magneticMicroG: number,
  redshiftZ: number,
  activeJetShare: number,
): {
  readonly headAgeMyr: number;
  readonly coreAgeMyr: number;
  readonly dormantMyr: number;
  readonly headLossMicroG2Myr: number;
  readonly coreLossMicroG2Myr: number;
} {
  const bCmb = cmbFieldMicroG(redshiftZ);
  const lossRate = magneticMicroG * magneticMicroG + bCmb * bCmb;
  if (!history || history.length < 2) {
    const dormantMyr = (1 - activeJetShare) * lobeAgeMyr * 0.45;
    const headAgeMyr = 0.12 + dormantMyr;
    return {
      headAgeMyr,
      coreAgeMyr: lobeAgeMyr,
      dormantMyr,
      headLossMicroG2Myr: lossRate * headAgeMyr,
      coreLossMicroG2Myr: lossRate * lobeAgeMyr,
    };
  }
  const now = history[history.length - 1]!;
  let peakPower = 0;
  for (let i = 0; i < history.length; i++) peakPower = Math.max(peakPower, history[i]!.jetPowerW);
  const activeFloor = Math.max(1e35, 0.08 * peakPower);
  let lastActiveIdx = history.length - 1;
  while (lastActiveIdx > 0 && history[lastActiveIdx]!.jetPowerW < activeFloor) lastActiveIdx--;
  let burstStartIdx = lastActiveIdx;
  const burstFloor = Math.max(1e34, 0.02 * peakPower);
  while (burstStartIdx > 0 && history[burstStartIdx - 1]!.jetPowerW >= burstFloor) burstStartIdx--;
  const dormantMyr = Math.max(0, (now.cosmicGyr - history[lastActiveIdx]!.cosmicGyr) * 1000);
  const burstSpanMyr = Math.max(4, (history[lastActiveIdx]!.cosmicGyr - history[burstStartIdx]!.cosmicGyr) * 1000);
  const headAgeMyr = dormantMyr + 0.12;
  // source: Jaffe & Perola 1973, backflow plasma near the core carries the cocoon's accumulated synchrotron age even during a fresh active burst.
  const cocoonBackAgeMyr = Math.max(burstSpanMyr, Math.min(lobeAgeMyr, 150));
  const coreAgeMyr = Math.max(headAgeMyr + 4, dormantMyr + cocoonBackAgeMyr);
  const integrateLoss = (fromIndex: number, minAgeMyr: number): number => {
    let total = 0;
    let coveredMyr = 0;
    for (let i = Math.max(1, fromIndex + 1); i < history.length; i++) {
      const dtMyr = Math.max(0, (history[i]!.cosmicGyr - history[i - 1]!.cosmicGyr) * 1000);
      const localPower = 0.5 * (history[i - 1]!.jetPowerW + history[i]!.jetPowerW);
      const localBoost = localPower >= activeFloor ? 1.15 : 1.0;
      const bStep = magneticMicroG * localBoost;
      total += (bStep * bStep + bCmb * bCmb) * dtMyr;
      coveredMyr += dtMyr;
    }
    if (coveredMyr < minAgeMyr) total += lossRate * (minAgeMyr - coveredMyr);
    return Math.max(total, lossRate * 0.12);
  };
  return {
    headAgeMyr,
    coreAgeMyr,
    dormantMyr,
    headLossMicroG2Myr: integrateLoss(lastActiveIdx, headAgeMyr),
    coreLossMicroG2Myr: integrateLoss(burstStartIdx, coreAgeMyr),
  };
}

export function buildGalacticHeartJet(input: GalacticHeartJetInput): JetSystemRecord {
  const axis = unit(input.axis);
  const basisU = across(axis);
  const halfKpc = Math.max(input.lobes.lengthKpc, 0.25);
  const lobeAgeMyr = Math.max(input.lobes.meanAgeMyr, 0.5);
  const historicalPowerW = input.lobes.energyJ > 0
    ? input.lobes.energyJ / Math.max(2 * lobeAgeMyr * 3.15576e13, 3.15576e13)
    : 0;
  let historyPeakPowerW = input.jetPowerW;
  if (input.history) {
    for (let i = 0; i < input.history.length; i++) {
      if (input.history[i]!.jetPowerW > historyPeakPowerW) historyPeakPowerW = input.history[i]!.jetPowerW;
    }
  }
  const morphPowerW = Math.max(input.jetPowerW, historicalPowerW, historyPeakPowerW);
  const frIndex = fanaroffRileyIndex(morphPowerW, input.haloMassMsun);
  const activityRatio = historyPeakPowerW > 0 ? input.jetPowerW / historyPeakPowerW : 1;
  const activeJetShare = smoothstep01(1e33, 1e35, input.jetPowerW) * smoothstep01(0.02, 0.25, activityRatio);
  const dormantShare = 1 - activeJetShare;
  // source: Croston et al. 2005 / Ineson et al. 2017, cocoon magnetic energy ~5% of lobe internal energy.
  const lobeVolumeCm3 = 0.101 * Math.pow(halfKpc * 1000 * parsecCm, 3);
  const cocoonEnergyDensity = input.lobes.energyJ > 0 ? (0.05 * input.lobes.energyJ * 1e7) / Math.max(lobeVolumeCm3, 1) : 0;
  const cocoonFieldMicroG = Math.sqrt(8 * Math.PI * cocoonEnergyDensity) * 1e6;
  const meanFieldMicroG = Math.max(
    input.ambientMagneticMicroG,
    Math.min(55, Math.hypot(input.ambientMagneticMicroG, cocoonFieldMicroG)),
  );
  const ageing = outburstAgeingState(input.history, lobeAgeMyr, meanFieldMicroG, input.redshiftZ, activeJetShare);
  const nuBase = breakBaseGHz(meanFieldMicroG, input.redshiftZ);
  const galSpeedKmS = len(input.galaxyVelocityKmS);
  const windDir = galSpeedKmS > 10 ? scale(unit(input.galaxyVelocityKmS), -1) : basisU;
  const jetBaseWidthKpc = Math.max(0.12, Math.min(halfKpc * 0.015, 0.8));
  const { ramPressurePa, bendRadiusKpc } = ramPressureBendKpc(
    morphPowerW,
    jetBaseWidthKpc,
    input.ambientHydrogenCm3,
    galSpeedKmS,
  );
  const bendStrength = Number.isFinite(bendRadiusKpc) ? smoothstep01(3.8, 0.35, bendRadiusKpc / halfKpc) : 0;
  const restart = detectRestartedOutburst(input.history);
  const sheathBoost = input.sheathFieldBoost ?? 0.35;

  const tubes: FlowTube[] = [];
  const points: JetPointPacket[] = [];
  const radioPowerW = morphPowerW * (0.015 + 0.035 * frIndex) * (0.15 + 0.85 * activeJetShare);

  const windProjAxis = windDir[0] * axis[0] + windDir[1] * axis[1] + windDir[2] * axis[2];
  const windPerpRaw: Vec3 = [
    windDir[0] - windProjAxis * axis[0],
    windDir[1] - windProjAxis * axis[1],
    windDir[2] - windProjAxis * axis[2],
  ];
  const windPerp = len(windPerpRaw) > 1e-4 ? unit(windPerpRaw) : basisU;
  const windSide = cross(axis, windPerp);

  for (const lobeSign of [1, -1] as const) {
    const sideSeed = childOf(input.seed, 'part', lobeSign > 0 ? 100 : 150);
    const sideLen = halfKpc * (lobeSign > 0 ? 1 : 0.93);
    const isBentTail = bendStrength > 0.45;
    const nLobe = isBentTail ? 116 : 88;
    const zStart = isBentTail ? 0.0 : (0.14 - 0.06 * dormantShare);
    const zEnd = isBentTail ? 1.0 : 1.04;
    const zCoords = Array.from({ length: nLobe }, (_, i) => {
      const u = i / (nLobe - 1);
      const q = isBentTail ? Math.pow(u, 1.5) : u;
      return (zStart + (zEnd - zStart) * q) * sideLen;
    });
    const wanderAmp = isBentTail
      ? 0.048 * sideLen
      : (0.032 + 0.046 * (1 - frIndex)) * sideLen;
    const wanderWave = isBentTail
      ? 0.45 * sideLen
      : (1.55 - 0.85 * (1 - frIndex)) * sideLen;
    const wander = helicalWander(zCoords, sideSeed + 3, wanderAmp, wanderWave, isBentTail ? 1.3 : 1.15);

    const lobePts: Vec3[] = [];
    const lobeRadii: number[] = [];
    const lobeAmps: number[] = [];
    const lobeAges: number[] = [];
    const lobeSoft: number[] = [];
    const spineSpeeds: number[] = [];
    const sheathSpeeds: number[] = [];
    const lobeShocks: FlowShock[] = [];

    // source: jets-nuclei/sources.py tailed & cygnus, asymmetric ram-pressure bending radius and lopsided backflow cocoon.
    const rcTail = Math.min(Math.max(bendRadiusKpc, 0.070 * sideLen), 0.135 * sideLen) * (lobeSign > 0 ? 1.0 : 0.82);
    const lopsidedSide = (draw(sideSeed, 'jet.lobe.side') - 0.5) * 0.13 * sideLen;
    const lopsidedOut = (draw(sideSeed, 'jet.lobe.out') - 0.5) * 0.08 * sideLen;
    const billowPhase = draw(sideSeed, 'jet.lobe.billow') * 2 * Math.PI;

    for (let i = 0; i < nLobe; i++) {
      const z = zCoords[i]!;
      const s = z / sideLen;
      const sideReach = bendStrength > 0.05
        ? lobeSign * ((1 - bendStrength) * z + bendStrength * rcTail * 1.45 * (1 - Math.exp(-z / rcTail)))
        : lobeSign * z;
      const sweptBack = bendStrength > 0.05
        ? bendStrength * Math.max(0, z - rcTail * (1 - Math.exp(-z / rcTail)))
        : 0;
      const mergeW = bendStrength * smoothstep01(0.12, 0.81, s);
      const braidPhase = (z / Math.max(0.22 * sideLen, 1)) + (lobeSign > 0 ? 0 : Math.PI) + 0.8;
      // source: jets-nuclei/sources.py tailed, wander stays transverse to sweptBack so the bent tail never folds backwards.
      const sidePos = sideReach * (1 - mergeW) + mergeW * 0.032 * sideLen * Math.cos(braidPhase) * (1 + 0.30 * s) + bendStrength * wander.offsetX[i]!;
      const perpPos = sweptBack + (1 - bendStrength) * (wander.offsetX[i]! + lopsidedSide * smoothstep01(0.25, 0.90, s));
      const outPos = (isBentTail ? 0.6 : 1.0) * wander.offsetY[i]! + mergeW * 0.030 * sideLen * Math.sin(braidPhase) + (1 - bendStrength) * lopsidedOut * smoothstep01(0.25, 0.90, s);
      lobePts.push([
        sidePos * axis[0] + perpPos * windPerp[0] + outPos * windSide[0],
        sidePos * axis[1] + perpPos * windPerp[1] + outPos * windSide[1],
        sidePos * axis[2] + perpPos * windPerp[2] + outPos * windSide[2],
      ]);

      const puff = 1 + 0.20 * dormantShare;
      const billowMod = 1 + 0.18 * Math.sin(s * 7.8 + billowPhase) * smoothstep01(0.22, 0.85, s);
      const fr2Radius = 0.185 * sideLen * puff * billowMod * (0.24 + 0.76 * smoothstep01(0.06, 0.52, s)) * (1 - 0.15 * smoothstep01(0.56, 0.96, s)) * headProfile((s - 0.73) / 0.31, 2.4) + 0.010 * sideLen;
      const fr1Radius = 0.010 * sideLen + 0.13 * sideLen * smoothstep01(0.03, 0.22, s) + 0.12 * sideLen * Math.pow(Math.max(0, s - 0.12), 0.85);
      // source: jets-nuclei/sources.py tailed, slender arched jets widening smoothly into a turbulent tearing tail.
      const tailRadius = sideLen * (0.0014 + 0.0155 * Math.min(s / 0.145, 1) + 0.075 * Math.pow(Math.max(0, s - 0.065), 0.68));
      const straightRadius = fr2Radius * frIndex + fr1Radius * (1 - frIndex);
      lobeRadii.push(straightRadius * (1 - bendStrength) + tailRadius * bendStrength);

      const fr2Amp = (0.30 + 0.26 * s) * smoothstep01(0.14, 0.48, s);
      const fr1Amp = 1.6 * (0.14 + 0.86 * smoothstep01(0.02, 0.10, s)) * Math.pow(1 + s * 6, -1.6) * (1 - smoothstep01(0.45, 1, s));
      const tailAmp = 85 * Math.pow(1 + s * 32, -1.52) * (1 - smoothstep01(0.46, 0.98, s)) * smoothstep01(0.001, 0.010, s);
      const straightAmp = fr2Amp * frIndex + fr1Amp * (1 - frIndex);
      const amp = (straightAmp * (1 - bendStrength) + tailAmp * bendStrength) * (restart.restarted ? 0.24 : 1);
      lobeAmps.push(Math.max(amp, 1e-4));

      // source: Jaffe & Perola 1973, lobe backflow plasma has already left the termination shock and carries synchrotron age while only the jet and bow shock are freshly accelerated.
      const lobeHeadAge = ageing.headAgeMyr + 0.045 * Math.min(ageing.coreAgeMyr, 32);
      const fr2Age = lobeHeadAge + Math.max(ageing.coreAgeMyr - lobeHeadAge, 0) * Math.pow(1 - smoothstep01(-0.18, 1.04, s), 0.90);
      const fr1Age = ageing.headAgeMyr + (ageing.coreAgeMyr - ageing.headAgeMyr) * Math.pow(smoothstep01(0.02, 1.0, s), 0.90);
      lobeAges.push(fr2Age * frIndex * (1 - bendStrength) + fr1Age * (1 - frIndex * (1 - bendStrength)));

      const activeFr2Soft = 0.56 - 0.20 * s;
      const straightSoft = (activeFr2Soft * frIndex + (0.44 + 0.34 * s) * (1 - frIndex)) * (1 - dormantShare) + 0.82 * dormantShare;
      const tailSoft = 0.38 + 0.48 * s;
      lobeSoft.push(restart.restarted ? 0.76 : straightSoft * (1 - bendStrength) + tailSoft * bendStrength);

      const vSpine = isBentTail
        ? 0.40 * Math.exp(-s * 16)
        : (1 - frIndex) * (0.76 * (1 - smoothstep01(0.08, 0.20, s)) + 0.48 * smoothstep01(0.08, 0.20, s) * (1 - smoothstep01(0.20, 0.60, s)) + 0.20 * smoothstep01(0.20, 0.60, s));
      spineSpeeds.push(vSpine);
      sheathSpeeds.push(vSpine * 0.45);
    }

    if (isBentTail) {
      // source: jets-nuclei/sources.py tailed, inner oblique shocks along the slender curved jet bases.
      for (const [frac, str] of [[0.011, 2.2], [0.022, 3.0], [0.035, 1.8], [0.052, 3.2], [0.072, 1.8], [0.095, 1.2]] as const) {
        lobeShocks.push({
          arcLength: frac * sideLen,
          strength: str,
          coneSlope: 0.4,
          decayUp: 0.25,
          decayDown: 1.5,
          innerRadiusShare: 0,
          wobble: 0.45,
          coolingSkinShare: 0.1,
          coolingLayerShare: 0.5,
          lateralOffset: [0, 0],
        });
      }
    } else if (frIndex < 0.5 && activeJetShare > 0.1) {
      for (const frac of [0.06, 0.12, 0.20, 0.32, 0.46]) {
        lobeShocks.push({
          arcLength: frac * sideLen,
          strength: 2.2 * (1 - frac),
          coneSlope: -1.1,
          decayUp: 0.28,
          decayDown: 1.3,
          innerRadiusShare: 0,
          wobble: 0.45,
          coolingSkinShare: 0.1,
          coolingLayerShare: 0.5,
          lateralOffset: [0, 0],
        });
      }
    }

    tubes.push(buildFlowTube({
      label: lobeSign > 0 ? 'lobe-north' : 'lobe-south',
      radiation: 'synchrotron',
      seed: sideSeed + 1,
      points: lobePts,
      radius: lobeRadii,
      amplitude: lobeAmps,
      ageMyr: lobeAges,
      spineSpeedC: spineSpeeds,
      sheathSpeedC: sheathSpeeds,
      stretch: isBentTail ? 2.8 : 1.40,
      kFloor: isBentTail ? 0.0 : 0.55,
      edgeSoftness: lobeSoft,
      poloidalField: isBentTail ? 0.24 : 0.08,
      toroidalField: 0.10,
      edgeNoise: isBentTail ? 0.24 : 0.36 + 0.10 * dormantShare + 0.06 * (restart.restarted ? 1 : 0),
      edgeFieldBoost: isBentTail ? 0.65 : 1.02 * (1 - 0.50 * dormantShare),
      clumpStrength: isBentTail ? 0.84 : 0.90,
      flatFieldShare: isBentTail ? 0.75 : 1.55,
      frequencyScale: isBentTail ? 1.90 : 1.60,
      threadScales: isBentTail ? [1.15, 0.60, 0.24] : [0.64, 0.26, 0],
      warpStrength: isBentTail ? 0.72 : 1.02,
      hollowShare: 0.26 * frIndex * (1 - bendStrength) * (1 - dormantShare),
      tubeWidth: isBentTail ? 0.31 : 0.30,
      tubeSpread: isBentTail ? 1.05 : 1.15,
      stepFraction: isBentTail ? 0.046 : 0.058,
      shocks: lobeShocks,
      spectralIndex: isBentTail ? 0.62 : 0.65,
      breakBaseGHz: nuBase,
      magneticMicroG: meanFieldMicroG,
      sheathFieldBoost: sheathBoost * (1 - 0.5 * dormantShare),
      shockYieldBase: 1.0,
    }));

    if (frIndex > 0.25 && bendStrength < 0.7 && activeJetShare > 0.05) {
      const nJet = 64;
      const zJet = Array.from({ length: nJet }, (_, i) => (0.895 * sideLen * i) / (nJet - 1));
      const wJet = helicalWander(zJet, sideSeed + 7, 0.032 * sideLen, 1.15 * sideLen, 1.35);
      const jetPts: Vec3[] = [];
      const jetRadii: number[] = [];
      const jetAmps: number[] = [];
      const jetTwist: number[] = [];
      const jetSpine: number[] = [];
      const jetSheath: number[] = [];
      const rimBias = (lobeSign > 0 ? -1 : 1) * 0.032 * sideLen;
      for (let i = 0; i < nJet; i++) {
        const z = zJet[i]!;
        const s = z / sideLen;
        const fracL = Math.max(0, Math.min(1, (s - zStart) / Math.max(zEnd - zStart, 1e-4)));
        const fIdx = fracL * (nLobe - 1);
        const idx0 = Math.floor(fIdx);
        const idx1 = Math.min(nLobe - 1, idx0 + 1);
        const blend = fIdx - idx0;
        const p0 = lobePts[idx0]!, p1 = lobePts[idx1]!;
        const perpGuide = (p0[0] * (1 - blend) + p1[0] * blend) * windPerp[0]
          + (p0[1] * (1 - blend) + p1[1] * blend) * windPerp[1]
          + (p0[2] * (1 - blend) + p1[2] * blend) * windPerp[2];
        const outGuide = (p0[0] * (1 - blend) + p1[0] * blend) * windSide[0]
          + (p0[1] * (1 - blend) + p1[1] * blend) * windSide[1]
          + (p0[2] * (1 - blend) + p1[2] * blend) * windSide[2];
        const guideWeight = smoothstep01(0.14, 0.62, s);
        const perpJ = guideWeight * perpGuide + wJet.offsetX[i]! + rimBias * Math.pow(s, 1.35);
        const outJ = guideWeight * outGuide + wJet.offsetY[i]!;
        jetPts.push([
          lobeSign * z * axis[0] + perpJ * windPerp[0] + outJ * windSide[0],
          lobeSign * z * axis[1] + perpJ * windPerp[1] + outJ * windSide[1],
          lobeSign * z * axis[2] + perpJ * windPerp[2] + outJ * windSide[2],
        ]);
        const rj = 0.0075 * sideLen + 0.0175 * sideLen * Math.pow(s, 0.76);
        jetRadii.push(rj);
        jetAmps.push((2.65 * frIndex * activeJetShare * (1.28 - 0.24 * s)) / (0.60 + 0.55 * Math.pow(s, 0.52)));
        jetTwist.push(1.0 / Math.max(rj, 1e-4));
        jetSpine.push(0.80 - 0.15 * s);
        jetSheath.push(0.44 - 0.10 * s);
      }
      const jetShocks: FlowShock[] = [];
      let qS = 0.14 * sideLen;
      let sIdx = 0;
      while (qS < 0.86 * sideLen && jetShocks.length < 10) {
        jetShocks.push({
          arcLength: qS,
          strength: 0.18 + 0.35 * draw(sideSeed, 'jet.shock.amp', sIdx),
          coneSlope: -0.95,
          decayUp: 0.55,
          decayDown: 1.8 + 1.4 * draw(sideSeed, 'jet.shock.dn', sIdx),
          innerRadiusShare: 0,
          wobble: 0.35,
          coolingSkinShare: 0.1,
          coolingLayerShare: 0.4,
          lateralOffset: [0, 0],
        });
        const localR = 0.0065 * sideLen + 0.0165 * sideLen * Math.pow(qS / sideLen, 0.74);
        qS += (4.8 + 4.0 * draw(sideSeed, 'jet.shock.sp', sIdx)) * 2.2 * localR;
        sIdx++;
      }
      tubes.push(buildFlowTube({
        label: lobeSign > 0 ? 'jet-north' : 'jet-south',
        radiation: 'synchrotron',
        seed: sideSeed + 11,
        points: jetPts,
        radius: jetRadii,
        amplitude: jetAmps,
        ageMyr: 0.05,
        spineSpeedC: jetSpine,
        sheathSpeedC: jetSheath,
        stretch: 4.5,
        twistRateRad: jetTwist,
        poloidalField: 0.40,
        toroidalField: 0.30,
        edgeSoftness: 0.72,
        edgeNoise: 0.12,
        clumpStrength: 0.30,
        hollowShare: 0,
        edgeFieldBoost: 0.45,
        sheathFieldBoost: sheathBoost * 0.45,
        flatFieldShare: 1.25,
        threadScales: [0.55, 0.22, 0],
        shocks: jetShocks,
        stepFraction: 0.08,
        spectralIndex: 0.60,
        breakBaseGHz: nuBase * 4,
        magneticMicroG: meanFieldMicroG * 1.4,
        shockYieldBase: 1.0,
      }));

      if (!restart.restarted) {
        // source: jets-2.md section 2, continuous curved termination bow shock embedded strictly inside the lobe head bending smoothly into the backflow cloud.
        const tip = jetPts[jetPts.length - 1]!;
        const prevTip = jetPts[Math.max(0, jetPts.length - 6)]!;
        const tipDir = unit([tip[0] - prevTip[0], tip[1] - prevTip[1], tip[2] - prevTip[2]]);
        const lobeMid = lobePts[Math.floor(nLobe * 0.65)]!;
        const toLobeRaw: Vec3 = [lobeMid[0] - tip[0], lobeMid[1] - tip[1], lobeMid[2] - tip[2]];
        const projBack = toLobeRaw[0] * tipDir[0] + toLobeRaw[1] * tipDir[1] + toLobeRaw[2] * tipDir[2];
        const sideRaw: Vec3 = [
          toLobeRaw[0] - projBack * tipDir[0],
          toLobeRaw[1] - projBack * tipDir[1],
          toLobeRaw[2] - projBack * tipDir[2],
        ];
        const curlSide = len(sideRaw) > 1e-4 ? unit(sideRaw) : windPerp;
        const tipR = jetRadii[jetRadii.length - 1]!;
        const turnR = 0.036 * sideLen;
        const nArc = 28;
        const arcPts: Vec3[] = [];
        const arcRads: number[] = [];
        const arcAmps: number[] = [];
        const arcAges: number[] = [];
        const arcSoft: number[] = [];
        for (let i = 0; i < nArc; i++) {
          const u = i / (nArc - 1);
          const angle = u * 2.50;
          const fwdOff = turnR * 0.26 * Math.sin(angle) - turnR * 1.18 * Math.pow(u, 1.9);
          const latOff = turnR * (1 - Math.cos(angle)) * 0.62 + turnR * 0.20 * u * u;
          arcPts.push([
            tip[0] + fwdOff * tipDir[0] + latOff * curlSide[0],
            tip[1] + fwdOff * tipDir[1] + latOff * curlSide[1],
            tip[2] + fwdOff * tipDir[2] + latOff * curlSide[2],
          ]);
          arcRads.push(tipR * (0.82 + 1.45 * Math.pow(u, 0.95)));
          const shockPeak = Math.exp(-(((u - 0.15) / 0.13) ** 2));
          const fadeOut = Math.pow(1 - smoothstep01(0.42, 1.0, u), 1.6);
          arcAmps.push(frIndex * activeJetShare * (1.45 * (1 - 0.55 * u) + 8.5 * shockPeak) * fadeOut);
          arcAges.push(0.05 + (0.40 * ageing.coreAgeMyr) * Math.pow(u, 1.45) + ageing.headAgeMyr * u);
          arcSoft.push(0.20 + 0.62 * u);
        }
        tubes.push(buildFlowTube({
          label: lobeSign > 0 ? 'hotspot-north' : 'hotspot-south',
          radiation: 'synchrotron',
          seed: sideSeed + 21,
          points: arcPts,
          radius: arcRads,
          amplitude: arcAmps,
          ageMyr: arcAges,
          edgeSoftness: arcSoft,
          stretch: 1.45,
          kFloor: 0.45,
          poloidalField: 0.32,
          toroidalField: 0.32,
          clumpStrength: 0.52,
          edgeNoise: 0.20,
          edgeFieldBoost: 0.90,
          flatFieldShare: 2.0,
          threadScales: [0.50, 0.20, 0],
          warpStrength: 0.80,
          stepFraction: 0.06,
          spectralIndex: 0.58,
          breakBaseGHz: nuBase * 6,
          magneticMicroG: meanFieldMicroG * 1.7,
          sheathFieldBoost: sheathBoost * 0.6,
          shockYieldBase: 1.0,
        }));
      }
    }

    if (restart.restarted) {
      const innerLen = sideLen * restart.innerShare;
      const nIn = 36;
      const inPts: Vec3[] = [];
      const inRadii: number[] = [];
      const inAmps: number[] = [];
      const inAges: number[] = [];
      for (let i = 0; i < nIn; i++) {
        const s = i / (nIn - 1);
        const z = (0.04 + 0.96 * s) * innerLen;
        inPts.push([lobeSign * z * axis[0], lobeSign * z * axis[1], lobeSign * z * axis[2]]);
        inRadii.push(0.16 * innerLen * (0.40 + 0.60 * smoothstep01(0, 0.6, s)) * headProfile((s - 0.70) / 0.31, 2.4) + 0.01 * innerLen);
        inAmps.push((0.9 + 4.0 * smoothstep01(0.5, 0.98, s) ** 2) * smoothstep01(0.05, 0.35, s));
        inAges.push(restart.innerAgeMyr * (1 - s) + 0.1);
      }
      tubes.push(buildFlowTube({
        label: lobeSign > 0 ? 'restarted-inner-north' : 'restarted-inner-south',
        radiation: 'synchrotron',
        seed: sideSeed + 41,
        points: inPts,
        radius: inRadii,
        amplitude: inAmps,
        ageMyr: inAges,
        edgeSoftness: 0.36,
        stretch: 1.6,
        kFloor: 0.6,
        clumpStrength: 0.55,
        flatFieldShare: 2.6,
        threadScales: [0.45, 0.20, 0],
        stepFraction: 0.05,
        spectralIndex: 0.62,
        breakBaseGHz: breakBaseGHz(meanFieldMicroG * 1.8, input.redshiftZ),
        magneticMicroG: meanFieldMicroG * 1.8,
        sheathFieldBoost: sheathBoost,
        shockYieldBase: 1.0,
      }));
    }

    const headBreakRes = input.history
      ? breakFrequencyFromLossGHz(meanFieldMicroG * (1 + 0.35 * frIndex * activeJetShare), ageing.headLossMicroG2Myr, input.redshiftZ)
      : breakFrequencyGHz(meanFieldMicroG * (1 + 0.35 * frIndex), ageing.headAgeMyr, input.redshiftZ);
    const coreBreakRes = input.history
      ? breakFrequencyFromLossGHz(meanFieldMicroG, ageing.coreLossMicroG2Myr, input.redshiftZ)
      : breakFrequencyGHz(meanFieldMicroG, ageing.coreAgeMyr, input.redshiftZ);
    const headBreakGHz = headBreakRes.ok ? headBreakRes.value : 10;
    const coreBreakGHz = coreBreakRes.ok ? coreBreakRes.value : 0.5;
    for (let k = 0; k < 6; k++) {
      const idxP = Math.min(nLobe - 1, Math.round(((k + 0.5) / 6) * (nLobe - 1)));
      const frac = idxP / (nLobe - 1);
      const localBreak = coreBreakGHz * (1 - frac) + headBreakGHz * frac;
      points.push({
        positionUnit: lobePts[idxP]!,
        radiation: 'synchrotron',
        shares: [0.55, 0.30, 0.15],
        totalWatts: radioPowerW / 12,
        magneticMicroG: meanFieldMicroG,
        breakGHz: localBreak,
        spectralIndex: 0.65,
      });
    }
  }

  const headBreak = input.history
    ? breakFrequencyFromLossGHz(meanFieldMicroG * (1 + 0.35 * frIndex * activeJetShare), ageing.headLossMicroG2Myr, input.redshiftZ)
    : breakFrequencyGHz(meanFieldMicroG * (1 + 0.35 * frIndex), ageing.headAgeMyr, input.redshiftZ);
  const coreBreak = input.history
    ? breakFrequencyFromLossGHz(meanFieldMicroG, ageing.coreLossMicroG2Myr, input.redshiftZ)
    : breakFrequencyGHz(meanFieldMicroG, ageing.coreAgeMyr, input.redshiftZ);

  const subRadiusPc = Math.max(0.02, input.dustRadiusM > 0 ? input.dustRadiusM / parsecM : 0.4 * Math.sqrt(Math.max(input.luminosityW, 1e34) / 1e38));
  const openDeg = 52 - 22 * smoothstep01(0.005, 0.15, input.eddington);
  const dustRing: DustRingRecord | undefined = input.torusCover > 0.01 && input.luminosityW > 1e34
    ? {
        seed: childOf(input.seed, 'part', 301),
        sublimationRadiusPc: subRadiusPc,
        opticalDepthV: 12 + 75 * input.torusCover,
        openHalfAngleRad: (openDeg * Math.PI) / 180,
        windShare: 0.10 + 0.14 * smoothstep01(0.01, 0.25, input.eddington),
        roughness: 1.0,
        luminosityW: input.luminosityW,
        outerRadiusPc: 24 * subRadiusPc,
        axis,
        broadLineShare: input.eddington > 0.005 ? 0.012 : 0,
        // source: Osterbrock & Ferland 2006, ionising photon rate Q_H ~ 0.15 L_bol / (25 eV).
        ionisingPhotonsPerS: (0.15 * input.luminosityW) / (25 * EV * 1e-7),
        torusCover: input.torusCover,
      }
    : undefined;

  const gravityRadiusM = gravityRadius(input.massSun * solarMassKg);
  const jetBase: JetBaseRecord = {
    gravityRadiusM,
    bendRg: jetBendRg,
    scaleRg: 1.75,
    winding: 0.55,
    spinRate: 0.12 * Math.max(input.spin, 0.05),
    spineShare: 0.05,
    radialFalloff: -1.25,
    lorentzGain: 1.5 + 1.5 * frIndex,
    hotFlowScale: 9.0,
    hotFlowSlope: -3.2,
    selfAbsorptionDepth: 0.005,
    spectralIndex: 0.8,
  };

  const cavity: OutflowCavityRecord = {
    kind: 'cluster-cavity',
    seed: childOf(input.seed, 'part', 401),
    axis,
    lengthUnit: halfKpc * 1.08,
    widthUnit: Math.max(halfKpc * 0.30, 1.5),
    discScaleUnit: 0,
    discOpticalDepthV: 0,
    envelopeOpticalDepthV: 0,
    coreRadiusUnit: Math.max(6, Math.min(30, 0.28 * halfKpc)),
    starLuminosityW: input.luminosityW,
    starTemperatureK: 0,
    shockDensityJump: 1.35 + 0.55 * frIndex,
    ambientHydrogenCm3: Math.max(input.ambientHydrogenCm3, 1e-4),
    ambientTemperatureK: Math.max(input.ambientTemperatureK, 5e6),
  };

  const sourceKind = bendStrength > 0.45
    ? 'bent-radio-tail'
    : restart.restarted
      ? 'restarted-double-lobe'
      : frIndex >= 0.5
        ? 'edge-brightened-double'
        : 'edge-dimmed-plume';

  return {
    address: input.address,
    seed: input.seed,
    moment: input.moment,
    domain: 'galactic-heart',
    unitName: 'kpc',
    unitMetres: kiloparsecM,
    axis,
    reachUnit: halfKpc * 1.25,
    totalPowerW: input.jetPowerW,
    tubes,
    ...(dustRing ? { dustRing } : {}),
    cavity,
    jetBase,
    points,
    causes: {
      sourceKind,
      powerW: input.jetPowerW,
      luminosityW: radioPowerW,
      speedKmS: (0.25 + 0.68 * frIndex) * (lightSpeedMS / 1000),
      ageMyr: ageing.coreAgeMyr,
      redshiftZ: input.redshiftZ,
      magneticMicroG: meanFieldMicroG,
      breakHeadGHz: headBreak.ok ? headBreak.value : 0,
      breakCoreGHz: coreBreak.ok ? coreBreak.value : 0,
      ramPressurePa,
      bendRadiusKpc,
      ambientVelocityKmS: input.galaxyVelocityKmS,
      fanaroffRileyIndex: frIndex,
      restarted: restart.restarted,
      notes: [
        `Blandford-Znajek spin power (${input.spin.toFixed(3)}) and feeding history drive ${sourceKind}.`,
        'Divergence-free magnetic flux tubes shape smooth rolled cocoon clouds, beaming and Jaffe-Perola spectral ageing.',
        dustRing ? `Clumpy nuclear dust ring begins at ${subRadiusPc.toFixed(2)} pc with covering share ${input.torusCover.toFixed(2)}.` : 'Dusty nuclear ring is optically thin at this feeding rate.',
      ],
    },
  };
}
