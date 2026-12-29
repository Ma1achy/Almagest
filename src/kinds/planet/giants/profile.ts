import type { V3 } from '../../../core/sunlight';
import { clamp, noise, sat } from '../../../makers/land/noise';
import { molar, type Planet } from '../living/record';
import { FLOWS, KINDS, type KindName } from './kinds';
import { kindOf } from './look';

function interp(x: number, at: readonly number[], v: readonly number[]): number {
  if (x <= at[0]!) return v[0]!;
  const n = at.length;
  if (x >= at[n - 1]!) return v[n - 1]!;
  let i = 1; while (at[i]! < x) i++;
  if (at[i] === x) return v[i]!;
  return v[i - 1]! + (v[i]! - v[i - 1]!) / (at[i]! - at[i - 1]!) * (x - at[i - 1]!);
}

export const DEFAULT_DEPTH_BAR = 1;
export const MIN_DEPTH_BAR = 0.01;
export const MAX_DEPTH_BAR = 100;

// source: universal gas constant R (J mol^-1 K^-1) and diatomic H2/He dry adiabat R/cp = 2/7
const R_GAS = 8.314462618;
const KAPPA = 2 / 7;
// source: Guillot 2010 radiative-convective boundary pressure (~0.2 bar)
const P_RCB_BAR = 0.2;

// source: Atreya et al. 1999 & Sudarsky et al. 2000 condensation temperatures (K) for giant planet cloud decks
const DECKS_K = [80, 150, 200, 280, 1500] as const;

interface KindTables {
  bandLats: number[];
  bandClouds: number[];
  jetLats: number[];
  jetWinds: number[];
  reliefKm: number;
  far?: (typeof KINDS)[KindName]['far'];
}

const tableCache = new Map<KindName, KindTables>();
function tablesFor(kind: KindName): KindTables {
  let t = tableCache.get(kind);
  if (!t) {
    const K = KINDS[kind], jets = FLOWS[kind]().jets;
    t = {
      bandLats: K.bands.map(b => b[0]),
      bandClouds: K.bands.map(b => b[1]),
      jetLats: jets.map(j => j[0]),
      jetWinds: jets.map(j => j[1]),
      reliefKm: K.relief || 12,
      far: K.far,
    };
    tableCache.set(kind, t);
  }
  return t;
}

export interface GasSample {
  kind: KindName;
  depthBar: number;
  bands: number;
  windEastMS: number;
  windVecMS: V3;
  warmthK: number;
  cloudHeightKm: number;
  deckBar: number;
}

export function clampDepthBar(depthBar = DEFAULT_DEPTH_BAR): number {
  return Number.isFinite(depthBar) ? clamp(depthBar, MIN_DEPTH_BAR, MAX_DEPTH_BAR) : DEFAULT_DEPTH_BAR;
}

export function gasAt(p: Planet, d: V3, depthBar = DEFAULT_DEPTH_BAR): GasSample {
  const pressureBar = clampDepthBar(depthBar);
  const kind = kindOf(p), t = tablesFor(kind);
  const z = clamp(d[2], -1, 1);
  const latDeg = Math.asin(z) * (180 / Math.PI);
  const cosLat = Math.sqrt(Math.max(0, 1 - z * z));

  const eddy = 0.14 * noise(d[0] * 3.2, d[1] * 3.2, z * 11, p.seed + 910)
    + 0.06 * noise(d[0] * 7.5, d[1] * 7.5, z * 22, p.seed + 917);
  const bandBase = sat(interp(latDeg, t.bandLats, t.bandClouds) + eddy * (0.3 + 0.7 * cosLat));

  let t1Bar = p.warmth * (1 + 0.04 * (1 / 3 - z * z) + 0.03 * (0.5 - bandBase));
  if (t.far?.day || p.still) {
    const shiftRad = (t.far?.shift ?? 15) * Math.PI / 180;
    const sub = clamp(d[0] * Math.cos(shiftRad) + d[1] * Math.sin(shiftRad), -1, 1);
    const dayScale = t.far?.day ?? 1.25;
    const nightScale = t.far?.night ?? 0.75;
    t1Bar = p.warmth * (nightScale + (dayScale - nightScale) * Math.max(0, sub));
  }
  t1Bar = Math.max(t1Bar, 25);

  let warmthK: number;
  if (pressureBar >= P_RCB_BAR) {
    warmthK = t1Bar * (pressureBar ** KAPPA);
  } else {
    const tTrop = t1Bar * (P_RCB_BAR ** KAPPA);
    warmthK = tTrop * (1 + 0.08 * Math.log(P_RCB_BAR / pressureBar));
  }

  const mKg = Math.max(molar(p.gases), 0.002);
  const scaleHeightKm = (R_GAS * t1Bar) / (mKg * Math.max(p.gravity, 0.5)) / 1000;

  let deckBar = 1;
  for (const condK of DECKS_K) {
    const pCond = (condK / t1Bar) ** (1 / KAPPA);
    if (pCond >= 0.05 && pCond <= 50) { deckBar = pCond; break; }
  }
  const deckZKm = -scaleHeightKm * Math.log(deckBar) + t.reliefKm * (bandBase - 0.5);
  const depthZKm = -scaleHeightKm * Math.log(pressureBar);
  const cloudHeightKm = deckZKm - depthZKm;

  const verticalDeck = Math.exp(-0.5 * (Math.log(pressureBar / deckBar) / 1.15) ** 2);
  const bands = sat(bandBase * (0.2 + 0.8 * verticalDeck));

  // source: Kaspi et al. 2018 deep zonal jet decay scale over tens of bars
  const depthShear = Math.exp(-Math.max(0, pressureBar - 1) / 30)
    / (1 + 0.3 * Math.max(0, Math.log10(P_RCB_BAR / pressureBar)));
  const gravityScale = clamp(Math.sqrt(p.gravity / 10), 0.4, 2.5);
  const jet = interp(latDeg, t.jetLats, t.jetWinds);
  const windEastMS = (jet + 18 * eddy * cosLat) * gravityScale * depthShear * (cosLat > 1e-6 ? 1 : 0);
  const rXY = Math.hypot(d[0], d[1]);
  const windVecMS: V3 = rXY > 1e-6
    ? [-d[1] / rXY * windEastMS, d[0] / rXY * windEastMS, 0]
    : [0, 0, 0];

  return { kind, depthBar: pressureBar, bands, windEastMS, windVecMS, warmthK, cloudHeightKm, deckBar };
}
