import * as det from '../../../../../core/math/det';
import { boltzmannJK, parsecM, solarMassKg } from '../../../../../core/physics/constants';
import type { Parsecs, SolarMasses, SolarMassesPerPc2 } from '../../laws/types';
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
import { G } from '../../../../../core/physics/dynamics/units';
import { MSUN_PC3_PER_H } from '../nebular/regions/front';

type V3 = readonly [number, number, number];
// source: P/k in K cm⁻³ converted to solar masses pc⁻³ (km/s)² and divided by G in pc (km/s)² per solar mass.
const P_OVER_G = boltzmannJK * 1e6 * (det.whole(parsecM, 3)) / solarMassKg / 1e6 / (G * 1000);
export const boundColumn = (pressure: number) => Math.sqrt(20 / (3 * Math.PI) * pressure * P_OVER_G);
// source: arXiv 2403.19746 (M31); Miville-Deschenes+2017 Table 2 (MW)
const COLUMN_LN = 0.28 * Math.LN10;
export const birthColumn = (pressure: number, z: number) => boundColumn(pressure) * det.exp(COLUMN_LN * z + 0.75 * (COLUMN_LN * COLUMN_LN));
// source: Spherical cloud with density proportional to 1/r.
export const columnDensity = (column: number, r: number) => 3 * column / (4 * r) / MSUN_PC3_PER_H;

export interface Gather {
  at: V3; pull: Parsecs; reach: Parsecs;
  mass: SolarMasses; radius: Parsecs; column: SolarMassesPerPc2; from: Parsecs;
  pad?: Parsecs;
}
export function gathered(g: { pull: number; reach: number }, r: number): { from: number; dense: number } {
  if (r >= g.reach || g.pull <= 0) return { from: r, dense: 1 };
  const y = Math.max(r, 1e-3), left = 1 - det.whole((y / g.reach), 3), q = det.whole((4 * g.pull * y * y / det.whole(g.reach, 3)), 4), a = g.pull / det.pow((1 + q), 0.25);
  return { from: det.cbrt(det.whole(y, 3) + a * y * y * left * left), dense: 1 + a * left * (2 * left / (1 + q) - 6 * (1 - left)) / (3 * y) };
}
export const gatherEffect = (g: Gather, r: number) => { const y = Math.max(r, 0.02 * g.reach); return det.whole((gathered(g, y).from / y), 3) - 1; };
// source: ESTIMATE, matches gamer_resolve half-point
const INNER = 0.375;
export function gatherPoint(g: Gather, p: V3, pcPerUnit: number, out: Float64Array) {
  const d = [p[0] - g.at[0], p[1] - g.at[1], p[2] - g.at[2]] as const, r = det.hypot(...d) * pcPerUnit;
  if (r >= g.reach || g.pull <= 0) { out.set(p); return; }
  const { from, dense } = gathered(g, r), s = from / Math.max(r, 1e-3);
  for (let a = 0; a < 3; a++) out[a] = g.at[a]! + d[a]! * s;
  out[3]! *= dense; out[4]! *= det.cbrt(dense);
  out[5]! += det.whole((det.whole((1 - det.whole((r / g.reach), 3)), 2) / (INNER * Math.max(r, 1e-3)) * pcPerUnit), 2);
}
export function drawnGas(clouds: readonly Gather[], p: V3, pcPerUnit: number) {
  const o = new Float64Array([...p, 1, 1, 0]);
  for (const g of clouds) gatherPoint(g, [o[0]!, o[1]!, o[2]!], pcPerUnit, o);
  return { from: [o[0]!, o[1]!, o[2]!] as [number, number, number], dense: o[3]!, drawn: { at: p, inner: o[5]! > 0 ? 1 / Math.sqrt(o[5]!) : 0, stretch: o[4]! } };
}

// source: Urquhart+2014 sec. 5.2 (Msun/pc^2)
export const clumpColumn = (mass: number) => mass / Math.PI / det.pow((mass / 2630), (2 / 1.67));
export function gather(at: V3, mass: number, column: number, pcPerUnit: number, n: (p: V3, width: number) => number, share = 1, hand: 1 | -1 = 1): Gather {
  const radius = Math.sqrt(mass / Math.PI / column), u = 1 / pcPerUnit;
  const K = 24, N = 48, far = 6 * radius;
  let sum = 0, from = far;
  for (let k = 0; k < K; k++) {
    const r0 = far * k / K, r1 = far * (k + 1) / K, r = (r0 + r1) / 2;
    let m = 0;
    for (let i = 0; i < N; i++) {
      const z = 1 - (2 * i + 1) / N, a = 2.39996323 * i + k, s = Math.sqrt(1 - z * z) * r * u;
      m += n([at[0] + s * det.cos(a), at[1] + hand * s * det.sin(a), at[2] + z * r * u], far / K * u);
    }
    const add = m / N * 4 / 3 * Math.PI * (det.whole(r1, 3) - det.whole(r0, 3)) * MSUN_PC3_PER_H;
    if (sum + add >= mass) { from = det.cbrt(det.whole(r0, 3) + (mass - sum) / add * (det.whole(r1, 3) - det.whole(r0, 3))); break; }
    sum += add;
  }
  if (!(from > radius) || mass <= 0 || share <= 0) return { at, pull: 0, reach: 0, mass, radius, column, from };
  from = det.cbrt(det.whole(radius, 3) + share * (det.whole(from, 3) - det.whole(radius, 3)));
  const c = (det.whole((from / radius), 3) - 1) * det.pow2(0.25) + 0.5, a = (c + Math.sqrt(c * c - 0.25)) / 2, pull = a * radius, reach = radius * det.cbrt(4 * a);
  return { at, pull, reach, mass, radius, column, from };
}
