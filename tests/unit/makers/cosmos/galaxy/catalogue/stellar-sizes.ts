import { DEG, type MeasuredGalaxy } from '../../../../../../src/makers/cosmos/galaxy/catalogue/real-galaxies';
import { evalDiscWarpZ } from '../../../../../../src/makers/cosmos/galaxy/subsystems/disc/warp';
import type { StellarComponentModel } from '../../../../../../src/makers/cosmos/galaxy/scene/stellar/places';
import { componentSamples } from '../scene/stellar/samples';

export function projectedBulgeHalfLightKpc(model: StellarComponentModel, galaxy: MeasuredGalaxy) {
  const inclination = galaxy.inclinationDeg * DEG;
  const radii = componentSamples(model, 'bulge', 16384)
    .map(({ x, y, z }) => Math.hypot(x, y * Math.cos(inclination) + z * Math.sin(inclination)))
    .sort((a, b) => a - b);
  return radii[radii.length >> 1]! * model.ctx.units.kpcPerUnit;
}

export function thinDiscHeightKpc(model: StellarComponentModel, outerKpc: number) {
  const kpc = model.ctx.units.kpcPerUnit;
  const points = componentSamples({ ...model, thickLight: 0 }, 'disc', 16384);
  let total = 0, count = 0;
  for (const { x, y, z } of points) {
    const radius = Math.hypot(x, y);
    if (radius * kpc > outerKpc) continue;
    total += Math.abs(z - evalDiscWarpZ(model.ctx, radius, Math.atan2(y, x))) * kpc;
    count++;
  }
  return total / count;
}

export function discScaleInAnnulusKpc(model: StellarComponentModel, innerKpc: number, outerKpc: number) {
  const bins = new Float64Array(16);
  const stepKpc = (outerKpc - innerKpc) / bins.length;
  const kpc = model.ctx.units.kpcPerUnit;
  for (const { x, y } of componentSamples(model, 'disc', 32768)) {
    const bin = Math.floor((Math.hypot(x, y) * kpc - innerKpc) / stepKpc);
    if (bin >= 0 && bin < bins.length) bins[bin]!++;
  }
  let covariance = 0, variance = 0;
  for (const [i, light] of bins.entries()) {
    const radiusKpc = innerKpc + (i + .5) * stepKpc;
    const offsetKpc = radiusKpc - (innerKpc + outerKpc) / 2;
    // source: Freeman 1970, exponential surface brightness. Annular area is proportional to R for equal widths.
    covariance += offsetKpc * Math.log(light / radiusKpc);
    variance += offsetKpc ** 2;
  }
  return -variance / covariance;
}
