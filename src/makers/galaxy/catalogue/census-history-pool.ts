/**
 * The census galaxies the scenes' star histories are averaged from
 * (makers/galaxy/physics/stars/star-history.ts), drawn by the census itself. Takes 0.1 to 0.4 s, so
 * the renderer reads the baked copy: tools/spectrum/bake-star-history.ts, and
 * tests/unit/makers/galaxy/physics/stars/history.test.ts keeps the two the same.
 */
import { ageAt } from '../../../universe/census/cosmos';
import { formation } from '../../../universe/census/formation';
import { pathOf } from '../../../universe/census/population';
import { lightSince, METALS, NB, NM } from '../../../universe/census/starlight';
import { FIELDS, SHAPE_KNOTS } from '../physics/stars/star-history';

const R_BAND = 4, POOL = 1200, FIRST = 10.6, SPAN = 3;

/** r light of a steady 1 Msun/yr in each group of the last Gyr, at metals `fe`. */
function steady(fe: number): number[] {
  const m = Math.max(METALS[0]!, Math.min(METALS[NM - 1]!, fe));
  let z = 0;
  while (z < NM - 2 && METALS[z + 1]! < m) z++;
  const f = (m - METALS[z]!) / (METALS[z + 1]! - METALS[z]!), out = new Float64Array(NM * NB);
  const sums = [1e7, 1e8, 1e9].map(t => { lightSince(t, out); return out[z * NB + R_BAND]! * (1 - f) + out[(z + 1) * NB + R_BAND]! * f; });
  return [sums[0]!, sums[1]! - sums[0]!, sums[2]! - sums[1]!];
}

/** Rows of FIELDS numbers: log stellar mass, log rate of the last 10 Myr, bulge share, births of 10-100 Myr and 100 Myr-1 Gyr over that rate, then ln light per area of the middle and old stars at SHAPE_KNOTS. */
export function drawPool(): Float64Array {
  const out = new Float64Array(POOL * FIELDS);
  for (let i = 0; i < POOL; i++) {
    const name = { hi: 0x5e1f, lo: i }, f = formation({ name, path: pathOf(name, 10 ** (FIRST + SPAN * (i + .5) / POOL), 0), t: ageAt(0) }), g = f.galaxy;
    // The metals the census gave those very stars.
    const one = steady(f.at(g.discScale)[0]!.metals), [now, ...before] = one.map((v, k) => g.byAge[k * NB + R_BAND]! / v);
    const at = SHAPE_KNOTS.map(x => f.at(x * g.discScale)), unit = [2, 3].map(c => f.disc[c * NB + R_BAND]! / g.discScale ** 2 || 1);
    out.set([Math.log10(g.stars), Math.log10(now!), g.bulge, ...before.map(v => v / now!), ...[0, 1].flatMap(c => at.map(p => Math.log(Math.max(1e-24, p[2 + c]!.light / unit[c]!))))], i * FIELDS);
  }
  return out;
}
