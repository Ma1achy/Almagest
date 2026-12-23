/**
 * How a star-forming cloud gathers its gas. No mass is added: the scene's own gas, mean x dust field, is drawn together
 * round the birthplace. The gas now at y came from x along the same line,
 *   |x|^3 = |y|^3 + A |y|^2 (1 - |y|^2 / L^2)^2,        n'(y) = n(x) |dx/dy|,
 * so every bit of gas keeps its mass, whatever the map holds there, and beyond L nothing moves. Near the birthplace
 * the gas inside r grows as r^2, one surface density at every size, the relation measured in clouds (Larson 1981). The
 * cloud's shape is the map's own: its strands and gaps, drawn in. Detail finer than the map is read at the same moved
 * point; the field is one power law, and a power law squeezed is the same power law, so there is no joint.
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
  /** Farthest another cloud may move a point before it meets this one, pc. */
  pad?: number;
}
/** Least share of its gas a place may be left with: the thinnest is at |y|^2 = 2 L^2 / 3 [A]. */
const LEFT = 0.3;

/** Radius the gas now at r came from, and how much denser it is than there. */
export function gathered(g: { pull: number; reach: number }, r: number): { from: number; dense: number } {
  if (r >= g.reach || g.pull <= 0) return { from: r, dense: 1 };
  const y = Math.max(r, 1e-3), t = (y / g.reach) ** 2;
  return { from: Math.cbrt(y ** 3 + g.pull * y * y * (1 - t) ** 2), dense: 1 + g.pull * (2 * (1 - t) ** 2 - 4 * t * (1 - t)) / (3 * y) };
}
/** Moves a scene point to where its gas came from; multiplies out[3] (density) and out[4] (stretch of lengths). */
export function gatherPoint(g: Gather, p: V3, pcPerUnit: number, out: Float64Array) {
  const d = [p[0] - g.at[0], p[1] - g.at[1], p[2] - g.at[2]] as const, r = Math.hypot(...d) * pcPerUnit;
  if (r >= g.reach || g.pull <= 0) { out.set(p); return; }
  const { from, dense } = gathered(g, r), s = from / Math.max(r, 1e-3);
  for (let a = 0; a < 3; a++) out[a] = g.at[a]! + d[a]! * s;
  out[3]! *= dense; out[4]! *= Math.cbrt(dense);
}

/** The cloud of mass Msun round `at`. n(p, width): the scene's gas (H cm^-3) read at a width in scene units. */
export function gather(at: V3, mass: number, pressure: number, pcPerUnit: number, n: (p: V3, width: number) => number, left = LEFT): Gather {
  const column = boundColumn(pressure), radius = Math.sqrt(mass / Math.PI / column), u = 1 / pcPerUnit;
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
  if (!(from > radius) || mass <= 0) return { at, pull: 0, reach: 0, mass, radius, column, from };
  // The thinnest place keeps 1 - 0.2722 A / L of its gas.
  let reach = 2 * radius, pull = 0;
  for (let i = 0; i < 30; i++) {
    pull = (from ** 3 - radius ** 3) / (radius * (1 - (radius / reach) ** 2)) ** 2;
    reach += 0.6 * (Math.max(1.6 * radius, 0.2722 * pull / (1 - left)) - reach);
  }
  return { at, pull, reach, mass, radius, column, from };
}
