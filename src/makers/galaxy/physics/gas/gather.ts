/**
 * How a star-forming cloud gathers its gas. No mass is added: the scene's own gas, mean x dust field, is drawn together
 * round the birthplace. The gas now at y came from x along the same line,
 *   |x|^3 = |y|^3 + A |y|^2 (1 + (|y| / R)^8)^(-1/4) (1 - |y|^3 / L^3)^2,        n'(y) = n(x) |dx/dy|,
 * so every bit of gas keeps its mass, whatever the map holds there, and beyond L nothing moves. Inside the cloud (R) the
 * gas inside r grows as r^2, one surface density at every size, the relation measured in clouds (Larson 1981); outside
 * it is the place the gas left, and L^3 = 4 A R^2 leaves every part of that half its gas [A]. A cloud so stirs the disc only a
 * little past where its gas came from: L is at most 1.7 times that radius. The
 * cloud's shape is the map's own: its strands and gaps, drawn in. The map draws lengths along the radius out against
 * those across it, twice for small ones [M]. Turbulence remakes an eddy in its crossing time, so only eddies longer than about
 * the distance to the birthplace keep that shape; smaller ones are read where the gas is now (drawnGas, inner). Their
 * strength needs no change: speeds inside a cloud go as (column x length)^0.5, and the column inside r is the same at
 * every r, so an eddy's strength follows from its width alone, as in the disc [D].
 * Two clouds that overlap: one map after the other, which keeps the mass exactly too.
 *
 * Surface density: virial theorem of a uniform sphere under an outside pressure P [D],
 *   sigma^2 / R = pi G S / 5 + 4 P / (3 S),
 * least at S = sqrt(20 P / (3 pi G)). A thinner cloud is held by the pressure, a denser one falls together; clouds form
 * stars once past it. 32 Msun/pc^2 at P/k = 1e4 K/cm^3, and as P^0.5. P is the disc gas's own, each phase's density
 * times its speed squared, so it falls with height as the gas does.
 */
import { G } from '../../../../core/math/dynamics-units';
import { MSUN_PC3_PER_H } from '../nebular/front';

type V3 = readonly [number, number, number];
/** P/k (K cm^-3) in Msun pc^-3 (km/s)^2, over G in pc (km/s)^2 / Msun. */
const P_OVER_G = 1.380649e-23 * 1e6 * (3.0856776e16 ** 3) / 1.98847e30 / 1e6 / (G * 1000);
/** Surface density (Msun/pc^2) at which a cloud under pressure P/k (K cm^-3) starts to fall together. */
export const boundColumn = (pressure: number) => Math.sqrt(20 / (3 * Math.PI) * pressure * P_OVER_G);
/**
 * Clouds of one pressure differ: log-normal about that column, 0.28 dex. 0.25 in M31 (57 +- 40 and a median of 48 Msun/pc^2,
 * arXiv 2403.19746 [M]), 0.29 for the Milky Way's bound clouds (mean 46.1, median 37.1, Miville-Deschenes+2017, table 2 [M]).
 */
const COLUMN_LN = 0.28 * Math.LN10;
/**
 * Column of the clouds that stars form in (z: a normal draw). They turn the same share of their gas into stars a free-fall
 * time, so births are weighted by 1 / t_ff ~ column^0.75 at one mass, which moves a log-normal up by 0.75 of its variance [D].
 */
export const birthColumn = (pressure: number, z: number) => boundColumn(pressure) * Math.exp(COLUMN_LN * z + 0.75 * COLUMN_LN ** 2);
/** Mean density (H cm^-3) inside r of the middle of a cloud of that column whose density falls as 1 / r. */
export const columnDensity = (column: number, r: number) => 3 * column / (4 * r) / MSUN_PC3_PER_H;

