/** The named clouds of the accepted look, as in f69cebb74: the galaxy's 64 largest molecular clouds one by one, and the measured complexes near the
 * Sun. Today's (makers/galaxy/physics/dust/named-clouds.ts) leave the 64 to the dust field, where they are its peaks. */
import { groupsPlaced } from '../index';
import { localParents } from '../../subsystems/local-ism';
import { cloudCatalogue, random } from './clouds';
import { radialPair } from './field';
import type { AnalyticDiscGas } from '../../physics/gas/field';
import type { NamedCloud } from '../../physics/dust/named-clouds';
import { KAPPA_D } from '../../physics/gas/light/metallicity';
import { verticalAt } from '../../physics/gas/flow/vertical';
import { evalYoungMidplaneZ, type GalaxyStructureContext } from '../../subsystems/galaxy-field';

/** GMCs placed per galaxy: the most massive ranks of the catalogue. None where the groups are placed: seen whole, a galaxy had 64 brown spots.
 * Their dust stays in the gas map, whose noise has clouds there. */
export const GMC_COUNT = 64;

function localComplexes(gas: AnalyticDiscGas, k: number): NamedCloud[] {
  return localParents(k).map(c => {
    const r = Math.hypot(c.centre[0], c.centre[1]) * k;
    const dg = radialPair(gas.tables, r).dg;
    return { ...c, gasMsun: dg ? c.mass * k * k * 1e6 / (KAPPA_D * dg) : 0, rKpc: r };
  });
}

/** The galaxy's named clouds (scene units). */
export function namedClouds(gas: AnalyticDiscGas, ctx: GalaxyStructureContext = gas.frame, count = groupsPlaced(ctx.params) ? 0 : GMC_COUNT): NamedCloud[] {
  const t = gas.tables, k = t.kpcPerUnit, seed = ctx.params.seed >>> 0;
  const out: NamedCloud[] = [];
  for (const [i, c] of cloudCatalogue(gas, count, seed).entries()) {
    const pair = radialPair(t, c.r);
    if (!pair.dg) continue;
    // Gaussian of the same mean column as the cloud's disc: 2 pi s^2 = pi R^2.
    const s = c.radius / Math.SQRT2 / 1000 / k;
    // The molecular layer flattens the largest clouds: at most 0.9 of its rms
    // thick (gas-dust.ts H2 sheets), the rest of the layer's variance as
    // centroid scatter about the corrugated mid-plane.
    const rms = verticalAt(t.vertical, c.r).H2.rms / 1000 / k;
    const sz = Math.min(s, .9 * rms), spread = Math.sqrt(Math.max(0, rms * rms - sz * sz));
    const u = Math.max(1e-9, random(seed, i, 11));
    const dz = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * random(seed, i, 12)) * spread;
    const x = c.r * Math.cos(c.phi) / k, y = c.r * Math.sin(c.phi) / k;
    out.push({ centre: [x, y, evalYoungMidplaneZ(ctx, c.r / k, c.phi) + dz],
      mass: KAPPA_D * pair.dg * (1 - t.ep) * c.mass / (1e6 * k * k),
      axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], sigma: [s, s, sz], gasMsun: c.mass, rKpc: c.r, name: `GMC ${i}` });
  }
  if ((ctx.params.localBubble ?? 0) > 0) out.push(...localComplexes(gas, k));
  return out;
}
