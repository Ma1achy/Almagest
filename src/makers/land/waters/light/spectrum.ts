import { clamp, smooth } from '../../terrain/noise';
import type { LiquidRecord } from '../liquids';

export interface GasOverLiquid {
  readonly densityKgM3: number;
  readonly kinematicViscosityM2S: number;
}

export interface WaveState {
  readonly liquid: LiquidRecord;
  readonly liquidDensityKgM3: number;
  readonly gas: GasOverLiquid;
  readonly gravityMS2: number;
  readonly windSpeed10mMS: number;
  readonly fetchM: number;
  readonly durationHours: number;
  readonly depthM: number;
}

export interface SwellTrain {
  readonly sourceId?: number;
  readonly significantHeightM: number;
  readonly wavelengthM: number;
  readonly directionRad: number;
  readonly directionalSpreadRad: number;
  readonly spectralWidth: number;
}

export interface WaveShape {
  readonly state: WaveState;
  readonly inverseWaveAge: number;
  readonly peakWavenumberPerM: number;
  readonly peakPhaseSpeedMS: number;
  readonly capillaryWavenumberPerM: number;
  readonly capillaryPhaseSpeedMS: number;
  readonly longRangeAlpha: number;
  readonly shortRangeAlpha: number;
  readonly jonswapGamma: number;
  readonly jonswapSigma: number;
  readonly onsetGrowth: number;
}

// source: Charnock 1955 roughness + smooth-flow viscous sublayer with hurricane drag saturation, src/makers/land/sea/rust/src/waves/spectrum.rs friction
export function frictionVelocityMS(wind10mMS: number, gravityMS2: number, gasKinematicViscosityM2S: number): number {
  const u = clamp(wind10mMS, 0.05, 200);
  const g = Math.max(gravityMS2, 0.05);
  let uStar = 0.035 * u;
  for (let i = 0; i < 12; i++) {
    const z0 = 0.014 * uStar * uStar / g + 0.11 * gasKinematicViscosityM2S / Math.max(uStar, 1e-5);
    uStar = 0.4 * u / Math.max(Math.log(10 / Math.max(z0, 1e-9)), 3.0);
  }
  const hurricaneCap = 0.0475 * Math.min(u, 33) + 0.02 * Math.max(u - 33, 0);
  return Math.min(uStar, hurricaneCap);
}

// source: capillary-gravity finite-depth linear dispersion omega^2 = (g k + sigma/rho k^3) tanh(k d), src/makers/land/sea/rust/src/waves/spectrum.rs omega
export function dispersionOmegaRadS(state: Pick<WaveState, 'gravityMS2' | 'liquid' | 'depthM'>, wavenumberPerM: number): number {
  const k = Math.max(wavenumberPerM, 1e-9);
  const kd = Math.min(k * Math.max(state.depthM, 0.02), 20);
  const restoring = state.gravityMS2 * k + state.liquid.tensionOverDensityM3S2 * k * k * k;
  return Math.sqrt(Math.max(0, restoring * Math.tanh(kd)));
}

