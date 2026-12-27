// Gerome (2026), algorithms 1 and 2. Use the 15 clipmap levels in
// the principal frame of each SSP. One .8 root spans +/-4 dispersions.
// Box integrals factor along all three axes, including the vertical.
import { CLIPMAP_CELL, CLIPMAP_DEPTH } from '../../../../universe/web/clipmap';
import { erf } from '../../../../core/math/erf';

const cellPitch = CLIPMAP_CELL * 2 ** (1 - CLIPMAP_DEPTH);
export const SIDE = CLIPMAP_CELL / cellPitch;
const cdf = Float64Array.from(
  { length: SIDE + 1 },
  (_, i) => 0.5 + 0.5 * erf(((8 * i) / SIDE - 4) * Math.SQRT1_2),
);
// Inverse-CDF starting interval. Resolve steep tails exactly below.
const inverse = new Uint16Array(65536);
for (let i = 0, j = 0; i < inverse.length; i++) {
  while (j < SIDE - 1 && cdf[j + 1]! <= i / 65536) j++;
  inverse[i] = j;
}
const split = Float64Array.from(cdf, (_, i) => {
  const d = i & -i;
  return d && i < SIDE ? (cdf[i]! - cdf[i - d]!) / (cdf[i + d]! - cdf[i - d]!) : 0;
});

export function hash(x: number) {
  x = Math.imul(x ^ (x >>> 16), 0x7feb352d);
  x = Math.imul(x ^ (x >>> 15), 0x846ca68b);
  return (x ^ (x >>> 16)) >>> 0;
}
const uniform = (key: number) => (hash(key) + 0.5) / 4294967296;

export function binomial(n: number, p: number, key: number) {
  if (n <= 20) {
    let k = 0;
    for (let j = 0; j < n; j++) k += Number(uniform(key + j) < p);
    return k;
  }
  // In the outer Gaussian tails even large parents can have very
  // small np. Count geometric waiting times there to avoid rounding bias.
  if (n * Math.min(p, 1 - p) < 5) {
    const step = Math.log1p(-Math.min(p, 1 - p));
    let k = 0,
      trials = 0;
    while ((trials += 1 + Math.floor(Math.log(uniform(key + k)) / step)) <= n) k++;
    return p > 0.5 ? n - k : k;
  }
  const z = Math.sqrt(-2 * Math.log(uniform(key))) * Math.cos(2 * Math.PI * uniform(key + 1));
  return Math.min(n, Math.max(0, Math.round(n * p + Math.sqrt(n * p * (1 - p)) * z)));
}

// A shared density cascade for coeval stars. Odds perturbations are
// strongest in young associations and stop below a parsec. Preserve
// the first split used by the fluid and the integer parent budget.
export type Association = { seed: number; radiusPc: number; strength: number };

// A balanced conditional binomial chain. The last member of every
// pair receives the integer remainder. Coordinate low bits of the
// midpoint encode the level, independent of traversal and culling order.
export function splitCounts(
  out: Float64Array,
  n: number,
  x: number,
  y: number,
  z: number,
  seed: number,
  association?: Association,
) {
  const cell = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791);
  const key = hash(seed ^ cell);
  const scale = association ? ((x & -x) * association.radiusPc) / SIDE : 0;
  const strength = association && x !== SIDE / 2 && scale >= 1 && scale <= 64 ? association.strength : 0;
  out[0] = n;
  for (let bit = 1; bit < 8; bit *= 2) {
    const p = split[bit === 1 ? x : bit === 2 ? y : z]!;
    for (let j = 0; j < bit; j++) {
      const parent = out[j]!;
      let probability = p;
      if (strength && parent) {
        const sign = hash((cell ^ association!.seed) + bit + j) & 1 ? 1 : -1;
        probability += sign * strength * Math.min(p, 1 - p);
      }
      const left = parent ? binomial(parent, probability, hash(key + bit + j)) : 0;
      out[j] = left;
      out[j + bit] = parent - left;
    }
  }
}

// Invert the tabulated integral within a terminal cell. The terminal
// threshold is independent of footprint so the star IDs never change.
function sample(lo: number, size: number, key: number) {
  const u = cdf[lo]! + uniform(key) * (cdf[lo + size]! - cdf[lo]!);
  lo = inverse[(u * 65536) | 0]!;
  while (cdf[lo + 1]! < u) lo++;
  return ((lo + (u - cdf[lo]!) / (cdf[lo + 1]! - cdf[lo]!)) * 8) / SIDE - 4;
}

export class StellarTree {
  private stack = Array.from({ length: CLIPMAP_DEPTH }, () => new Float64Array(8));

  visit(
    n: number,
    seed: number,
    visible: (x: number, y: number, z: number, r: number, count: number) => boolean,
    emit: (x: number, y: number, z: number, index: number) => void,
    association?: Association,
    x = 0,
    y = 0,
    z = 0,
    size = SIDE,
    depth = 0,
    first = 0,
  ): void {
    const r = (4 * size) / SIDE;
    if (!visible((x * 8) / SIDE - 4 + r, (y * 8) / SIDE - 4 + r, (z * 8) / SIDE - 4 + r, r, n)) return;
    if ((depth > 0 && n <= 32) || size === 1) {
      const key = hash(
        seed ^
          Math.imul(x, 73856093) ^
          Math.imul(y, 19349663) ^
          Math.imul(z, 83492791) ^
          Math.imul(depth, 0x9e3779b9),
      );
      for (let i = 0; i < n; i++) {
        const k = key + 3 * i;
        emit(sample(x, size, k), sample(y, size, k + 1), sample(z, size, k + 2), first + i);
      }
      return;
    }
    const d = size >> 1,
      counts = this.stack[depth]!;
    splitCounts(counts, n, x + d, y + d, z + d, seed, association);
    for (let i = 0; i < 8; i++) {
      if (counts[i])
        this.visit(
          counts[i]!,
          seed,
          visible,
          emit,
          association,
          x + (i & 1) * d,
          y + ((i >> 1) & 1) * d,
          z + (i >> 2) * d,
          d,
          depth + 1,
          first,
        );
      first += counts[i]!;
    }
  }
}
