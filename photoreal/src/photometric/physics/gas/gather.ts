/**
 * How a star-forming cloud gathers its gas. No mass is added: the scene's own gas, mean x dust field, is drawn together
 * round the birthplace. The gas now at y came from x along the same line,
 *   |x|^3 = |y|^3 + A |y|^2 (1 - |y|^2 / L^2)^2,        n'(y) = n(x) |dx/dy|,
 * (a clump inside a cloud: A |y|^2 / (1 + |y|^2 / R^2), so that it holds its own mass and ends at its radius R),
 * so every bit of gas keeps its mass, whatever the map holds there, and beyond L nothing moves. Near the birthplace
 * the gas inside r grows as r^2, one surface density at every size, the relation measured in clouds (Larson 1981). The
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
import { G } from '../units';
import { MSUN_PC3_PER_H } from '../nebular/front';

type V3 = readonly [number, number, number];
/** P/k (K cm^-3) in Msun pc^-3 (km/s)^2, over G in pc (km/s)^2 / Msun. */
const P_OVER_G = 1.380649e-23 * 1e6 * (3.0856776e16 ** 3) / 1.98847e30 / 1e6 / (G * 1000);
/** Surface density (Msun/pc^2) at which a cloud under pressure P/k (K cm^-3) starts to fall together. */
export const boundColumn = (pressure: number) => Math.sqrt(20 / (3 * Math.PI) * pressure * P_OVER_G);
/** Mean density (H cm^-3) inside r of the middle of a cloud of that column whose density falls as 1 / r. */
export const columnDensity = (column: number, r: number) => 3 * column / (4 * r) / MSUN_PC3_PER_H;

export interface Gather {
  /** Birthplace (scene units), A and L (pc; A 0: nothing gathered). */
  at: V3; pull: number; reach: number;
  /** The cloud: mass (Msun), radius (pc), column (Msun/pc^2); radius its gas came from (pc). */
  mass: number; radius: number; column: number; from: number;
  /** Where it ends, pc (a clump's radius); none: it goes on as 1 / r to L (a cloud). */
  edge?: number;
  /** Middle of the gas it was made from (scene units). */
  middle?: V3;
  /** Farthest another cloud may move a point before it meets this one, pc. */
  pad?: number;
}
/** Least share of its gas a place may be left with: the thinnest is at |y|^2 = 2 L^2 / 3 [A]. */
const LEFT = 0.3;

/** Radius the gas now at r came from, and how much denser it is than there. */
export function gathered(g: { pull: number; reach: number; edge?: number }, r: number): { from: number; dense: number } {
  if (r >= g.reach || g.pull <= 0) return { from: r, dense: 1 };
  const y = Math.max(r, 1e-3), t = (y / g.reach) ** 2, q = 1 / (1 + (g.edge ? (y / g.edge) ** 2 : 0)), s = 1 - t;
  return { from: Math.cbrt(y ** 3 + g.pull * y * y * s * s * q), dense: 1 + g.pull * q * (2 * s * s * q - 4 * t * s) / (3 * y) };
}
/** The width, over the distance to the birthplace, that parts eddies which came with the gas from later ones [A]: gamer_resolve is a half at .375 of a wavelength. */
const INNER = 0.375;
/** Moves a scene point to where its gas came from; multiplies out[3] (density) and out[4] (stretch of lengths); adds to out[5], which is 1 / inner^2. */
export function gatherPoint(g: Gather, p: V3, pcPerUnit: number, out: Float64Array) {
  const d = [p[0] - g.at[0], p[1] - g.at[1], p[2] - g.at[2]] as const, r = Math.hypot(...d) * pcPerUnit;
  if (r >= g.reach || g.pull <= 0) { out.set(p); return; }
  const { from, dense } = gathered(g, r), s = from / Math.max(r, 1e-3);
  for (let a = 0; a < 3; a++) out[a] = g.at[a]! + d[a]! * s;
  out[3]! *= dense; out[4]! *= Math.cbrt(dense);
  out[5]! += ((1 - (r / g.reach) ** 2) ** 2 / (1 + (g.edge ? (r / g.edge) ** 2 : 0)) / (INNER * Math.max(r, 1e-3)) * pcPerUnit) ** 2;
}
/** Where the gas now at a scene point came from, how much denser it is, and what its small eddies need (Drawn). */
export function drawnGas(clouds: readonly Gather[], p: V3, pcPerUnit: number) {
  const o = new Float64Array([...p, 1, 1, 0]);
  for (const g of clouds) gatherPoint(g, [o[0]!, o[1]!, o[2]!], pcPerUnit, o);
  return { from: [o[0]!, o[1]!, o[2]!] as [number, number, number], dense: o[3]!, drawn: { at: p, inner: o[5]! > 0 ? 1 / Math.sqrt(o[5]!) : 0, stretch: o[4]! } };
}