// source: Elfouhaily, Chapron, Katsaros and Vandemark 1997 unified directional wave spectrum + Hayes et al. 2013 planetary threshold, src/makers/land/sea/rust/src/waves/spectrum.rs Shape::new
export function waveShape(state: WaveState): WaveShape {
  const rhoGas = Math.max(state.gas.densityKgM3, 0);
  if (rhoGas < 1e-5 || state.depthM <= 1e-4) {
    return {
      state,
      inverseWaveAge: 0.84,
      peakWavenumberPerM: 1,
      peakPhaseSpeedMS: Math.sqrt(Math.max(state.gravityMS2, 0.1)),
      capillaryWavenumberPerM: 363,
      capillaryPhaseSpeedMS: 0.23,
      longRangeAlpha: 0,
      shortRangeAlpha: 0,
      jonswapGamma: 1.7,
      jonswapSigma: 0.08,
      onsetGrowth: 0,
    };
  }
  const push = Math.sqrt((rhoGas / 1.22) * (1025 / Math.max(state.liquidDensityKgM3, 50)));
  const u = Math.max(state.windSpeed10mMS, 0.05);
  const g = Math.max(state.gravityMS2, 0.05);
  const durationFetch = Math.pow(g * Math.max(state.durationHours, 0.05) * 3600 / u / 68.8, 1.5);
  const dimensionlessFetch = Math.min(g * Math.max(state.fetchM, 10) / (u * u), durationFetch);
  const age = clamp(0.84 * Math.pow(Math.tanh(Math.pow(Math.max(dimensionlessFetch, 1) / 2.2e4, 0.4)), -0.75), 0.84, 5.0);
  const kp = g * Math.pow(age / u, 2);
  const tension = Math.max(state.liquid.tensionOverDensityM3S2, 1e-7);
  const km = Math.sqrt(g / tension);
  const cm = Math.sqrt(2 * g / km);
  const r = frictionVelocityMS(u, g, state.gas.kinematicViscosityM2S) * push / cm;
  const onsetMS = 1.2 * Math.pow(state.liquid.kinematicViscosityM2S / 1.05e-6, 0.15) / Math.max(push, 1e-3);
  const shortAlpha = clamp(1e-2 * (r < 1 ? 1 + Math.log(Math.max(r, 1e-6)) : 1 + 3 * Math.log(r)), 0, 0.036);

  return {
    state,
    inverseWaveAge: age,
    peakWavenumberPerM: kp,
    peakPhaseSpeedMS: Math.sqrt(g / kp),
    capillaryWavenumberPerM: km,
    capillaryPhaseSpeedMS: cm,
    longRangeAlpha: 6e-3 * Math.sqrt(age),
    shortRangeAlpha: shortAlpha,
    jonswapGamma: age < 1 ? 1.7 : 1.7 + 6 * Math.log10(age),
    jonswapSigma: 0.08 * (1 + 4 * Math.pow(age, -3)),
    onsetGrowth: smooth(0.6 * onsetMS, 1.9 * onsetMS, state.windSpeed10mMS),
  };
}

// source: Elfouhaily et al. 1997 curvature spectrum B(k) with Bouws et al. 1985 TMA finite-depth factor, src/makers/land/sea/rust/src/waves/spectrum.rs Shape::b
export function curvatureSpectrumB(shape: WaveShape, wavenumberPerM: number): number {
  if (shape.onsetGrowth <= 0) return 0;
  const k = Math.max(wavenumberPerM, 1e-7);
  const g = Math.max(shape.state.gravityMS2, 0.05);
  const c = Math.sqrt(g / k + shape.state.liquid.tensionOverDensityM3S2 * k);
  const x = Math.sqrt(k / shape.peakWavenumberPerM);
  const piersonMoskowitz = Math.exp(-1.25 * Math.pow(shape.peakWavenumberPerM / k, 2));
  const jonswapPeak = Math.pow(
    shape.jonswapGamma,
    Math.exp(-Math.pow(x - 1, 2) / (2 * shape.jonswapSigma * shape.jonswapSigma)),
  );
  const longPart = 0.5 * shape.longRangeAlpha * (shape.peakPhaseSpeedMS / c)
    * piersonMoskowitz * jonswapPeak
    * Math.exp(-(shape.inverseWaveAge / 3.1623) * (x - 1))
    * smooth(25, 8, x);
  const shortPart = 0.5 * shape.shortRangeAlpha * (shape.capillaryPhaseSpeedMS / c)
    * piersonMoskowitz * jonswapPeak
    * Math.exp(-0.25 * Math.pow(k / shape.capillaryWavenumberPerM - 1, 2));

  const kd = k * Math.max(shape.state.depthM, 0.02);
  let tmaDepthFactor = 1;
  if (kd <= 12) {
    const th = Math.tanh(kd);
    const sh2 = Math.sinh(2 * kd);
    tmaDepthFactor = sh2 > 1e-6 ? (th * th) / (1 + (2 * kd) / sh2) : 0.5 * kd;
  }
  return (longPart + shortPart) * tmaDepthFactor * shape.onsetGrowth;
}

// source: Donelan, Hamilton and Hui 1985 sech^2(beta * theta) directional spread with Banner 1990 high-frequency tail, src/makers/land/sea/rust/src/waves/spectrum.rs
export function spreadingBeta(shape: WaveShape, wavenumberPerM: number): number {
  const r = Math.sqrt(Math.max(wavenumberPerM, 1e-8) / shape.peakWavenumberPerM);
  if (r < 0.95) return 2.61 * Math.pow(Math.max(r, 0.56), 1.3);
  if (r < 1.6) return 2.28 * Math.pow(r, -1.3);
  return Math.max(0.80, Math.pow(10, -0.4 + 0.8393 * Math.exp(-0.567 * Math.log(r * r))));
}

