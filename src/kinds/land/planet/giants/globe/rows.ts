import { clamp, type Vector3 } from '../../../../../core/math/vec';
import type { Bands } from '../../../../../core/physics/light/emission/bands';
import { radiance } from '../../../../../core/physics/light/planck';
import type { NamedRows } from '../../../../../engine/render/picture/named-rows';
import { packHalf2 } from '../../../../../engine/render/volume/march/half';
import { sumsOf } from '../../../../../engine/simulate/light/visible-bands';
import type { Planet } from '../../../../../makers/land/planet-sites/living/record';
import { ACROSS, DOWN, PHASES, tile, type Columns } from '../columns';
import type { MapWork, PieceWork } from '../jobs/work';
import { KINDS, type KindName } from '../kinds';
import { auroraOf, flashList, flashOf } from '../night';
import { flatOf, heatOf, kindOf, STEEP } from '../look';

// source: columns.bin, two columns of air without cloud
const CLEARINGS = 2;
// source: e0d9805e3 kinds/planet/giants/store.ts, the uniform of a ball of gas as rows
const GLOWS = 10, AIR = 12, HEAD = 13, SPECTRUM = HEAD, HEAT = SPECTRUM + 8, HEATS = 64, LAMPS = HEAT + HEATS;
export const GLOBE_CONSTANTS = [`const GAS_SPECTRUM: u32 = ${SPECTRUM}u;`, `const GAS_HEAT: u32 = ${HEAT}u;`, `const GAS_LAMPS: u32 = ${LAMPS}u;`, `const GAS_GLOWS: u32 = ${GLOWS}u;`, `const GAS_AIR: u32 = ${AIR}u;`,
  `const GAS_ACROSS: u32 = ${ACROSS}u;`, `const GAS_DOWN: u32 = ${DOWN}u;`].join('\n');

export interface GlobeLamp { readonly way: Vector3; readonly wideRad?: number; readonly wm2: Vector3 }

export const columnsOf = (kind: KindName) => KINDS[kind].far ? 0 : KINDS[kind].depths.length * KINDS[kind].dyes.length;
const lightColumnsOf = (kind: KindName) => columnsOf(kind) + (kind === 'jupiter' ? CLEARINGS : 0);
const flashesAt = (kind: KindName) => Math.ceil(PHASES.length * lightColumnsOf(kind) * ACROSS * DOWN / 2);
export const turnShareOf = (planet: Planet) => planet.like ? 0 : planet.seed * .61803398875 % 1;
const inverseOf = (planet: Planet, radiusM: number) => 1 / (1 - flatOf(planet, radiusM));
const packed = (from: Uint8Array, i: number) => (from[i]! | from[i + 1]! << 8 | from[i + 2]! << 16 | Math.round(from[i + 3]! / 255 * 126) << 24) >>> 0;
export const globeShape = (planet: Planet, radiusM: number) => [radiusM, inverseOf(planet, radiusM), 0, KINDS[kindOf(planet)].airM / radiusM] as const;

/** The map from `finest` down, four bytes a texel. The last byte stays under 127, so that no word reads as a number that is none. */
export function globeMap({ levels }: MapWork, finest: number): { data: Float32Array; firsts: number[] } {
  const firsts = levels.map(() => 0);
  let texels = 0;
  for (let l = finest; l < levels.length; l++) { firsts[l] = texels; texels += levels[l]!.layers.reduce((sum, layer) => sum + layer.length / 4, 0); }
  const words = new Uint32Array(Math.ceil(texels / 4) * 4);
  for (let l = finest; l < levels.length; l++) {
    let at = firsts[l]!;
    for (const layer of levels[l]!.layers) for (let i = 0; i < layer.length; i += 4, at++)
      words[at] = packed(layer, i);
  }
  return { data: new Float32Array(words.buffer), firsts };
}

// source: ./globe.wgsl, two rows before those of the rings: where each storm piece lies, one more than its first row
export const PIECES_HELD = 4, NEAR_ROWS = 2;
export function nearRows(address: string, pieces: readonly string[], ring?: NamedRows): NamedRows {
  const data = new Float32Array(4 * NEAR_ROWS + (ring?.data.length ?? 0));
  data.set([pieces.length, ring ? 1 : 0]);
  if (ring) data.set(ring.data, 4 * NEAR_ROWS);
  return { key: address + '/near', revision: ring?.revision ?? 0, data, light: ring?.light.map(row => row + NEAR_ROWS) ?? [],
    points: [...pieces.map((key, i) => ({ word: 4 + i, key })), ...ring?.points.map(({ word, key }) => ({ word: word + 4 * NEAR_ROWS, key })) ?? []] };
}

export function pieceRows({ head, levels }: PieceWork, finest: number): Float32Array {
  // source: e0d9805e3 kinds/planet/living/shaders/giant.wgsl, shadows soft over 4 km
  const { nx, ny, km, low, high, radiusKm, axes } = head, SOFT_KM = 4, HEAD_ROWS = 8, firsts: number[] = [];
  let rows = HEAD_ROWS;
  levels.forEach(({ data }, l) => { firsts.push(l < finest ? 0 : rows); if (l >= finest) rows += Math.ceil(data.length / 16); });
  const out = new Float32Array(4 * rows), words = new Uint32Array(out.buffer);
  out.set([axes[3]!, axes[4]!, axes[5]!, nx * km / radiusKm, axes[6]!, axes[7]!, axes[8]!, ny * km / radiusKm,
    low / radiusKm, (high - low) / radiusKm, km / radiusKm, levels.length, nx, ny, finest, SOFT_KM / radiusKm]);
  words.set(firsts, 16);
  levels.forEach(({ data }, l) => {
    if (l < finest) return;
    for (let i = 0, at = 4 * firsts[l]!; i < data.length; i += 4, at++) words[at] = packed(data, i);
  });
  return out;
}

