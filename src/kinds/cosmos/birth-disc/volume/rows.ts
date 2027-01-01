import type { Vector3 } from '../../../../core/math/vec';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import type { NamedRows } from '../../../../engine/render/picture/named-rows';
import type { VolumeBlock } from '../../../../engine/render/picture/volume-store';
import { solarTemperatureK } from '../../../../core/physics/constants';
import { radiationUmK } from '../../../../core/physics/light/planck';
import { birthParameter } from '../../../../makers/cosmos/discs/planet-forming-disc';
import { AU } from '../../../../universe/systems/record';
import { waves, white } from '../bands';
import { rimSpec, sand, starSpec } from '../optics';
import { isBirth, laidOf, type Dust } from './dust';
import type { DiscGrid, DiscLight } from './grid';
import { windLight } from './winds';

// source: 4d5b5ba8e~1 src/kinds/young-disc/layer.ts, beyond this wavelength the warmth of the grains is seen
const WARM_FROM_UM = 2.5;
export interface DiscTold {
  readonly birth: Dust;
  readonly axes: readonly number[];
  readonly centre: Vector3;
  readonly bands: Bands;
  readonly grid: DiscGrid & { readonly block: VolumeBlock };
  readonly light?: DiscLight & { readonly block: VolumeBlock };
}

export function discRows({ birth, axes, centre, bands, grid, light }: DiscTold): Pick<NamedRows, 'data' | 'points' | 'light'> {
  const out = new Float32Array(4 * 21), um = waves(bands), laid = laidOf(birth), { r0, rmax } = laid, grains = um.map(laid.grains), visible = laid.grains(.55), step = Math.log(rmax / r0) / grid.shape[0];
  const points = [{ word: 4 * 4 + 3, key: grid.block.key }], row = (at: number, ...values: readonly number[]) => out.set(values, 4 * at);
  for (let k = 0; k < 3; k++) row(k, ...axes.slice(3 * k, 3 * k + 3), centre[k]!);
  row(3, r0, step, laid.reachAu * .999, laid.shortAu);
  row(4, ...grid.shape);
  grains.forEach(([small, medium], c) => { row(5 + c, small[0], small[1], small[2], medium[0]); row(8 + c, medium[1], medium[2], radiationUmK / um[c]!, solarTemperatureK); });
  row(11, ...starSpec(laid.star, um), Number(Math.max(...um) > WARM_FROM_UM));
  row(12, visible[0][0] + visible[0][1], visible[1][0] + visible[1][1], AU, rmax * .999);
  row(13, ...laid.heat);
  row(14, ...light ? [light.shape[0], light.shape[1], light.shape[2]] : [0, 0, 0]);
  row(15, ...white(bands), Math.log(rmax / r0) / (light?.shape[0] ?? 1));
  const winds = isBirth(birth) ? windLight(birth, bands) : undefined;
  if (winds) { row(16, ...winds.oxygen, 1); row(17, ...winds.hydrogen); }
  if (grid.sand && isBirth(birth)) { const sands = um.map(x => sand(x, birthParameter(birth, 'mostmm'))); row(18, ...sands.map(s => s[0]), 1); row(19, ...sands.map(s => s[1])); }
  const { lum, rim } = laid.star;
  if (rim) row(20, ...rimSpec(lum, rim.share, um).map(x => 4 * Math.PI * x), rim.au);
  if (light) points.push({ word: 4 * 14 + 3, key: light.block.key });
  return { data: out, points, light: [15, 16, 17] };
}
