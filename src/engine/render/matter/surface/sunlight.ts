import type { SolidStage } from '../../ground/stages';
import { interpolateAt } from '../../../../core/physics/light/emission/bands';
import { SUBSTANCES } from '../../../../core/physics/matter/substances/index';
import { PAINT_UM } from '../../../../core/physics/matter/substances/paint';
import { NONE, type MaterialRow } from '../../../../core/physics/matter/types';
import type { Swell } from '../../../../makers/land/planet-sites/land/ground/datum-radius';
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
  sky: Daylight & { readonly swell?: Swell };
}

// source: soils.ts, what grows or lies on a ground, and the soil that holds it
const COVERS = ['leaves', 'snow'], HOLDS = 'stained soil';
function coverOnGround({ names, bare = 0 }: SoilBatch) {
  const under = names.indexOf(HOLDS), mask = COVERS.reduce((sum, name) => sum | (names.includes(name) ? 1 << names.indexOf(name) : 0), 0);
  return under < 0 ? 0 : (under | mask << 8 | Math.round(255 * bare) << 16) >>> 0;
}

// source: page/tone.ts, the light of a soil as the tone of its page counts it, over that of the brightest beside it
const lights = new WeakMap<MaterialRow, number>();
function lightOf(row: MaterialRow): number {
  let light = lights.get(row);
  if (light === undefined) lights.set(row, light = row.sub.reduce((sum, id, k) => id === NONE || !row.share[k] ? sum : sum + row.share[k]! * PAINT_UM.reduce((all, um) => all + interpolateAt(SUBSTANCES[id]!.um, SUBSTANCES[id]!.sent, um), 0), 0));
  return light;
}
function soilLights(rows: LitGround['rows'], count: number): readonly [number, number] {
  const each = Array.from({ length: 8 }, (_, i) => { const row = i < count ? rows[i] : undefined; return row ? lightOf(row) : 0; }), most = Math.max(...each, 1e-9);
  const word = (from: number) => each.slice(from, from + 4).reduce((sum, light, k) => (sum | Math.round(255 * light / most) << 8 * k) >>> 0, 0);
  return [word(0), word(4)];
}

export const BODY_WORDS = 28;
// source: seven vec4s per body, two per stellar disc, two per air sample, one for total vertical scattering and two per occulting body in sunlight.wgsl
export function packSunlight(groups: LitGround[], batches: number, surface: Pick<SurfacePass, 'exposure' | 'meter'>, material: NonNullable<FlatFrame['material']>) {
  let size = BODY_WORDS * batches, brightest = 0;
  for (const { sky } of groups) {
    size += sky.lamps.reduce((sum, lamp) => sum + 8 + lamp.air.length, 0) + 8 * sky.occluders.length;
    for (let c = 0; c < 3; c++) brightest = Math.max(brightest, sky.lamps.reduce((sum, l) => sum + l.fluxNmgy[c]!, 0));
  }
  surface.meter?.(brightest);
  const data = new Float32Array(size), words = new Uint32Array(data.buffer);
  let next = BODY_WORDS * batches;
  for (const { batch, index, rows, age, sky } of groups) {
    const at = index * BODY_WORDS;
    data.set([sky.radiusM, sky.scaleM, age, surface.exposure], at);
    words.set([next / 4, sky.occluders.length, sky.lamps.length, sky.angles], at + 4);
    words.fill(NONE, at + 8, at + 18);
    rows.forEach((recipe, i) => {
      if (recipe) words[at + 8 + (i < batch.names.length ? i : 8 + i - batch.names.length)] = material(recipe);
    });
    words[at + 18] = batch.frame;
    words[at + 19] = coverOnGround(batch);
    const [x, y, z, ...shear] = sky.swell ?? [0, 0, 0, 0, 0, 0];
    data.set([x, y, z, 0, ...shear], at + 20);
    [words[at + 23], words[at + 27]] = soilLights(rows, batch.names.length);
    for (const sphere of sky.occluders) {
      data.set([...sphere.positionM, sphere.radiusM, ...sphere.stretch ?? [0, 0, 0]], next);
      next += 8;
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