export function directionalSpread(shape: WaveShape, wavenumberPerM: number, angleFromWindRad: number): number {
  let wrapped = angleFromWindRad - 2 * Math.PI * Math.round(angleFromWindRad / (2 * Math.PI));
  if (wrapped > Math.PI) wrapped -= 2 * Math.PI;
  if (wrapped < -Math.PI) wrapped += 2 * Math.PI;
  const beta = spreadingBeta(shape, wavenumberPerM);
  const norm = beta / (2 * Math.tanh(beta * Math.PI));
  const sech = 1 / Math.cosh(Math.min(Math.abs(beta * wrapped), 40));
  return norm * sech * sech;
}

export function integrateSpectrumBand(
  shape: WaveShape,
  kLowPerM: number,
  kHighPerM: number,
  slices = 48,
): { slopeVariance: number; heightVarianceM2: number } {
  if (!(kHighPerM > kLowPerM && kLowPerM > 0) || shape.onsetGrowth <= 0) {
    return { slopeVariance: 0, heightVarianceM2: 0 };
  }
  const dLnK = Math.log(kHighPerM / kLowPerM) / slices;
  let m2 = 0;
  let m0 = 0;
  for (let i = 0; i < slices; i++) {
    const k = kLowPerM * Math.exp((i + 0.5) * dLnK);
    const b = curvatureSpectrumB(shape, k);
    m2 += b * dLnK;
    m0 += (b / (k * k)) * dLnK;
  }
  return { slopeVariance: m2, heightVarianceM2: m0 };
}

export function significantWaveHeightM(shape: WaveShape): number {
  const { heightVarianceM2 } = integrateSpectrumBand(shape, shape.peakWavenumberPerM / 8, shape.peakWavenumberPerM * 60);
  return 4 * Math.sqrt(Math.max(0, heightVarianceM2));
}

export function meanSquareSlope(shape: WaveShape): number {
  return integrateSpectrumBand(shape, shape.peakWavenumberPerM / 8, shape.capillaryWavenumberPerM * 8).slopeVariance;
}

// source: Gaussian log-wavenumber and angular swell packet spectrum, src/makers/land/sea/rust/src/waves/spectrum.rs swell_b
export function swellCurvatureB(swell: SwellTrain, wavenumberPerM: number, angleFromSwellRad: number): number {
  const d = angleFromSwellRad - 2 * Math.PI * Math.round(angleFromSwellRad / (2 * Math.PI));
  const x = Math.log(Math.max(wavenumberPerM, 1e-7) * swell.wavelengthM / (2 * Math.PI)) / Math.max(swell.spectralWidth, 0.02);
  const rootTau = Math.sqrt(2 * Math.PI);
  return (wavenumberPerM * wavenumberPerM * swell.significantHeightM * swell.significantHeightM / 16)
    * (Math.exp(-0.5 * x * x) / (rootTau * swell.spectralWidth))
    * (Math.exp(-0.5 * Math.pow(d / Math.max(swell.directionalSpreadRad, 0.03), 2)) / (rootTau * swell.directionalSpreadRad));
}

// source: Monahan and O'Muircheartaigh 1980 oceanic whitecap fraction with hurricane saturation, src/makers/land/sea/rust/src/waves/spectrum.rs whitecaps
export function whitecapShare(wind10mMS: number, foamLifeRatio = 1): number {
  if (wind10mMS < 3.5 || foamLifeRatio <= 0) return 0;
  const w = 3.84e-6 * Math.pow(wind10mMS, 3.41) * smooth(3.5, 5.5, wind10mMS) * foamLifeRatio;
  return 0.16 * (1 - Math.exp(-w / 0.16));
}

// source: Holthuijsen, Powell and Pietrzak 2012 hurricane foam streaks above 18 m/s, src/makers/land/sea/rust/src/waves/spectrum.rs streaks
export function streakShare(wind10mMS: number, foamLifeRatio = 1): number {
  if (foamLifeRatio <= 0) return 0;
  return 0.80 * smooth(18, 58, wind10mMS) * Math.min(1.2, foamLifeRatio);
}
