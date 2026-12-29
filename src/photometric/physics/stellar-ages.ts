/**
 * Where the stars of each age sit in a disc: their light by radius, and how
 * strongly they gather in the arms. The star map and the starlight tables read
 * both through the rows of stellar-volume.ts.
 *
 *  under 10 Myr      resolved groups beside their gas        (young-stars.ts)
 *  10-100 Myr        the same groups, sheared past the arm   (young-stars.ts)
 *  100 Myr-1 Gyr     a thin layer with broad arms            (here)
 *  older             the disc, with the arms measured at 2 um (here)
 */
import type { GalaxyStructureContext } from '../subsystems/galaxy-field';
import { birthFactor } from '../subsystems/star-clusters';
import { SCENE_RD } from './units';
import { historyOf } from './galaxy-model';
import { shapeAt } from './star-history';
import { BAR_Q, barShape, barShare } from './stellar-bar';

/** Ages that part the groups, Myr. */
export const AGE_EDGES = [10, 100, 1000] as const;
/** Radii of the table, scene units: i / 64. */
export const AGE_ROWS = 256, AGE_ROW_STEP = 1 / 64;

/** Light per unit area by radius (rows) and age group (4 columns), each column in its own unit. */
export type LightByAge = Float64Array;

/** Radial velocity dispersion near the Sun, km/s (Aumer & Binney 2009, table 6). */
export const sigmaU = (ageGyr: number) => 41.899 * ((ageGyr + .001) / 10.001) ** .307;
/** Circular speed those stars turn at, km/s. Other discs are taken to be as warm for their speed [assumed]. */
const SUN_SPEED = 230;
/** Light-weighted ages of the two groups, Gyr: steady births, light falling about as age^-0.8; and an old thin disc. */
const MIDDLE_AGE = .4, OLD_AGE = 5;

/**
 * How much of a density wave's pull stars of radial speed `s` answer, against
 * cold gas: (1 - e^-x I0(x)) / x, x = (k s / kappa)^2 (Lin & Shu 1966; Binney
 * & Tremaine 2008 eq. 6.63, for a wave slow against kappa).
 */
export function reduction(x: number) {
  if (x < 1e-6) return 1;
  let mean = 0;                                     // e^-x I0(x)
  for (let i = 0; i < 64; i++) mean += Math.exp(x * (Math.cos(Math.PI * (i + .5) / 64) - 1)) / 64;
  return (1 - mean) / x;
}

/** Arm depth of the 100 Myr-1 Gyr stars from the old stars' own: the same wave moves the cooler ones further. */
export function middleDepth(old: number, arms: number, tanPitch: number, kappaOverOmega: number) {
  const x = (age: number) => (Math.max(arms, 1) * sigmaU(age) / SUN_SPEED / (Math.max(Math.abs(tanPitch), .05) * kappaOverOmega)) ** 2;
  // First order in the wave while it is weak, and never past empty gaps.
  return 1 - (1 - old) ** (reduction(x(MIDDLE_AGE)) / reduction(x(OLD_AGE)));
}

/**
 * Under 100 Myr the light lies where the molecular gas is now; the two older
 * groups where the galaxy's history left them (star-history.ts).
 */
export function lightByAge(ctx: GalaxyStructureContext): LightByAge {
  if (ctx.lightAges) return ctx.lightAges;
  const table = new Float64Array(4 * AGE_ROWS), gas = ctx.gas?.tables?.profiles, k = ctx.gas?.kpcPerUnit ?? 1;
  const { middle, old } = historyOf(ctx.params);
  for (let i = 0; i < AGE_ROWS; i++) {
    const r = (i + .5) * AGE_ROW_STEP;
    table[4 * i] = table[4 * i + 1] = gas ? Math.max(0, gas.sigmaH2(r * k)) * birthFactor(ctx, r, r, 0) : Math.exp(-r / SCENE_RD);
    table[4 * i + 2] = shapeAt(middle, r / SCENE_RD);
    table[4 * i + 3] = shapeAt(old, r / SCENE_RD);
  }
  sweepBar(table, ctx);
  return table;
}

/**
 * A bar is made of the old disc's stars, so its light leaves the disc inside
 * its own reach and the disc past its ends stays as it was. Where the bar holds
 * more than the disc had, a part of the disc is left [.15, assumed].
 */
function sweepBar(table: LightByAge, ctx: GalaxyStructureContext) {
  const p = ctx.params, taken = barShare(p.bar, p.bulge, p.barFraction) * (1 - ctx.wEllip), a = p.barLen;
  if (!(taken > 0) || !(a > 0)) return;
  const q = Math.max(.15, Math.min(.8, p.barWidth ?? BAR_Q));
  let light = 0;
  for (let i = 0; i < AGE_ROWS; i++) light += 2 * Math.PI * (i + .5) * AGE_ROW_STEP ** 2 * table[4 * i + 3]!;
  for (let i = 0; i < AGE_ROWS; i++) {
    const r = (i + .5) * AGE_ROW_STEP;
    if (r >= a) break;
    let bar = 0;
    for (let k = 0; k < 64; k++) { const t = Math.PI * (k + .5) / 128; bar += barShape(r * Math.cos(t) / a, r * Math.sin(t) / a, q) / 64; }
    const whole = table[4 * i + 3]!;
    // The gas went first: hardly a star was born beside the bar since it grew. The desert's depth is assumed.
    table[4 * i + 2]! *= 1 - .5 * ctx.wBar * Math.min(1, 6 * (1 - r / a));
    table[4 * i + 3] = Math.max(.15 * whole, whole - light * taken * bar / (a * a));
  }
}

/** One column over exp(-r / SCENE_RD), scaled to unit light over the disc. */
export function shapeOf(table: LightByAge, column: number): Float64Array {
  let light = 0;
  for (let i = 0; i < AGE_ROWS; i++) light += 2 * Math.PI * (i + .5) * AGE_ROW_STEP ** 2 * table[4 * i + column]!;
  return Float64Array.from({ length: AGE_ROWS }, (_, i) => table[4 * i + column]! / Math.max(light, 1e-30) * Math.exp((i + .5) * AGE_ROW_STEP / SCENE_RD));
}
