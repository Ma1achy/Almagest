import { planetAlbedo } from '../../../../core/physics/light/gas/planet-albedo';
import { cos, exp, iceAlbedo, mix, shareBelow } from './math';
import { greyDepth, lostSlope, lostWm2, spreadWm2K } from './heat-laws';
import { redness, type ClimateRecord } from './record';

const BANDS = 24;
const ROUNDS = 12;
// source: planetary albedo of the Earth, 0.29 (Stephens and others 2015)
const TAKEN = 0.71;
// source: solve/water.ts, sea water freezes at 270.6 K; ESTIMATE, the seasons of a band spread it by 8 K, and half of the ice lies under cloud and a low sun
export const FREEZES_K = 270.6;
const YEAR_SPREAD_K = 8, ICE_CLOUD = 0.5, ICE_SUN_COS = 0.35;
const DEPTH_STEP_K = 0.012;

export interface WarmthFromAfar { readonly locked: boolean; readonly kelvin: Float64Array }

const middle = (i: number) => (2 * i + 1) / BANDS - 1;

// source: mean light of a year by the sine of latitude, second Legendre term (North, Cahalan & Coakley 1981); under a held star 4 cos
function lightAt(r: ClimateRecord, x: number): number {
  if (r.sky.locked) return 4 * Math.max(x, 0);
  const tilt = cos(r.sky.tiltRad);
  return 1 - 0.625 * (1.5 * tilt * tilt - 0.5) * (1.5 * x * x - 0.5);
}

// source: energy balance by bands, d/dx D (1 - x^2) dT/dx = lost - taken (North 1975), its greenhouse such that the mean is the record's
export function warmthFromAfar(r: ClimateRecord, meanK: number): WarmthFromAfar {
  const light = Float64Array.from({ length: BANDS }, (_, i) => lightAt(r, middle(i)));
  const share = light.reduce((a, b) => a + b, 0) / BANDS, taken = r.sky.suns.reduce((sum, s) => sum + s.fluxWm2, 0) / 4 * TAKEN;
  // source: OURS, a band under ice takes less of its light, so that frozen poles are colder than their sun alone makes them
  const red = redness(r), underIce = 1 - planetAlbedo(iceAlbedo(red), r.pressurePa, red, ICE_CLOUD, ICE_SUN_COS);
  const takes = (t: number) => r.hasWater ? mix(TAKEN, underIce, shareBelow(t - FREEZES_K, YEAR_SPREAD_K)) / TAKEN : 1;
  const kelvin = new Float64Array(BANDS).fill(meanK), up = new Float64Array(BANDS), rest = new Float64Array(BANDS), edge = new Float64Array(BANDS + 1);
  for (let round = 0; round < ROUNDS; round++) {
    for (let i = 1; i < BANDS; i++) {
      const x = 2 * i / BANDS - 1, across = r.sky.locked ? 0 : x;
      const halfBands = BANDS / 2;
      edge[i] = spreadWm2K(r, across, (kelvin[i - 1]! + kelvin[i]!) / 2) * (1 - x * x) * halfBands * halfBands;
    }
    let black = 0;
    for (let i = 0; i < BANDS; i++) black += lostWm2(0, kelvin[i]!) / BANDS;
    const depth0 = Math.max(0, (black / Math.max(taken, 1e-3) - 1) / 0.75), depthAt = (t: number) => greyDepth(depth0 / 0.883, 1, t) / exp(DEPTH_STEP_K * (meanK - 288));
    for (let i = 0; i < BANDS; i++) {
      const t = kelvin[i]!, depth = depthAt(t), slope = Math.max(0.3, lostSlope(depth, t));
      const own = slope + edge[i]! + edge[i + 1]! - (i ? edge[i]! * up[i - 1]! : 0);
      up[i] = edge[i + 1]! / own;
      rest[i] = (taken * light[i]! * takes(t) / share - lostWm2(depth, t) + slope * t + (i ? edge[i]! * rest[i - 1]! : 0)) / own;
    }
    for (let i = BANDS - 1; i >= 0; i--) kelvin[i] = rest[i]! + (i + 1 < BANDS ? up[i]! * kelvin[i + 1]! : 0);
    const off = meanK - kelvin.reduce((a, b) => a + b, 0) / BANDS;
    for (let i = 0; i < BANDS; i++) kelvin[i] = Math.max(40, kelvin[i]! + off);
  }
  return { locked: r.sky.locked, kelvin };
}

export function warmthAcross({ kelvin }: WarmthFromAfar, x: number): number {
  const at = Math.min(BANDS - 1, Math.max(0, (x + 1) * BANDS / 2 - 0.5)), i = Math.min(BANDS - 2, Math.floor(at));
  return kelvin[i]! + (kelvin[i + 1]! - kelvin[i]!) * (at - i);
}