export function globeLight(kind: KindName, all: Columns, channels: readonly (readonly number[])[]): Float32Array {
  if (KINDS[kind].far) return new Float32Array(4);
  const sets = (kind === 'jupiter' ? ['jupiter', 'clearing'] as const : [kind]).map(name => ({ set: all[name]!, count: name === 'clearing' ? all[name]!.dyes : all[name]!.depths * all[name]!.dyes }));
  const flashes = kind === 'jupiter' ? flashList() : new Float32Array(0), end = 4 * flashesAt(kind);
  const words = new Uint32Array(end + 4 * Math.ceil(flashes.length / 4));
  let at = 0;
  for (let phase = 0; phase < PHASES.length; phase++) for (const { set, count: own } of sets) for (let column = 0; column < own; column++) {
    const lit = tile(set, channels, phase, column, KINDS[kind].gain);
    for (let i = 0; i < lit.length; i += 3) { words[at++] = packHalf2(lit[i]!, lit[i + 1]!); words[at++] = packHalf2(lit[i + 2]!, 0); }
  }
  const out = new Float32Array(words.buffer);
  out.set(flashes, end);
  return out;
}

export function globeRows(planet: Planet, radiusM: number, map: MapWork, finest: number, firsts: readonly number[], bands: Bands, kelvin: number, lamps: readonly GlobeLamp[]): Pick<NamedRows, 'data' | 'points' | 'light' | 'logLight'> {
  const kind = kindOf(planet), K = KINDS[kind], own = columnsOf(kind), out = new Float32Array(4 * (LAMPS + 2 * Math.max(1, lamps.length))), words = new Uint32Array(out.buffer);
  const row = (at: number, ...values: number[]) => out.set(values, 4 * at);
  const [cool, warm] = heatOf(planet), far = K.far, scale = K.airM / radiusM;
  row(0, turnShareOf(planet), inverseOf(planet, radiusM), 0, lamps.length);
  row(1, map.rows, far ? 1 : K.depths.length - 1, far ? 1 : K.dyes.length - 1, STEEP);
  row(2, 0, map.levels.length, finest, own + (kind === 'jupiter' ? CLEARINGS : 0));
  row(3, ...far ? far.cloud : [0, 0, 0], planet.warmth);
  row(4, ...far ? far.clear : [0, 0, 0], far ? far.own ? 2 : 1 : 0);
  if (far) row(5, far.own?.[0] ?? far.day * planet.warmth, far.own?.[1] ?? far.night * planet.warmth, far.shift * Math.PI / 180, scale);
  else row(5, .8, K.cast, 0, kind === 'jupiter' ? own : 0);
  row(6, cool, warm, Math.max(.55 * Math.sqrt(2 * scale), .012), far ? far.dayClear : 0);
  // source: near.py `view` of cloud/planet-giants, light of the air by wavelength; beyond.py for the clear gas of the others
  const clear = (um: number) => far ? far.clear[0] + (um < .55 ? (far.clear[1] - far.clear[0]) * clamp((um - .4) / .15, 0, 1) : far.clear[1] - far.clear[0] + (far.clear[2] - far.clear[1]) * clamp((um - .55) / .15, 0, 1)) : (.55 / um) ** 2.5;
  row(AIR, ...bands.channels.map(channel => {
    const lit = channel.map(([um, weight]) => weight * radiance(kelvin, um, bands.z)), all = lit.reduce((a, b) => a + b, 0);
    return all ? channel.reduce((sum, [um], i) => sum + lit[i]! * clear(um), 0) / all : 0;
  }));
  if (kind === 'jupiter') {
    row(GLOWS, ...auroraOf(bands));
    row(GLOWS + 1, ...flashOf(bands), flashesAt(kind));
  }
  words.set(firsts, 4 * 7);
  sumsOf(bands, kelvin, () => 1).channels.forEach((channel, c) => channel.forEach((share, l) => { out[4 * (SPECTRUM + l) + c] = share; }));
  for (let i = 0; i < HEATS; i++) for (let c = 0; c < 3; c++) {
    const T = cool + (warm - cool) * i / (HEATS - 1);
    out[4 * (HEAT + i) + c] = Math.max(-80, Math.log(Math.max(bands.channels[c]!.reduce((sum, [um, weight]) => sum + weight * radiance(T, um, bands.z), 0), 1e-34)));
  }
  lamps.forEach(({ way, wideRad = 0, wm2 }, i) => { row(LAMPS + 2 * i, ...way, wideRad); row(LAMPS + 2 * i + 1, ...wm2.map(x => x / Math.PI)); });
  return { data: out, points: [], light: [GLOWS, GLOWS + 1, ...lamps.map((_, i) => LAMPS + 2 * i + 1)], logLight: [HEAT, HEATS] };
}
