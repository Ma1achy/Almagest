import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import harmonic from '../../../../../src/engine/render/clear/harmonic.wgsl?raw';
import ripples from '../../../../../src/engine/render/waters/surface/ripples.wgsl?raw';
import waves from '../../../../../src/engine/render/waters/surface/waves.wgsl?raw';
import { RIPPLE_BANDS, rippleTiles } from '../../../../../src/makers/land/sea/ripples';

const { rows, bands } = rippleTiles(9.81, 0n);
const head = `const RIPPLE_BANDS = ${RIPPLE_BANDS}u;
@group(0) @binding(0) var<storage, read> tiles: array<vec4f>;
@group(0) @binding(1) var<storage, read> spots: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> answer: array<vec4f>;
fn sea_row(row: u32) -> vec4f { return tiles[row]; }
fn foam_hash(x: i32, y: i32, z: i32, s: u32) -> u32 { var h = u32(x) * 374761393u + u32(y) * 668265263u + u32(z) * 2246822519u + s * 3266489917u; h = (h ^ (h >> 15u)) * 2246822519u; h = (h ^ (h >> 13u)) * 3266489917u; return h ^ (h >> 16u); }
`;
function read(spots: readonly (readonly [number, number, number, number])[]) {
  const code = `${head}${harmonic}\n${waves}\n${ripples}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  let p = spots[id.x]; let r = ripple_sum(77u, 0.4, p.xy, vec3f(1.0), WaterFoot(vec2f(p.w, 0.0), p.z), 0.0, 0.0);
  answer[id.x] = vec4f(r.slope, r.spread, 0.0);
}`;
  const out = new Float32Array(4 * spots.length);
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', [spots.length, 1, 1], { 0: { 0: rows, 1: new Float32Array(spots.flat()), 2: out } });
  return spots.map((_, i) => ({ east: out[4 * i]!, north: out[4 * i + 1]!, spread: out[4 * i + 2]! }));
}
const all = bands.reduce((sum, band) => sum + band.slopeVariance, 0);
const place = (i: number) => [((i * 7919) % 9973) * .037, ((i * 6101) % 9967) * .041] as const;

it.each([[.004, 0], [.05, 0], [.6, 0], [.01, .4]])('draws or spreads the whole slope of the short waves at a pixel of %d m seen %d m long', (acrossM, alongM) => {
  const seen = read(Array.from({ length: 500 }, (_, i) => [...place(i), acrossM, alongM] as const));
  const slope = seen.reduce((sum, { east, north, spread }) => sum + east ** 2 + north ** 2 + spread, 0) / seen.length;
  expect(slope / all).toBeGreaterThan(.55);
  expect(slope / all).toBeLessThan(1.45);
});

it('leaves no step where one patch of a tile gives way to the next', () => {
  const step = .0004, seen = read(Array.from({ length: 700 }, (_, i) => [i * step * 40, 3.1, .02, 0] as const)), near = read(Array.from({ length: 700 }, (_, i) => [i * step * 40 + step, 3.1, .02, 0] as const));
  const jump = Math.max(...seen.map((a, i) => Math.hypot(a.east - near[i]!.east, a.north - near[i]!.north)));
  expect(jump).toBeLessThan(.12 * Math.sqrt(all));
});
