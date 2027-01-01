import type { Vector3 } from '../../../../core/math/vec';
import type { Bands } from '../../../../core/physics/light/emission/bands';
import type { NamedRows } from '../../../../engine/render/picture/named-rows';
import type { VolumeBlock } from '../../../../engine/render/picture/volume-store';
import { solarTemperatureK } from '../../../../core/physics/constants';
import { radiationUmK } from '../../../../core/physics/light/planck';
import { birthParameter, type Birth } from '../../../../makers/cosmos/discs/planet-forming-disc';
import { AU } from '../../../../universe/systems/record';
import { waves, white } from '../bands';
import { optics, starSpec } from '../optics';
import type { DiscGrid, DiscLight } from './grid';
import { reachAu, windLight } from './winds';

// source: 4d5b5ba8e~1 src/kinds/young-disc/layer.ts, beyond this wavelength the warmth of the grains is seen
const WARM_FROM_UM = 2.5;
// source: OURS, a ray takes its short steps as far out as the dust thins by exp(-11), three radii of a disc with the edge of planet-discs-2/volume.py
const ENDS_AT = 11.2;
const SKIN_K = 285, MIDDLE_K = 88, LEAST_K = 11;

export interface DiscTold {
  readonly birth: Birth;
  readonly axes: readonly number[];
  readonly centre: Vector3;
  readonly bands: Bands;
  readonly grid: DiscGrid & { readonly block: VolumeBlock };
  readonly light?: DiscLight & { readonly block: VolumeBlock };
}

export function discRows({ birth, axes, centre, bands, grid, light }: DiscTold): Pick<NamedRows, 'data' | 'points' | 'light'> {
  const out = new Float32Array(4 * 18), um = waves(bands), grains = um.map(optics), visible = optics(.55), step = Math.log(birth.rmax / birth.r0) / grid.shape[0];
  const power = (birth.lum * (1 + birth.rim)) ** .25, points = [{ word: 4 * 4 + 3, key: grid.block.key }];
  const row = (at: number, ...values: readonly number[]) => out.set(values, 4 * at);
  for (let k = 0; k < 3; k++) row(k, ...axes.slice(3 * k, 3 * k + 3), centre[k]!);
  row(3, birth.r0, step, reachAu(birth) * .999, birthParameter(birth, 'rd') * ENDS_AT ** (1 / birthParameter(birth, 'taper')));
  row(4, ...grid.shape);
  grains.forEach(([small, medium], c) => { row(5 + c, small[0], small[1], small[2], medium[0]); row(8 + c, medium[1], medium[2], radiationUmK / um[c]!, solarTemperatureK); });
  row(11, ...starSpec(birth, um), Number(Math.max(...um) > WARM_FROM_UM));
  row(12, visible[0][0] + visible[0][1], visible[1][0] + visible[1][1], AU, birth.rmax * .999);
  row(13, SKIN_K * power, MIDDLE_K * power, LEAST_K, 0);
  row(14, ...light ? [light.shape[0], light.shape[1], light.shape[2]] : [0, 0, 0]);
  row(15, ...white(bands), Math.log(birth.rmax / birth.r0) / (light?.shape[0] ?? 1));
  const winds = windLight(birth, bands);
  if (winds) { row(16, ...winds.oxygen, 1); row(17, ...winds.hydrogen); }
  if (light) points.push({ word: 4 * 14 + 3, key: light.block.key });
  return { data: out, points, light: [15, 16, 17] };
}
