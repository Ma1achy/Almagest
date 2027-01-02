// source: commit f69cebb74
import * as det from '../../../../../core/math/det';
import { groupsPlaced } from '../index';
import { localParents } from '../../subsystems/local-ism';
import { cloudCatalogue, random } from '../../physics/gas/clouds';
import { radialPair } from '../../physics/gas/structure/columns';
import type { AnalyticDiscGas } from '../../physics/gas/field';
import type { NamedCloud } from '../../physics/dust/named-clouds';
import { KAPPA_D } from '../../physics/gas/light/metallicity';
import { verticalAt } from '../../physics/gas/flow/vertical';
import { type GalaxyStructureContext } from '../../subsystems/galaxy-field';
import { evalYoungMidplaneZ } from '../../subsystems/disc/warp';

export const GMC_COUNT = 64;

function localComplexes(gas: AnalyticDiscGas, k: number): NamedCloud[] {
  return localParents(k).map(c => {
    const r = det.hypot(c.centre[0], c.centre[1]) * k;
    const dg = radialPair(gas.tables, r).dg;
    return { ...c, gasMsun: dg ? c.mass * k * k * 1e6 / (KAPPA_D * dg) : 0, rKpc: r };
  });
}

export function namedClouds(gas: AnalyticDiscGas, ctx: GalaxyStructureContext = gas.frame, count = groupsPlaced(ctx.params) ? 0 : GMC_COUNT): NamedCloud[] {
  const t = gas.tables, k = t.kpcPerUnit, seed = ctx.params.seed >>> 0;
  const out: NamedCloud[] = [];
  for (const [i, c] of cloudCatalogue(gas, count, seed, true).entries()) {
    const pair = radialPair(t, c.r);
    if (!pair.dg) continue;
    const s = c.radius / Math.SQRT2 / 1000 / k;
    const rms = verticalAt(t.vertical, c.r).H2.rms / 1000 / k;
    const sz = Math.min(s, .9 * rms), spread = Math.sqrt(Math.max(0, rms * rms - sz * sz));
    const u = Math.max(1e-9, random(seed, i, 11));
    const dz = Math.sqrt(-2 * det.log(u)) * det.cos(2 * Math.PI * random(seed, i, 12)) * spread;
    const x = c.r * det.cos(c.phi) / k, y = c.r * det.sin(c.phi) / k;
    out.push({ centre: [x, y, evalYoungMidplaneZ(ctx, c.r / k, c.phi) + dz],
      mass: KAPPA_D * pair.dg * (1 - t.ep) * c.mass / (1e6 * k * k),
      axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], sigma: [s, s, sz], gasMsun: c.mass, rKpc: c.r, name: `GMC ${i}` });
  }
  if ((ctx.params.localBubble ?? 0) > 0) out.push(...localComplexes(gas, k));
  return out;
}
