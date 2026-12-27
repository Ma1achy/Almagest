/**
 * A disc's births over the last Gyr, and where its older stars lie, from the
 * census's star formation histories (universe/census/formation.ts), one law for near
 * discs and far dots.
 *
 * A scene states a stellar mass, a bulge and a present rate, but no name, and
 * many histories lead there. It takes the mean of the census galaxies that end
 * up with those three numbers (makers/galaxy/catalogue/census-history-pool.ts, baked).
 *
 * The census counts the r light of ionised gas with the youngest stars. Here
 * that light belongs to the H II regions, so births are read, not light: each
 * group's census light over that of a steady rate from the same table. The
 * present rate is the mean of the last 10 Myr, the one H II regions show and
 * the one a scene's gas sets; the census's own is that of its latest step.
 */
import baked from '../data/star-history.json';

/** Radii the shapes are kept at, disc scale lengths; between them ln light runs straight, as an exponential's does. */
export const SHAPE_KNOTS = [0, .5, 1, 2, 3, 4.5, 7, 12] as const;
const K = SHAPE_KNOTS.length;
/** Fields before the shapes, and all of them. */
export const HEAD = 5, FIELDS = HEAD + 2 * K;
/** Steps of the baked whole numbers: the head, the shapes. */
export const BAKED_STEP = [1e-3, 2e-3] as const;

export interface StarHistory {
  /** Births of the last 10 Myr (1 by definition), 10-100 Myr and 100 Myr-1 Gyr over the present rate. */
  births: [number, number, number];
  /** ln r light per area of the 100 Myr-1 Gyr and of the older stars at SHAPE_KNOTS, for unit light and unit scale length. */
  middle: Float64Array; old: Float64Array;
  /** Census galaxies the mean stands on. */
  weight: number;
}

let pool: Float64Array | undefined;
export function bakedPool(): Float64Array {
  if (!pool) {
    const raw = atob(baked.pool), n = raw.length / 2;
    pool = new Float64Array(n);
    for (let i = 0; i < n; i++) pool[i] = ((raw.charCodeAt(2 * i) | raw.charCodeAt(2 * i + 1) << 8) << 16 >> 16) * BAKED_STEP[i % FIELDS < HEAD ? 0 : 1];
  }
  return pool;
}

const kept = new Map<string, StarHistory>();
/** Mean history of the galaxies with this stellar mass (Msun), present rate (Msun/yr) and bulge share. */
export function starHistory(stars: number, sfr: number, bulge: number): StarHistory {
  const x = Math.log10(Math.max(1, stars)), y = Math.log10(Math.max(1e-6, sfr)), key = `${x} ${y} ${bulge}`;
  const known = kept.get(key);
  if (known) return known;
  const all = bakedPool(), n = all.length / FIELDS;
  const far = Float64Array.from({ length: n }, (_, i) => ((all[i * FIELDS]! - x) / .12) ** 2 + ((all[i * FIELDS + 1]! - y) / .15) ** 2 + ((all[i * FIELDS + 2]! - bulge) / .2) ** 2);
  // Off the edge of the pool the nearest galaxies stand in.
  const least = far.reduce((a, b) => Math.min(a, b), Infinity), mean = new Float64Array(FIELDS);
  let sum = 0, squares = 0;
  for (let i = 0; i < n; i++) {
    // To zero at three sigma, so a galaxy enters the mean without a step.
    const w = Math.exp(.5 * (least - far[i]!)) - .01;
    if (w <= 0) continue;
    sum += w; squares += w * w;
    for (let k = 3; k < FIELDS; k++) mean[k]! += w * (k < HEAD ? all[i * FIELDS + k]! : Math.exp(all[i * FIELDS + k]!));
  }
  for (let k = 3; k < FIELDS; k++) mean[k] = k < HEAD ? mean[k]! / sum : Math.log(mean[k]! / sum);
  const h: StarHistory = { births: [1, mean[3]!, mean[4]!], middle: mean.slice(HEAD, HEAD + K), old: mean.slice(HEAD + K), weight: sum * sum / squares };
  if (kept.size > 64) kept.clear();
  kept.set(key, h);
  return h;
}

/** Light per area of a shape at `x` scale lengths. */
export function shapeAt(shape: Float64Array, x: number): number {
  let i = 0;
  while (i < K - 2 && SHAPE_KNOTS[i + 1]! < x) i++;
  const u = (x - SHAPE_KNOTS[i]!) / (SHAPE_KNOTS[i + 1]! - SHAPE_KNOTS[i]!);
  return Math.exp(shape[i]! * (1 - u) + shape[i + 1]! * u);
}
