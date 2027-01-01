import { expect, it } from 'vitest';
import { cross, dot, type Vector3 } from '../../../../../src/core/math/vec';
import { HALF_M, shadeWords, sunSquares, TEXELS } from '../../../../../src/engine/render/things/shade';
import sample from '../../../../../src/engine/render/things/shade/sample.wgsl?raw';
import { able, runNative } from '../../../helpers/native';

const text = sample.replace(/mat4x4f/g, 'array<vec4f, 4>').replace('shadeView.square[square].clip * vec4f(fromEyeM, 1.0)', 'byColumns(shadeView.square[square].clip, vec4f(fromEyeM, 1.0))')
  .replace('textureSampleCompareLevel(shadeDepth, shadeNear, ', 'shareNear(').replace(/textureLoad\(shadeDepth,[^;]*, i, 0\)/, '0.0').replace(/textureDimensions\(shadeDepth\)/g, `vec2u(${TEXELS}u)`) + `
@group(0) @binding(0) var<storage, read> shadeView: ShadeView;
@group(0) @binding(1) var<storage, read> depths: array<f32>;
@group(0) @binding(2) var<storage, read> places: array<vec4f>;
@group(0) @binding(3) var<storage, read_write> open: array<f32>;
fn cellAt(x: u32, y: u32, i: u32) -> f32 { return depths[(i * ${TEXELS}u + y) * ${TEXELS}u + x]; }
fn shareNear(uv: vec2f, i: u32, depth: f32) -> f32 {
  let g = uv * ${TEXELS}.0 - 0.5;
  let f = fract(g);
  let x = u32(g.x); let y = u32(g.y);
  return mix(mix(step(cellAt(x, y, i), depth), step(cellAt(x + 1u, y, i), depth), f.x), mix(step(cellAt(x, y + 1u, i), depth), step(cellAt(x + 1u, y + 1u, i), depth), f.x), f.y);
}
fn byColumns(m: array<vec4f, 4>, v: vec4f) -> vec4f { return m[0] * v.x + m[1] * v.y + m[2] * v.z + m[3] * v.w; }
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { let p = places[id.x]; open[id.x] = shadeShare(0u, p.xyz, vec3f(0.0, 0.0, 1.0), 0u, p.w > 0.0); }`;

const lot = (i: number, k: number) => { const x = Math.sin(i * 127.1 + k * 311.7) * 43758.5453; return x - Math.floor(x); };
const sunAt = (deg: number): Vector3 => { const h = deg * Math.PI / 180; return [Math.cos(3.5) * Math.cos(h), Math.sin(3.5) * Math.cos(h), Math.sin(h)]; };
const DOWN_M = -3;
type Corners = readonly [Vector3, Vector3, Vector3];

