import { expect, it } from 'vitest';
import { add, cross, dot, scale, sub, unit } from '../../../../../src/core/math/vec';
import { CELLS, direction } from '../../../../../src/core/math/geometry/cube';
import { universeFrame, type Vec3 } from '../../../../../src/core/physics/frames/coordinates';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { gatherSoil } from '../../../../../src/engine/render/frame/soil';
import { pageEntry, reliefCover } from '../../../../../src/engine/render/ground/shader';
import sky from '../../../../../src/engine/render/ground/sky.wgsl?raw';
import { reachableShader } from '../../../../../src/engine/render/matter/surface/reachable';
import sample from '../../../../../src/engine/render/matter/surface/sample.wgsl?raw';
import { surfaceVertexCode } from '../../../../../src/engine/render/matter/surface/shader';
import { ACROSS, BORDER, GROUND_SIDE, soilRows } from '../../../../../src/engine/render/matter/surface/soil';
import { placeKey, placeParts } from '../../../../../src/universe/address/place-key';
import { able, drawNative } from '../../../helpers/native';

// source: the Moon, IAU 2015
const R = 1737400, SIDE = GROUND_SIDE + 1, EACH = 24;
const vertex = surfaceVertexCode().replace('override raised: f32 = 0.0', 'const raised: f32 = 1.0').replace('override nearM: f32', 'const nearM: f32 = 0.001').replace(/override fixedPins[^;]*;/, '').replace(/@vertex /g, '').replace(/@builtin\((?:vertex|instance)_index\) /g, '');
const inBasis = sample.split('\n').find(line => line.startsWith('fn inBasis('))!;

interface Place { readonly s: number; readonly t: number; readonly sun: Vec3 }
const wayAt = (s: number, t: number) => direction(0, 2 * s - 1, 2 * t - 1);
const sunTo = (up: Vec3, along: Vec3, sine: number) => add(scale(up, sine), scale(along, Math.sqrt(1 - sine ** 2)));
/** What the light pass says of places on the first face, drawn by its facets alone: whether the sun reaches each, and how far its facet is turned to the sun. */
function sunOnFacets(highM: (corner: number) => number, places: readonly Place[]) {
  const scene = new FlatScene(), parts = placeParts('10/35/-9/-16/0>9/0/1/1/69>A1');
  if (!parts.ok) throw Error('Give a body');
  scene.space(universeFrame());
  const made = Array.from({ length: 6 }, (_, face) => {
    const pointsM = Array.from({ length: SIDE ** 2 }, (__, n) => scale(direction(face, 2 * (n % SIDE) / GROUND_SIDE - 1, 2 * Math.floor(n / SIDE) / GROUND_SIDE - 1), R + (face ? 0 : highM(n))) as Vec3), tile = { face, level: 0, i: 0, j: 0 };
    const grid = { pointsM, names: ['dust'], shares: new Float32Array(pointsM.length).fill(1), radiusM: R, tile };
    scene.triangle(0, pointsM[0]!, pointsM[1]!, pointsM[SIDE]!, 0);
    return { level: 'ground', address: placeKey({ ...parts.value, ground: tile }), ends: [scene.patches.count], page: { ...grid, rows: soilRows(grid as never, new Float32Array(4 * pointsM.length)) } };
  });
  gatherSoil({ made, faults: [], bytes: 0 } as never, scene);
  const asked = places.flatMap(({ s, t, sun }) => [...wayAt(s, t), s * CELLS, ...sun, t * CELLS]);
  const used = (rows: { words: Uint32Array; count: number; stride: number }) => rows.words.slice(0, rows.count * rows.stride), none = new Uint32Array(16), total = asked.length / 8;
  const out = drawNative(reachableShader([vertex, `const BORDER = ${BORDER}i;\nconst ACROSS = ${ACROSS}i;`, reliefCover(), pageEntry(true), inBasis, sky.slice(sky.indexOf('var<private> placeLevel'), sky.indexOf('const SKY_KNOWN')), `
@group(0) @binding(3) var<storage, read> asked: array<vec4f>;
@group(0) @binding(11) var<storage, read_write> out: array<vec4f>;
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let a = asked[2u * id.x];
  let b = asked[2u * id.x + 1u];
  placeLevel = 0u;
  pagePlace.met = true;
  pagePlace.uv = vec2f(a.w, b.w);
  standOver(0u, a.xyz, 0.0);
  let square = min(vec2u(pagePlace.uv * f32(SOIL_SIDE) / RELIEF_CELLS), vec2u(u32(SOIL_SIDE) - 1u));
  let within = pagePlace.uv * f32(SOIL_SIDE) / RELIEF_CELLS - vec2f(square);
  let facet = pages[0u].facets[2u * (square.y * u32(SOIL_SIDE) + square.x) + u32(within.x + within.y > 1.0)];
  out[id.x] = vec4f(facetSun(0u, inBasis(pagePlace.basis, b.xyz)), dot(facet.normal, b.xyz), 0.0, 0.0);
}`].join('\n')), [new Float32Array(24), used(scene.patches), none, Float32Array.from(asked), none, none, none, none, used(scene.soil), new Float32Array(64), new Uint32Array(16384), new Float32Array(4 * total)], [total, 1], 2);
  return places.map((_, n) => ({ lit: out[4 * n]! > .5, facing: out[4 * n + 1]! }));
}

