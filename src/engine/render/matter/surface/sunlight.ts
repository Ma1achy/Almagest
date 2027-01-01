import type { Vector3 } from '../../../../core/math/vec';
import type { SolidStage } from '../../ground/stages';
import { NONE, type MaterialRow } from '../../../../core/physics/matter/types';
import type { Daylight } from '../../../../makers/shared/light/sources/daylight';
import type { SoilBatch } from '../../frame/soil';
import type { FlatFrame } from '../../frame/hosts';
import type { SurfacePass } from './picture.gpu';

export interface LitGround {
  batch: SoilBatch;
  solids?: ReadonlyMap<number, SolidStage>;
  index: number;
  rows: readonly (MaterialRow | null)[];
  age: number;
  sky: Daylight;
  toBall?: Vector3;
}

// source: six vec4s per body, two per stellar disc, two per air sample, one for total vertical scattering and one per occulting sphere in sunlight.wgsl
export function packSunlight(groups: LitGround[], batches: number, surface: Pick<SurfacePass, 'exposure' | 'meter'>, material: NonNullable<FlatFrame['material']>) {
  let size = 24 * batches, brightest = 0;
  for (const { sky } of groups) {
    size += sky.lamps.reduce((sum, lamp) => sum + 8 + lamp.air.length, 0) + 4 * sky.occluders.length;
    for (let c = 0; c < 3; c++) brightest = Math.max(brightest, sky.lamps.reduce((sum, l) => sum + l.fluxNmgy[c]!, 0));
  }
  surface.meter?.(brightest);
  const data = new Float32Array(size), words = new Uint32Array(data.buffer);
  let next = 24 * batches;
  for (const { batch, index, rows, age, sky, toBall = [1, 1, 1] } of groups) {
    const at = index * 24;
    data.set([sky.radiusM, sky.scaleM, age, surface.exposure], at);
    words.set([next / 4, sky.occluders.length, sky.lamps.length, sky.angles], at + 4);
    words.fill(NONE, at + 8, at + 18);
    rows.forEach((recipe, i) => {
      if (recipe) words[at + 8 + (i < batch.names.length ? i : 8 + i - batch.names.length)] = material(recipe);
    });
    words[at + 18] = batch.frame;
    words[at + 19] = batch.names.length;
    data.set(toBall, at + 20);
    for (const sphere of sky.occluders) {
      data.set([...sphere.positionM, sphere.radiusM], next);
      next += 4;
    }
    for (const { disc, fluxNmgy, air } of sky.lamps) {
      data.set([...disc.positionM, disc.radiusM, ...fluxNmgy], next);
      words[next + 7] = sky.occluders.findIndex(o => o.id === disc.id);
      data.set(air, next + 8);
      next += air.length + 8;
    }
  }
  return data;
}
