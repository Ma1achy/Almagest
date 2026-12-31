import type { Vector3 } from '../../../../../core/math/vec';
import type { Bands } from '../../../../../core/physics/light/emission/bands';
import { radiance } from '../../../../../core/physics/light/planck';
import { packHalf2 } from '../../../../../engine/render/volume/march/half';
import { sumsOf } from '../../../../../engine/simulate/light/visible-bands';
import type { Planet } from '../../../../../makers/land/planet-sites/living/record';
import { ACROSS, DOWN, PHASES, tile, type Columns } from '../columns';
import type { MapWork } from '../jobs/work';
import { KINDS, type KindName } from '../kinds';
import { flatOf, heatOf, kindOf, STEEP } from '../look';

// source: columns.bin, two columns of air without cloud
const CLEARINGS = 2;
// source: e0d9805e3 kinds/planet/giants/store.ts, the uniform of a ball of gas as rows
const HEAD = 11, SPECTRUM = HEAD, HEAT = SPECTRUM + 8, HEATS = 64, LAMPS = HEAT + HEATS;
export const GLOBE_CONSTANTS = [`const GAS_SPECTRUM: u32 = ${SPECTRUM}u;`, `const GAS_HEAT: u32 = ${HEAT}u;`, `const GAS_LAMPS: u32 = ${LAMPS}u;`,
  `const GAS_ACROSS: u32 = ${ACROSS}u;`, `const GAS_DOWN: u32 = ${DOWN}u;`].join('\n');

export interface GlobeLamp { readonly way: Vector3; readonly wideRad?: number; readonly wm2: Vector3 }

export const columnsOf = (kind: KindName) => KINDS[kind].far ? 0 : KINDS[kind].depths.length * KINDS[kind].dyes.length;
const inverseOf = (planet: Planet, radiusM: number) => 1 / (1 - flatOf(planet, radiusM));
export const globeShape = (planet: Planet, radiusM: number) => [radiusM, inverseOf(planet, radiusM), 0, 0] as const;

/** The map from `finest` down, four bytes a texel. The last byte stays under 127, so that no word reads as a number that is none. */
export function globeMap({ levels }: MapWork, finest: number): { data: Float32Array; firsts: number[] } {
  const firsts = levels.map(() => 0);
  let texels = 0;
  for (let l = finest; l < levels.length; l++) { firsts[l] = texels; texels += levels[l]!.layers.reduce((sum, layer) => sum + layer.length / 4, 0); }
  const words = new Uint32Array(Math.ceil(texels / 4) * 4);
  for (let l = finest; l < levels.length; l++) {
    let at = firsts[l]!;
    for (const layer of levels[l]!.layers) for (let i = 0; i < layer.length; i += 4, at++)
      words[at] = (layer[i]! | layer[i + 1]! << 8 | layer[i + 2]! << 16 | Math.round(layer[i + 3]! / 255 * 126) << 24) >>> 0;
  }
  return { data: new Float32Array(words.buffer), firsts };
}

export function globeLight(kind: KindName, all: Columns, channels: readonly (readonly number[])[]): Float32Array {
  if (KINDS[kind].far) return new Float32Array(4);
  const sets = (kind === 'jupiter' ? ['jupiter', 'clearing'] as const : [kind]).map(name => ({ set: all[name]!, count: name === 'clearing' ? all[name]!.dyes : all[name]!.depths * all[name]!.dyes }));
  const count = sets.reduce((sum, set) => sum + set.count, 0), words = new Uint32Array(2 * PHASES.length * count * ACROSS * DOWN);
  let at = 0;
  for (let phase = 0; phase < PHASES.length; phase++) for (const { set, count: own } of sets) for (let column = 0; column < own; column++) {
    const lit = tile(set, channels, phase, column, KINDS[kind].gain);
    for (let i = 0; i < lit.length; i += 3) { words[at++] = packHalf2(lit[i]!, lit[i + 1]!); words[at++] = packHalf2(lit[i + 2]!, 0); }
  }
  return new Float32Array(words.buffer);
}

export function globeRows(planet: Planet, radiusM: number, map: MapWork, finest: number, firsts: readonly number[], bands: Bands, wm2PerNmgy: Vector3, kelvin: number, lamps: readonly GlobeLamp[]): Float32Array {
  const kind = kindOf(planet), K = KINDS[kind], own = columnsOf(kind), out = new Float32Array(4 * (LAMPS + 2 * Math.max(1, lamps.length))), words = new Uint32Array(out.buffer);
  const row = (at: number, ...values: number[]) => out.set(values, 4 * at);
  const [cool, warm] = heatOf(planet), far = K.far, scale = K.airM / radiusM;
  row(0, planet.like ? 0 : planet.seed * .61803398875 % 1, inverseOf(planet, radiusM), 0, lamps.length);
  row(1, map.rows, far ? 1 : K.depths.length - 1, far ? 1 : K.dyes.length - 1, STEEP);
  row(2, 0, map.levels.length, finest, own + (kind === 'jupiter' ? CLEARINGS : 0));
  row(3, ...far ? far.cloud : [0, 0, 0], planet.warmth);
  row(4, ...far ? far.clear : [0, 0, 0], far ? far.own ? 2 : 1 : 0);
  if (far) row(5, far.own?.[0] ?? far.day * planet.warmth, far.own?.[1] ?? far.night * planet.warmth, far.shift * Math.PI / 180, scale);
  else row(5, .8, K.cast, 0, kind === 'jupiter' ? own : 0);
  row(6, cool, warm, Math.max(.55 * Math.sqrt(2 * scale), .012), far ? far.dayClear : 0);
  words.set(firsts, 4 * 7);
  sumsOf(bands, kelvin, () => 1).channels.forEach((channel, c) => channel.forEach((share, l) => { out[4 * (SPECTRUM + l) + c] = share; }));
  for (let i = 0; i < HEATS; i++) for (let c = 0; c < 3; c++) {
    const T = cool + (warm - cool) * i / (HEATS - 1);
    out[4 * (HEAT + i) + c] = Math.max(-80, Math.log(Math.max(wm2PerNmgy[c]! * bands.channels[c]!.reduce((sum, [um, weight]) => sum + weight * radiance(T, um, bands.z), 0), 1e-34)));
  }
  lamps.forEach(({ way, wideRad = 0, wm2 }, i) => { row(LAMPS + 2 * i, ...way, wideRad); row(LAMPS + 2 * i + 1, ...wm2.map(x => x / Math.PI)); });
  return out;
}