function strewn(fromM: number, toM: number, halfM: number, perM2: number, tallM: number, wideM: number): Corners[] {
  return Array.from({ length: Math.round((toM - fromM) * 2 * halfM * perM2) }, (_, i) => {
    const x = fromM + (toM - fromM) * lot(i, 1), y = halfM * (2 * lot(i, 2) - 1), turn = 2 * Math.PI * lot(i, 3), c = Math.cos(turn) * wideM / 2, s = Math.sin(turn) * wideM / 2, high = tallM * (.5 + lot(i, 4));
    return [[x - c, y - s, DOWN_M], [x + c, y + s, DOWN_M], [x + .3 * high * lot(i, 5), y + .3 * high * lot(i, 6), DOWN_M + high]];
  });
}
function mapped(sun: Vector3, blades: readonly Corners[]): { words: Float32Array; depths: Float32Array } {
  const words = shadeWords(sunSquares([0, 0, 0], sun), 0, [0, 0, 0]), depths = new Float32Array(TEXELS * TEXELS * HALF_M.length);
  [0, 1].forEach(i => blades.forEach(corners => {
    const at = 20 + 28 * i, [a, b, c] = corners.map(p => { const [x, y, depth] = [0, 1, 2].map(row => dot(p, [words[at + row]!, words[at + 4 + row]!, words[at + 8 + row]!]) + words[at + 12 + row]!) as [number, number, number]; return [(.5 + .5 * x) * TEXELS, (.5 - .5 * y) * TEXELS, depth]; }) as unknown as Corners;
    const across = [a[0], b[0], c[0]], down = [a[1], b[1], c[1]], twice = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    for (let y = Math.ceil(Math.min(...down) - .5); y <= Math.min(TEXELS - 1, Math.max(...down) - .5); y++) for (let x = Math.ceil(Math.min(...across) - .5); x <= Math.min(TEXELS - 1, Math.max(...across) - .5); x++) {
      const px = x + .5 - a[0], py = y + .5 - a[1], s = (px * (c[1] - a[1]) - py * (c[0] - a[0])) / twice, t = (py * (b[0] - a[0]) - px * (b[1] - a[1])) / twice, cell = (i * TEXELS + y) * TEXELS + x;
      if (x >= 0 && y >= 0 && s >= 0 && t >= 0 && s + t <= 1) depths[cell] = Math.max(depths[cell]!, a[2] + s * (b[2] - a[2]) + t * (c[2] - a[2]));
    }
  }));
  return { words, depths };
}
function told({ words, depths }: ReturnType<typeof mapped>, places: readonly (readonly [number, number])[], [first, end]: readonly [number, number] = [0, HALF_M.length]): Float32Array {
  const view = words.slice(), rows = Float32Array.from(places.flatMap(([x, y]) => [x, y, DOWN_M, 1]));
  new Uint32Array(view.buffer).set([first, end], 9);
  return runNative(text, [view, depths, rows, new Float32Array(places.length)], places.length);
}
const mean = (open: Float32Array) => open.reduce((sum, x) => sum + 1 - x, 0) / open.length;
function hidden(sun: Vector3, blades: readonly Corners[], places: readonly (readonly [number, number])[]): number {
  const reachM = .6 + 1.5 * Math.max(...blades.slice(0, 500).map(b => b[2][2] - DOWN_M)) * Math.hypot(sun[0], sun[1]) / sun[2];
  return places.filter(([x, y]) => blades.some(([a, b, c]) => {
    if (Math.abs(a[0] - x) > reachM || Math.abs(a[1] - y) > reachM) return false;
    const e: Vector3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], g: Vector3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], from: Vector3 = [x - a[0], y - a[1], DOWN_M - a[2]], p = cross(sun, g), by = 1 / dot(e, p), u = dot(from, p) * by, q = cross(from, e), v = dot(sun, q) * by;
    return u >= 0 && v >= 0 && u + v <= 1 && dot(g, q) * by > 0;
  })).length / places.length;
}

it.runIf(able)('lets tall grass and low clover throw the same shade in fine cells and in coarse ones, as much as rays tell', () => {
  for (const [perM2, tallM, wideM] of [[150, .9, .006], [90, .12, .03]] as const) for (const deg of [12, 32, 60]) {
    const sun = sunAt(deg), blades = strewn(-7, 7, 7, perM2, tallM, wideM), map = mapped(sun, blades), places = Array.from({ length: 30_000 }, (_, i) => [5 * (lot(i, 7) * 2 - 1) - 1.5 * Number(deg < 20), 5 * (lot(i, 8) * 2 - 1)] as const);
    const [fine, coarse] = [0, 1].map(square => mean(told(map, places, [square, square + 1]))) as [number, number], rays = hidden(sun, blades, places.slice(0, 1500));
    expect(Math.abs(coarse / fine - 1), `${tallM} m, ${deg} degrees: ${fine} and ${coarse}`).toBeLessThan(.05);
    expect(Math.abs(fine / rays - 1), `${tallM} m, ${deg} degrees: ${fine} and ${rays} by rays`).toBeLessThan(.08);
  }
});

it.runIf(able)('leaves bare ground lit and passes from one square into the next with no step', () => {
  const bare = { words: shadeWords(sunSquares([0, 0, 0], sunAt(12)), 0, [0, 0, 0]), depths: new Float32Array(TEXELS * TEXELS * HALF_M.length) };
  const line = Array.from({ length: 4000 }, (_, i) => [.2 + .2 * i, .05 * i] as const);
  expect(Math.min(...told(bare, line))).toBe(1);
  const layers = { words: bare.words, depths: bare.depths.map((_, i) => Number(Math.floor(i / TEXELS ** 2) === 1)) }, open = told(layers, Array.from({ length: 8000 }, (_, i) => [.5 * 2000 ** (i / 7999), 0] as const));
  expect(Math.min(...open)).toBeLessThan(1e-6);
  expect(Math.max(...open.slice(1).map((x, i) => Math.abs(x - open[i]!)))).toBeLessThan(.02);
});
