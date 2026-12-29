import { randF32 } from '../../core/rng';
import { STREAM_PHOTO_KNOTS } from '../../core/streams';

/**
 * Place of a member in units of its group's sigma: a sum of ever smaller steps
 * down an uneven tree, so the stars lie in clumps of clumps with no edge. Each
 * step's share of the scatter lasts while stars of 1 km/s [assumed] have not
 * crossed it; the rest is smooth.
 */
export function memberPlace(seed: number, id: number, j: number, sigmaPc: number, ageMyr: number, out: [number, number, number]) {
  const draw = (k: number) => randF32(seed, STREAM_PHOTO_KNOTS, id, 200 + 16 * j + k);
  const normal = (key: number, k: number) => {
    const u = Math.max(1e-9, randF32(seed, STREAM_PHOTO_KNOTS, key, 100 + 2 * k)), v = randF32(seed, STREAM_PHOTO_KNOTS, key, 101 + 2 * k);
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  };
  out[0] = out[1] = out[2] = 0;
  let key = id, smooth = 1;
  for (let level = 0; level < 5; level++) {
    const u = draw(level), branch = u < .45 ? 0 : u < .75 ? 1 : u < .92 ? 2 : 3;
    key = (Math.imul(key ^ 0x5bd1e995, 0x9e3779b1) + 97 * level + branch + 1) >>> 0;
    // Three even branches' worth a level (1 / sum of squared shares = 3.05) and sizes falling by 1.62
    // give the dimension 2.3 of star-forming gas (Elmegreen & Falgarone 1996).
    const own = .621 * .379 ** level, last = own * Math.exp(-ageMyr / (1.02 * sigmaPc * Math.sqrt(own)));
    smooth -= last;
    for (let k = 0; k < 3; k++) out[k]! += Math.sqrt(last) * normal(key, k);
  }
  const s = Math.sqrt(Math.max(0, smooth));
  for (let k = 0; k < 3; k++) {
    const u = Math.max(1e-9, draw(5 + 2 * k));
    out[k]! += s * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * draw(6 + 2 * k));
  }
}