// source: of the two folds of four corners on a ball one bulges and one sinks, and the facets fold each square the same way, so some squares are shallow valleys that lie in their own shade under the lowest sun
it.runIf(able).each([[.05, .02], [.2, 0], [.35, 0], [.6, 0]])('lets the sun %s up reach the places of a smooth ball that is drawn by its coarsest facets, all but a share of %s', (sine, most) => {
  const places: Place[] = [];
  for (let y = 0; y < EACH; y++) for (let x = 0; x < EACH; x++) for (let k = 0; k < 8; k++) {
    const s = (x + .5) / EACH, t = (y + .5) / EACH, up = wayAt(s, t), east = unit(cross([0, 0, 1], up)), angle = Math.PI * k / 4;
    places.push({ s, t, sun: sunTo(up, add(scale(east, Math.cos(angle)), scale(cross(up, east), Math.sin(angle))), sine) });
  }
  // source: ground/sky.wgsl groundSky, a facet that is turned from the sun is dark before any hill is looked for
  const facing = sunOnFacets(() => 0, places).filter(place => place.facing > .02);
  expect(facing.length).toBeGreaterThan(places.length / 4);
  expect(facing.filter(place => !place.lit).length / facing.length).toBeLessThanOrEqual(most);
});

it.runIf(able)('finds the shade behind a mountain that the facets themselves show, and light on the same ground from the other side', () => {
  // the mountain stands on the middle corner, half a radius high; seen from 33 degrees away its top is 17 degrees up
  const middle = (SIDE ** 2 - 1) / 2, sides = [[1, 0], [-1, 0], [0, 1], [0, -1]] as const, off = Math.tan(33 * Math.PI / 180) / 2;
  const places = [-1, 1].flatMap(way => sides.map(([a, b]) => {
    const s = .5 + a * off, t = .5 + b * off, up = wayAt(s, t), away = unit(sub(up, scale(wayAt(.5, .5), 1 / dot(up, wayAt(.5, .5)))));
    return { s, t, sun: sunTo(up, unit(sub(away, scale(up, dot(away, up)))).map(x => way * x) as Vec3, .1) };
  }));
  const seen = sunOnFacets(corner => corner === middle ? .5 * R : 0, places);
  expect(seen.map(place => place.lit)).toEqual([false, false, false, false, true, true, true, true]);
  for (const place of seen.slice(0, 4)) expect(place.facing).toBeGreaterThan(0);
});
