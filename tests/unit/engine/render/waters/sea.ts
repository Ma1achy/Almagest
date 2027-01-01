import froth from '../../../../../src/engine/render/waters/foam/froth.wgsl?raw';
import lattice from '../../../../../src/core/random/lattice.wgsl?raw';
import { besideFace } from '../../../../../src/engine/render/waters/surface/chart';
import { drive } from '../../../../../src/engine/render/waters/surface/drive';
import { seaWords } from '../../../../../src/engine/render/waters/part';
import waves from '../../../../../src/engine/render/waters/surface/waves.wgsl?raw';
import { faceOf } from '../../../../../src/core/math/geometry/cube';
import { mix, unit, type Vector3 } from '../../../../../src/core/math/vec';
import tileRows from '../../../../../src/engine/render/waters/surface/tiles/rows.wgsl?raw';
import { octaveTiles } from '../../../../../src/makers/land/sea/octaves';
import { openWaters, type WatersWorld } from '../../../../../src/makers/land/waters/face';
import type { Moment } from '../../../../../src/universe/time/clock';
import { drawNative } from '../../../helpers/native';
import { valueOf } from '../../../names/value';

export const radiusM = 6.371e6;

export const seaWorld = (windMS: number, more: Partial<WatersWorld> = {}) => valueOf(openWaters({
  seed: 23, radiusM, gravityMS2: 9.8, ageGyr: 4.5, dayS: 86400, tiltRad: 0, waterShare: 0.7,
  warmthK: 288, pressurePa: 101325, airMolarMassKgMol: 0.029, bedHeightM: () => -200,
  climateAt: () => ({ warmthK: 288, windEastMS: windMS, windNorthMS: 0, rainMYr: 1, currentWarmingK: 0, inlandShare: 0 }), ...more,
}));

export function smallSea(windMS: number, corners: readonly Vector3[], ballM: number, at: Moment = 0n) {
  const { wave } = valueOf(seaWorld(windMS).at({ dir: [0, 0, 1], footprintM: 800 }, at)), { face } = faceOf(unit(corners[0]!));
  const drives = corners.map(corner => drive(wave, corner, ballM, face, besideFace(face, unit(corners[0]!))));
  return { drives, tiles: octaveTiles({ gravityMS2: 9.8, tensionM3S2: 7.3e-5 }, drives.reduce((all, d) => all | d.octaves, 0), at).rows };
}

export interface Triangle { readonly face: number; readonly corners: readonly [Vector3, Vector3, Vector3] }

export function seaTables(world: ReturnType<typeof seaWorld>, triangles: readonly Triangle[], at: Moment) {
  let octaves = 0;
  const middle = unit(triangles[0]!.corners[0]), beside = besideFace(triangles[0]!.face, middle);
  const drives = triangles.flatMap(({ face, corners }) => corners.map(corner => {
    const { wave } = valueOf(world.at({ dir: unit(corner), footprintM: 800 }, at));
    const driven = drive(wave, corner, radiusM, face, face === triangles[0]!.face ? beside : triangles[0]!.face);
    octaves |= driven.octaves;
    return driven;
  }));
  const { liquid, gravityMS2 } = valueOf(world.at({ dir: middle, footprintM: 800 }, at)).wave.windSea.shape.state;
  return { drives, rows: new Float32Array(drives.flatMap(d => d.rows).flat()), tiles: octaveTiles({ gravityMS2, tensionM3S2: liquid.tensionOverDensityM3S2 }, octaves, at).rows };
}

export const seaCode = (body: string) => `${lattice}
@group(0) @binding(0) var<storage, read> tables: array<vec4f>;
@group(0) @binding(1) var<storage, read> tiles: array<vec4f>;
@group(0) @binding(2) var<storage, read> spots: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> answer: array<vec4f>;
fn sea_row(row: u32) -> vec4f { return tables[row]; }
fn wave_row(row: u32) -> vec4f { return tiles[row]; }
${seaWords('1')}
${waves}
${tileRows}
${froth}
${body}`;

export function readSea(made: ReturnType<typeof seaTables>, spots: readonly (readonly [triangle: number, u: number, v: number, footM: number])[], asks = 'WAVE_SLOPES | WAVE_HEIGHTS | WAVE_FINE', carriedM: readonly [along: number, across: number] = [0, 0]) {
  const code = seaCode(`@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let i = id.y * 512u + id.x;
  if (i >= ${spots.length}u) { return; }
  let s = spots[i];
  let first = u32(s.x) * 3u * ${made.drives[0]!.rows.length}u;
  sea_place(0u, vec3u(first, first + ${made.drives[0]!.rows.length}u, first + 2u * ${made.drives[0]!.rows.length}u), vec3f(1.0 - s.y - s.z, s.y, s.z), vec2f(0.0));
  let sea = sea_read(0u, vec2f(${carriedM.map(x => x.toFixed(6)).join(', ')}), water_round_foot(s.w), ${asks});
  let slope = seaPlaces[0].along * sea.slope.x + seaPlaces[0].across * sea.slope.y;
  answer[2u * i] = vec4f(slope, sea.spread);
  answer[2u * i + 1u] = vec4f(sea.heightM, sea.fold, sea.leanM);
}`);
  const out = drawNative(code, [made.rows, made.tiles, new Float32Array(spots.flat()), new Float32Array(8 * spots.length)], [512, Math.ceil(spots.length / 512)], 2);
  return spots.map((_, i) => ({ slope: [...out.slice(8 * i, 8 * i + 3)] as unknown as Vector3, spread: out[8 * i + 3]!, heightM: out[8 * i + 4]!, fold: out[8 * i + 5]! }));
}

export const triangleAt = (middle: Vector3, sizeM: number, ways: readonly [Vector3, Vector3]): Triangle => {
  const at = (a: number, b: number): Vector3 => unit(middle.map((x, i) => x + (a * ways[0][i]! + b * ways[1][i]!) * sizeM / radiusM) as Vector3).map(x => x * radiusM) as unknown as Vector3;
  return { face: faceOf(middle).face, corners: [at(-1, -1), at(1, -1), at(-1, 1)] };
};
export const inside = ([a, b, c]: Triangle['corners'], u: number, v: number): Vector3 => mix(mix(a, b, u), c, v);
