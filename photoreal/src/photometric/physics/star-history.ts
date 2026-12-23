/**
 * A disc's births over the last Gyr, and where its older stars lie, from the
 * census's star formation histories (census/formation.ts), one law for near
 * discs and far dots.
 *
 * A scene states a stellar mass, a bulge and a present rate, but no name, and
 * many histories lead there. It takes the mean of the census galaxies that end
 * up with those three numbers.
 *
 * The census counts the r light of ionised gas with the youngest stars. Here
 * that light belongs to the H II regions, so births are read, not light: each
 * group's census light over that of a steady present rate from the same table.
 */
import { ageAt } from '../census/cosmos';
import { formation, type Formation } from '../census/formation';
import { pathOf } from '../census/population';
import { lightSince, METALS, NB, NM } from '../census/starlight';

/** Radii of the shapes, disc scale lengths: i x SHAPE_STEP. */
export const SHAPE_ROWS = 57, SHAPE_STEP = .25;
export interface StarHistory {
  /** Births of the last 10 Myr, 10-100 Myr and 100 Myr-1 Gyr over the present rate. */
  births: [number, number, number];
  /** r light per area of the 100 Myr-1 Gyr and of the older stars, unit light over the disc, lengths in disc scale lengths. */
  middle: Float64Array; old: Float64Array;
  /** Census galaxies the mean stands on. */
  weight: number;
}

const R_BAND = 4, POOL = 1200, FIRST = 10.6, SPAN = 3;
interface Member { f: Formation; stars: number; sfr: number; bulge: number; births: [number, number, number]; shape?: [Float64Array, Float64Array] }
let pool: Member[] | undefined;

/** r light of a steady 1 Msun/yr in each group of the last Gyr, at metals `fe`. */
function steady(fe: number): number[] {
  const m = Math.max(METALS[0]!, Math.min(METALS[NM - 1]!, fe));
  let z = 0;
  while (z < NM - 2 && METALS[z + 1]! < m) z++;
  const f = (m - METALS[z]!) / (METALS[z + 1]! - METALS[z]!), out = new Float64Array(NM * NB);
  const sums = [1e7, 1e8, 1e9].map(t => { lightSince(t, out); return out[z * NB + R_BAND]! * (1 - f) + out[(z + 1) * NB + R_BAND]! * f; });
  return [sums[0]!, sums[1]! - sums[0]!, sums[2]! - sums[1]!];
}

function members(): Member[] {
  return pool ??= Array.from({ length: POOL }, (_, i) => {
    const name = { hi: 0x5e1f, lo: i }, f = formation({ name, path: pathOf(name, 10 ** (FIRST + SPAN * (i + .5) / POOL), 0), t: ageAt(0) }), g = f.galaxy;
    const of = (k: number) => g.byAge[k * NB + R_BAND]! / g.sfr;
    // The metals the census gave those very stars.
    const one = steady(f.at(g.discScale)[0]!.metals);
    return { f, stars: Math.log10(g.stars), sfr: Math.log10(g.sfr), bulge: g.bulge, births: [of(0) / one[0]!, of(1) / one[1]!, of(2) / one[2]!] };
  });
}

function shapes(m: Member): [Float64Array, Float64Array] {
  if (m.shape) return m.shape;
  const d = m.f.galaxy.discScale, out: [Float64Array, Float64Array] = [new Float64Array(SHAPE_ROWS), new Float64Array(SHAPE_ROWS)], sum = [0, 0];
  for (let i = 0; i < SHAPE_ROWS; i++) {
    const at = m.f.at(i * SHAPE_STEP * d);
    for (const c of [0, 1]) { out[c]![i] = at[2 + c]!.light; sum[c]! += 2 * Math.PI * i * SHAPE_STEP ** 2 * at[2 + c]!.light; }
  }
  out.forEach((a, c) => a.forEach((v, i) => { a[i] = v / (sum[c]! || 1); }));
  return m.shape = out;
}

const kept = new Map<string, StarHistory>();
/** Mean history of the galaxies with this stellar mass (Msun), present rate (Msun/yr) and bulge share. */
export function starHistory(stars: number, sfr: number, bulge: number): StarHistory {
  const x = Math.log10(Math.max(1, stars)), y = Math.log10(Math.max(1e-6, sfr)), key = `${x.toFixed(3)} ${y.toFixed(3)} ${bulge.toFixed(3)}`;
  let h = kept.get(key);
  if (h) return h;
  const all = members(), far = all.map(m => ((m.stars - x) / .12) ** 2 + ((m.sfr - y) / .15) ** 2 + ((m.bulge - bulge) / .2) ** 2);
  // Off the edge of the pool the nearest galaxies stand in.
  const least = far.reduce((a, b) => Math.min(a, b), Infinity), births: [number, number, number] = [0, 0, 0], middle = new Float64Array(SHAPE_ROWS), old = new Float64Array(SHAPE_ROWS);
  let sum = 0, squares = 0;
  all.forEach((m, i) => {
    const w = Math.exp(.5 * (least - far[i]!));
    if (w < .01) return;
    sum += w; squares += w * w;
    const [a, b] = shapes(m);
    for (let k = 0; k < 3; k++) births[k]! += w * m.births[k]!;
    for (let k = 0; k < SHAPE_ROWS; k++) { middle[k]! += w * a[k]!; old[k]! += w * b[k]!; }
  });
  for (let k = 0; k < 3; k++) births[k]! /= sum;
  for (let k = 0; k < SHAPE_ROWS; k++) { middle[k]! /= sum; old[k]! /= sum; }
  h = { births, middle, old, weight: sum * sum / squares };
  if (kept.size > 64) kept.clear();
  kept.set(key, h);
  return h;
}

/** A shape at `x` scale lengths: straight lines in its logarithm, and on past the table. */
export function shapeAt(shape: Float64Array, x: number): number {
  const u = Math.max(0, x / SHAPE_STEP), i = Math.min(Math.floor(u), SHAPE_ROWS - 2);
  return Math.exp(Math.log(shape[i]!) * (1 - u + i) + Math.log(shape[i + 1]!) * (u - i));
}
