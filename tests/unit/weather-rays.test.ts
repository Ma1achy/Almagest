import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import picture from '../../src/kinds/weather/march/picture.wgsl?raw';
import { nextTiles, RAYS, restOf } from '../../src/kinds/weather/layer';

const take = (name: string) => { const i = picture.indexOf(`fn ${name}(`); return picture.slice(i, picture.indexOf('\n', i)); };
/** noise.rs `hash`, and the sample places of render.rs `draw` with 16 samples a pixel. */
const hash = (x: number, y: number, z: number, s: number) => { let h = (Math.imul(x, 0x8da6b343) ^ Math.imul(y, 0xd8163841) ^ Math.imul(z, 0xcb1ab31f) ^ Math.imul(s, 0x9e3779b9)) >>> 0; h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d) >>> 0; h ^= h >>> 12; h = Math.imul(h, 0x297a2d39) >>> 0; return (h ^ h >>> 15) >>> 0; };
const old = (x: number, y: number, q: number) => { const h = hash(x, y, q, 9); return [(q % 4 + (h & 0xffff) / 65536) / 4, (Math.floor(q / 4) + (h >>> 16) / 65536) / 4]; };
it('spreads the rays of a pixel as the old program did', () => {
  expect(RAYS).toBe(16); const out = new Float32Array(3 * 16);
  // The interpreter loses the top bit of whole numbers, so the hashes of this pixel are handed in.
  new WgslExec(new WgslParser().parse(`@group(0) @binding(0) var<storage, read> low: array<f32>; @group(0) @binding(1) var<storage, read_write> out: array<f32>;
${take('turn')}
${take('spot').replace('let h = hash(x, y, i32(nth), 9u);', '').replace('f32(h & 0xffffu)', 'low[2u * nth]').replace('f32(h >> 16u)', 'low[2u * nth + 1u]')}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { let n0 = turn(id.x); let p0 = spot(37, 91, n0); out[3u * id.x] = p0.x; out[3u * id.x + 1u] = p0.y; out[3u * id.x + 2u] = f32(n0); }`)).dispatchWorkgroups('main', [16, 1, 1], { 0: { 0: new Float32Array(Array.from({ length: 16 }, (_, q) => [hash(37, 91, q, 9) & 0xffff, hash(37, 91, q, 9) >>> 16]).flat()), 1: out } });
  expect(take('spot')).toContain('hash(x, y, i32(nth), 9u)'); const seen = new Set<number>();
  for (let k = 0; k < 16; k++) { const q = out[3 * k + 2]!, [x, y] = old(37, 91, q); seen.add(q); expect(out[3 * k]).toBeCloseTo(x!, 5); expect(out[3 * k + 1]).toBeCloseTo(y!, 5); }
  expect(seen.size).toBe(16);
  // The first four already stand in four quarters.
  expect(new Set([0, 1, 2, 3].map(k => 2 * Math.floor(out[3 * k + 1]! * 2) + Math.floor(out[3 * k]! * 2))).size).toBe(4);
});
it('gives the tiles their time beside a picture that takes longer than they may', () => {
  const run = (frame: (tiles: number, i: number) => number, frames: number) => { let tiles = 1, rest = 1e3; const all: number[] = []; for (let i = 0; i < frames; i++) { const ms = frame(tiles, i); rest = restOf(rest, tiles, ms); tiles = nextTiles(tiles, ms - rest); all.push(tiles); } return all; };
  // 20 ms of other work and tiles of 1 ms: some twelve a frame, and it stays so.
  const quick = run(n => 20 + n, 400).slice(40); expect(Math.min(...quick)).toBeGreaterThan(6); expect(Math.max(...quick)).toBeLessThan(20);
  // Tiles of 20 ms: never more than two.
  expect(Math.max(...run(n => 20 + 20 * n, 200))).toBeLessThanOrEqual(2);
  // The other work grows from 5 to 40 ms: the tiles go down to one, and come back.
  const grown = run((n, i) => (i < 60 ? 5 : 40) + n, 300); expect(Math.min(...grown.slice(60, 100))).toBe(1); expect(Math.min(...grown.slice(200))).toBeGreaterThan(6); expect(Math.max(...grown)).toBeLessThan(20);
});
