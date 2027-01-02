import * as det from '../../../../../core/math/det';
import type { GalaxyStructureContext } from '../../subsystems/galaxy-field';
import { birthFactor } from '../../subsystems/stars/associations';
import { SCENE_RD } from '../../../../../core/physics/dynamics/units';
import { historyOf } from '../galaxy-model';
import { shapeAt } from '../stars/star-history';
import { barShare } from './bar';
import { BAR_Q, barShape } from './bar.twin';

export const AGE_EDGES = [10, 100, 1000] as const;
export const AGE_ROWS = 256, AGE_ROW_STEP = 1 / 64;

export type LightByAge = Float64Array;

/** Radial velocity dispersion near the Sun, km/s (Aumer & Binney 2009, table 6). */
export const sigmaU = (ageGyr: number) => 41.899 * det.pow(((ageGyr + .001) / 10.001), .307);
// source: ESTIMATE, solar circular speed (km/s)
const SUN_SPEED = 230;
const MIDDLE_AGE_GYR = .4, OLD_AGE_GYR = 5;

/**
 * How much of a density wave's pull stars of radial speed `s` answer, against
 * cold gas: (1 - e^-x I0(x)) / x, x = (k s / kappa)^2 (Lin & Shu 1966; Binney
 * & Tremaine 2008 eq. 6.63, for a wave slow against kappa).
 */
export function reduction(x: number) {
  if (x < 1e-6) return 1;
  let mean = 0;
  for (let i = 0; i < 64; i++) mean += det.exp(x * (det.cos(Math.PI * (i + .5) / 64) - 1)) / 64;
  return (1 - mean) / x;
}

export function middleDepth(old: number, arms: number, tanPitch: number, kappaOverOmega: number) {
  const x = (age: number) => det.whole((Math.max(arms, 1) * sigmaU(age) / SUN_SPEED / (Math.max(Math.abs(tanPitch), .05) * kappaOverOmega)), 2);
  return 1 - det.pow((1 - old), (reduction(x(MIDDLE_AGE_GYR)) / reduction(x(OLD_AGE_GYR))));
}

export function lightByAge(ctx: GalaxyStructureContext): LightByAge {
  if (ctx.lightAges) return ctx.lightAges;
  const table = new Float64Array(4 * AGE_ROWS), gas = ctx.gas?.tables?.profiles, k = ctx.gas?.kpcPerUnit ?? 1;
  const { middle, old } = historyOf(ctx.params);
  for (let i = 0; i < AGE_ROWS; i++) {
    const r = (i + .5) * AGE_ROW_STEP;
    table[4 * i] = table[4 * i + 1] = gas ? Math.max(0, gas.sigmaH2(r * k)) * birthFactor(ctx, r, r, 0) : det.exp(-r / SCENE_RD);
    table[4 * i + 2] = shapeAt(middle, r / SCENE_RD);
    table[4 * i + 3] = shapeAt(old, r / SCENE_RD);
  }
  sweepBar(table, ctx);
  return table;
}

function sweepBar(table: LightByAge, ctx: GalaxyStructureContext) {
  const p = ctx.params, taken = barShare(p.bar, p.bulge, p.barFraction) * (1 - ctx.wEllip), a = p.barLen;
  if (!(taken > 0) || !(a > 0)) return;
  const q = Math.max(.15, Math.min(.8, p.barWidth ?? BAR_Q));
  let light = 0;
  for (let i = 0; i < AGE_ROWS; i++) light += 2 * Math.PI * (i + .5) * (AGE_ROW_STEP * AGE_ROW_STEP) * table[4 * i + 3]!;
  for (let i = 0; i < AGE_ROWS; i++) {
    const r = (i + .5) * AGE_ROW_STEP;
    if (r >= a) break;
    let bar = 0;
    for (let k = 0; k < 64; k++) { const t = Math.PI * (k + .5) / 128; bar += barShape(r * det.cos(t) / a, r * det.sin(t) / a, q) / 64; }
    const whole = table[4 * i + 3]!;
    // source: cloud/galaxy-real stellar-ages.ts, the gas went first: hardly a star was born beside the bar since it grew. The desert's depth is assumed.
    table[4 * i + 2]! *= 1 - .5 * ctx.wBar * Math.min(1, 6 * (1 - r / a));
    table[4 * i + 3] = Math.max(.15 * whole, whole - light * taken * bar / (a * a));
  }
}

export function shapeOf(table: LightByAge, column: number): Float64Array {
  let light = 0;
  for (let i = 0; i < AGE_ROWS; i++) light += 2 * Math.PI * (i + .5) * (AGE_ROW_STEP * AGE_ROW_STEP) * table[4 * i + column]!;
  return Float64Array.from({ length: AGE_ROWS }, (_, i) => table[4 * i + column]! / Math.max(light, 1e-30) * det.exp((i + .5) * AGE_ROW_STEP / SCENE_RD));
}