export interface Gather {
  /** Birthplace (scene units), A and L (pc; A 0: nothing gathered). */
  at: V3; pull: number; reach: number;
  /** The cloud: mass (Msun), radius (pc), column (Msun/pc^2); radius its gas came from (pc). */
  mass: number; radius: number; column: number; from: number;
  /** Farthest another cloud may move a point before it meets this one, pc. */
  pad?: number;
}
/** Radius the gas now at r came from, and how much denser it is than there. */
export function gathered(g: { pull: number; reach: number }, r: number): { from: number; dense: number } {
  if (r >= g.reach || g.pull <= 0) return { from: r, dense: 1 };
  const y = Math.max(r, 1e-3), left = 1 - (y / g.reach) ** 3, q = (4 * g.pull * y * y / g.reach ** 3) ** 4, a = g.pull / (1 + q) ** 0.25;
  return { from: Math.cbrt(y ** 3 + a * y * y * left * left), dense: 1 + a * left * (2 * left / (1 + q) - 6 * (1 - left)) / (3 * y) };
}
/** How much a cloud changes the gas r from its middle: volume it moved in there, over what is there. */
export const gatherEffect = (g: Gather, r: number) => { const y = Math.max(r, 0.02 * g.reach); return (gathered(g, y).from / y) ** 3 - 1; };
/** The width, over the distance to the birthplace, that parts eddies which came with the gas from later ones [A]: gamer_resolve is a half at .375 of a wavelength. */
const INNER = 0.375;
/** Moves a scene point to where its gas came from; multiplies out[3] (density) and out[4] (stretch of lengths); adds to out[5], which is 1 / inner^2. */
export function gatherPoint(g: Gather, p: V3, pcPerUnit: number, out: Float64Array) {
  const d = [p[0] - g.at[0], p[1] - g.at[1], p[2] - g.at[2]] as const, r = Math.hypot(...d) * pcPerUnit;
  if (r >= g.reach || g.pull <= 0) { out.set(p); return; }
  const { from, dense } = gathered(g, r), s = from / Math.max(r, 1e-3);
  for (let a = 0; a < 3; a++) out[a] = g.at[a]! + d[a]! * s;
  out[3]! *= dense; out[4]! *= Math.cbrt(dense);
  out[5]! += ((1 - (r / g.reach) ** 3) ** 2 / (INNER * Math.max(r, 1e-3)) * pcPerUnit) ** 2;
}
/** Where the gas now at a scene point came from, how much denser it is, and what its small eddies need (Drawn). */
export function drawnGas(clouds: readonly Gather[], p: V3, pcPerUnit: number) {
  const o = new Float64Array([...p, 1, 1, 0]);
  for (const g of clouds) gatherPoint(g, [o[0]!, o[1]!, o[2]!], pcPerUnit, o);
  return { from: [o[0]!, o[1]!, o[2]!] as [number, number, number], dense: o[3]!, drawn: { at: p, inner: o[5]! > 0 ? 1 / Math.sqrt(o[5]!) : 0, stretch: o[4]! } };
}

/**
 * Mean column (Msun/pc^2) of the gas a cluster forms from: M = 2630 Msun (R / pc)^1.67 over some 1000 clumps with massive
 * stars, 0.1 to 10 pc (Urquhart+2014, section 5.2 [M]).
 */
export const clumpColumn = (mass: number) => mass / Math.PI / (mass / 2630) ** (2 / 1.67);
/** The cloud of mass Msun and mean column (Msun/pc^2) round `at`. n(p, width): the scene's gas (H cm^-3) read at a width in scene units. share: how much of the gas has come. */
export function gather(at: V3, mass: number, column: number, pcPerUnit: number, n: (p: V3, width: number) => number, share = 1): Gather {
  const radius = Math.sqrt(mass / Math.PI / column), u = 1 / pcPerUnit;
  // Radius that holds the cloud's mass now: shells outward, evenly spread points on each.
  const K = 24, N = 48, far = 6 * radius;
  let sum = 0, from = far;
  for (let k = 0; k < K; k++) {
    const r0 = far * k / K, r1 = far * (k + 1) / K, r = (r0 + r1) / 2;
    let m = 0;
    for (let i = 0; i < N; i++) {
      const z = 1 - (2 * i + 1) / N, a = 2.39996323 * i + k, s = Math.sqrt(1 - z * z) * r * u;
      m += n([at[0] + s * Math.cos(a), at[1] + s * Math.sin(a), at[2] + z * r * u], far / K * u);
    }
    const add = m / N * 4 / 3 * Math.PI * (r1 ** 3 - r0 ** 3) * MSUN_PC3_PER_H;
    if (sum + add >= mass) { from = Math.cbrt(r0 ** 3 + (mass - sum) / add * (r1 ** 3 - r0 ** 3)); break; }
    sum += add;
  }
  if (!(from > radius) || mass <= 0 || share <= 0) return { at, pull: 0, reach: 0, mass, radius, column, from };
  from = Math.cbrt(radius ** 3 + share * (from ** 3 - radius ** 3));
  // a = A / R from |x| = from at |y| = R, with (L / R)^3 = 4 a.
  const c = ((from / radius) ** 3 - 1) * 2 ** 0.25 + 0.5, a = (c + Math.sqrt(c * c - 0.25)) / 2, pull = a * radius, reach = radius * Math.cbrt(4 * a);
  return { at, pull, reach, mass, radius, column, from };
}
