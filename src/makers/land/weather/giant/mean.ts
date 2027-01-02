import * as det from '../../../../core/math/det';
import type { Vector3 } from '../../../../core/physics/light/sunlight';
import { interp } from '../../../../core/math/table';
import { clamp, noise, sat } from '../../terrain/noise';
import { GAS_CONSTANT_J_MOL_K } from '../records';
import type { GiantRecord } from '../records';

export const DEFAULT_DEPTH_BAR = 1;
export const MIN_DEPTH_BAR = 0.01;
export const MAX_DEPTH_BAR = 100;

// source: diatomic H2/He dry adiabat R/cp = 2/7
const KAPPA = 2 / 7;
// source: Guillot 2010 radiative-convective boundary pressure (~0.2 bar)
const P_RCB_BAR = 0.2;
// source: Atreya et al. 1999 & Sudarsky et al. 2000 condensation temperatures (K) for giant planet cloud decks
const DECKS_K = [80, 150, 200, 280, 1500] as const;

export interface GiantAir {
  readonly seed: number;
  readonly gravityMS2: number;
  readonly warmthK: number;
  readonly molarKg: number;
  readonly locked: boolean;
}

export interface GiantMean {
  readonly depthBar: number;
  readonly bands: number;
  readonly windEastMS: number;
  readonly windVecMS: Vector3;
  readonly warmthK: number;
  readonly cloudHeightKm: number;
  readonly deckBar: number;
}

export function clampDepthBar(depthBar = DEFAULT_DEPTH_BAR): number {
  return Number.isFinite(depthBar) ? clamp(depthBar, MIN_DEPTH_BAR, MAX_DEPTH_BAR) : DEFAULT_DEPTH_BAR;
}

// source: Kaspi et al. 2018 deep zonal jet decay scale over tens of bars
export const jetByDepth = (bar: number, gravityMS2: number): number =>
  clamp(Math.sqrt(gravityMS2 / 10), 0.4, 2.5) * Math.exp(-Math.max(0, bar - 1) / 30) / (1 + 0.3 * Math.max(0, Math.log10(P_RCB_BAR / bar)));

export const giantScaleHeightM = (kelvin: number, air: GiantAir): number =>
  GAS_CONSTANT_J_MOL_K * kelvin / (Math.max(air.molarKg, 0.002) * Math.max(air.gravityMS2, 0.5));

export function giantMeanAt(record: GiantRecord, air: GiantAir, d: Vector3, depthBar = DEFAULT_DEPTH_BAR): GiantMean {
  const pressureBar = clampDepthBar(depthBar);
  const z = clamp(d[2], -1, 1), latDeg = Math.asin(z) * (180 / Math.PI), cosLat = Math.sqrt(Math.max(0, 1 - z * z));
  const eddy = 0.14 * noise(d[0] * 3.2, d[1] * 3.2, z * 11, air.seed + 910)
    + 0.06 * noise(d[0] * 7.5, d[1] * 7.5, z * 22, air.seed + 917);
  const bandBase = sat(interp(latDeg, record.bandLats, record.bandClouds) + eddy * (0.3 + 0.7 * cosLat));

  let t1Bar = air.warmthK * (1 + 0.04 * (1 / 3 - z * z) + 0.03 * (0.5 - bandBase));
  if (record.day || air.locked) {
    const shiftRad = (record.shiftDeg ?? 15) * Math.PI / 180;
    const sub = clamp(d[0] * Math.cos(shiftRad) + d[1] * Math.sin(shiftRad), -1, 1);
    const dayScale = record.day ?? 1.25, nightScale = record.night ?? 0.75;
    t1Bar = air.warmthK * (nightScale + (dayScale - nightScale) * Math.max(0, sub));
  }
  t1Bar = Math.max(t1Bar, 25);
  const warmthK = pressureBar >= P_RCB_BAR
    ? t1Bar * pressureBar ** KAPPA
    : t1Bar * P_RCB_BAR ** KAPPA * (1 + 0.08 * Math.log(P_RCB_BAR / pressureBar));
  const scaleHeightKm = giantScaleHeightM(t1Bar, air) / 1000;

  let deckBar = 1;
  for (const condK of DECKS_K) {
    const pCond = (condK / t1Bar) ** (1 / KAPPA);
    if (pCond >= 0.05 && pCond <= 50) { deckBar = pCond; break; }
  }
  const cloudHeightKm = scaleHeightKm * Math.log(pressureBar / deckBar) + record.reliefKm * (bandBase - 0.5);
  const verticalDeck = Math.exp(-0.5 * (Math.log(pressureBar / deckBar) / 1.15) ** 2);
  const bands = sat(bandBase * (0.2 + 0.8 * verticalDeck));

  const windEastMS = (interp(latDeg, record.jetLats, record.jetWinds) + 18 * eddy * cosLat) * jetByDepth(pressureBar, air.gravityMS2) * (cosLat > 1e-6 ? 1 : 0);
  const across = Math.hypot(d[0], d[1]);
  const windVecMS: Vector3 = across > 1e-6 ? [-d[1] / across * windEastMS, d[0] / across * windEastMS, 0] : [0, 0, 0];
  return { depthBar: pressureBar, bands, windEastMS, windVecMS, warmthK, cloudHeightKm, deckBar };
}

// source: the mean weather ends at its deepest bar; under it the dry adiabat goes on.
export const giantWarmthAtBar = (record: GiantRecord, air: GiantAir, d: Vector3, bar: number): number =>
  giantMeanAt(record, air, d, Math.min(bar, MAX_DEPTH_BAR)).warmthK * det.pow(Math.max(bar / MAX_DEPTH_BAR, 1), KAPPA);