/**
 * The clump a cluster forms from is far denser than its cloud: M = 2630 Msun (R / pc)^1.67 over some 1000 clumps with
 * massive stars, 0.1 to 10 pc (Urquhart+2014, section 5.2 [M]), 840 Msun/pc^2 at 1 pc. Its mean column, for `gather`.
 */
export const clumpColumn = (mass: number) => mass / Math.PI / (mass / 2630) ** (2 / 1.67);
/**
 * A cloud of mass Msun and mean column (Msun/pc^2) round `at`. n(p, width): the scene's gas (H cm^-3) read at a width in
 * scene units. ends: a clump, which stops at its radius. K, N: shells and points on each that find where its gas came from.
 */
export function gather(at: V3, mass: number, column: number, pcPerUnit: number, n: (p: V3, width: number) => number, left = LEFT, ends = false, K = 24, N = 48): Gather {
  const radius = Math.sqrt(mass / Math.PI / column), u = 1 / pcPerUnit;
  // Radius that holds the cloud's mass now: shells outward, evenly spread points on each.
  const far = 6 * radius;
  let sum = 0, from = far;
  const first = [0, 0, 0];
  for (let k = 0; k < K; k++) {
    const r0 = far * k / K, r1 = far * (k + 1) / K, r = (r0 + r1) / 2;
    let m = 0;
    const shell = [0, 0, 0];
    for (let i = 0; i < N; i++) {
      const z = 1 - (2 * i + 1) / N, a = 2.39996323 * i + k, s = Math.sqrt(1 - z * z) * r * u;
      const d = [s * Math.cos(a), s * Math.sin(a), z * r * u], here = n([at[0] + d[0]!, at[1] + d[1]!, at[2] + d[2]!], far / K * u);
      m += here; d.forEach((x, k2) => { shell[k2]! += here * x; });
    }
    const add = m / N * 4 / 3 * Math.PI * (r1 ** 3 - r0 ** 3) * MSUN_PC3_PER_H, last = sum + add >= mass, part = last ? (mass - sum) / add : 1;
    if (m > 0) for (let a = 0; a < 3; a++) first[a]! += part * add * shell[a]! / m;
    if (last) { from = Math.cbrt(r0 ** 3 + part * (r1 ** 3 - r0 ** 3)); sum = mass; break; }
    sum += add;
  }
  if (!(from > radius) || mass <= 0) return { at, pull: 0, reach: 0, mass, radius, column, from };
  // The thinnest place keeps 1 - 0.2722 A / L of its gas.
  let reach = 2 * radius, pull = 0;
  for (let i = 0; i < 30; i++) {
    pull = (from ** 3 - radius ** 3) / (radius * (1 - (radius / reach) ** 2)) ** 2;
    reach += 0.6 * (Math.max(1.6 * radius, 0.2722 * pull / (1 - left)) - reach);
  }
  if (ends) {
    // The same floor, met by the shortest reach that leaves no place thinner.
    const edge = radius, at2 = (L: number) => 2 * (from ** 3 - radius ** 3) / (radius * (1 - (radius / L) ** 2)) ** 2;
    const thin = (L: number) => { let m = 1; for (let i = 1; i < 200; i++) m = Math.min(m, gathered({ pull: at2(L), reach: L, edge }, L * (i / 200) ** 1.5).dense); return m; };
    let a = 1.05 * radius, b = 40 * from;
    for (let i = 0; i < 24; i++) { const L = Math.sqrt(a * b); if (thin(L) >= left) b = L; else a = L; }
    reach = b; pull = at2(b);
  }
  return { ...(ends ? { edge: radius } : {}), at, pull, reach, mass, radius, column, from, middle: at.map((x, a) => x + first[a]! / sum) as [number, number, number] };
}
