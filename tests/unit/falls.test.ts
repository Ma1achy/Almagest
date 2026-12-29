/** Falling water of cloud/rivers-lakes (src/makers/ground/rivers/src/waters.rs, falls) in the march of the air (engine/body/shaders/mist.wgsl, sort 6), run by the wgsl_reflect interpreter, against the old program at the same places and moment; and the wall of rock it falls before. */
import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import mistWgsl from '../../src/engine/body/shaders/mist.wgsl?raw';
import { dropsOf, fallOf, wallAt, wallsOf, WALL_POINT, type Maker } from '../../src/makers/ground/core';
import { mistRows, mistsOf, type Mist } from '../../src/engine/surface/mist';
import { tilesOf } from '../../src/kinds/rock-wall/index';
import { exact } from './river-wgsl';

const forms = exact(mistWgsl.slice(mistWgsl.indexOf('const MIST_FALL_STEPS'), mistWgsl.indexOf('// Depth of all mist')).replace(/>> (\d+)u\) & 255u/g, (_, n: string) => `/ ${2 ** Number(n)}u) % 256u`).replace(/>> \(8u \* \(i % 4u\)\)/g, '/ 1u'));
/** The bodies of mist of a fall as its wall gives them, seen by an eye at the place's own middle along its axes. */
const listOf = (m: Maker): Mist[] => { const all = dropsOf(m); return all.map((d, nth) => ({ is: 'drop', at: d.lip, out: [1, 0, 0], half: d.half, high: d.high, flow: d.flow, speed: d.speed, pull: d.pull, lip: d.lip, nth, one: all.length === 1, noise: 150 + all.length })); };
it.each(['falls plunge', 'falls curtain', 'falls cascade', 'falls stepped'] as const)('%s falls as in the old program', m => {
  const list = listOf(m), seen = { at: [0, 0, 0], axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]], entry: { key: 'x', kind: { mist: () => list }, item: { data: null } } } as never, t = 5, rows = mistRows(mistsOf([seen]), () => 1, t), top = list[0] as Extract<Mist, { is: 'drop' }>, all = top.lip[2], n = 60;
  expect(rows[0]).toBe(list.length);
  // Places in the sheets themselves and in the spray about their feet.
  const at: number[] = []; for (let i = 0; i < n; i++) { const d = list[i % list.length] as typeof top, r = (k: number) => (i + 1) * [0.618034, 0.754878, 0.569840][k]! % 1, f = i % 3 ? r(0) * d.high : d.high * (0.8 + 0.2 * r(0)); at.push(d.lip[0] + d.speed * Math.sqrt(2 * f / d.pull) + (i % 3 ? 0.3 * (r(2) - 0.5) : 4 * (r(2) - 0.3)), d.lip[1] + 1.8 * d.half * (r(1) - 0.5), d.lip[2] - f); }
  const old = fallOf(m, at, t), out = new Float32Array(2 * n), places = new Float32Array(4 * n); for (let i = 0; i < n; i++) places.set(at.slice(3 * i, 3 * i + 3), 4 * i);
  new WgslExec(new WgslParser().parse(`struct AirData { mist: vec4f, mists: array<vec4f, 384>, store: array<u32> }
struct Haze { light: vec3f, soft: vec3f, sharp: vec3f }
@group(0) @binding(0) var<storage, read> air: AirData;
@group(0) @binding(1) var<storage, read> at: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> out: array<vec2f>;
${forms}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) { var o = vec2f(0.0); for (var i = 0u; i < ${list.length}u; i++) { let m = mist_body(i); let q = mist_own(m, at[id.x].xyz - m.at); let v = mist_drop(m, q); o.x += v.x; if (v.y > o.y) { o.y = v.y; } } out[id.x] = o; }`)).dispatchWorkgroups('main', [n, 1, 1], { 0: { 0: Float32Array.from([...rows, 0, 0, 0, 0]), 1: places, 2: out } });
  let most = 0, off = 0, wet = 0; for (let i = 0; i < n; i++) { most = Math.max(most, old[2 * i]!); off = Math.max(off, Math.abs(old[2 * i]! - out[2 * i]!)); if (old[2 * i]! > 0.05) wet++; }
  console.log(m, list.length, 'drops from', all.toFixed(1), 'm;', wet, 'of', n, 'places wet, up to', most.toFixed(2), '1/m; off by at most', off.toPrecision(2)); expect(wet).toBeGreaterThan(20); expect(off).toBeLessThan(0.02 * most);
}, 300000);
it('stands before a wall of its own', () => {
  const [w] = wallsOf('falls plunge'), p = wallAt('falls plunge', 0, 0, 0, w!.long / 20, 1.75 * w!.top / 20, 21, 21, 0.2), x = Array.from({ length: 441 }, (_, i) => p[WALL_POINT * i]!), z = Array.from({ length: 441 }, (_, i) => p[WALL_POINT * i + 2]!);
  expect(p.every(Number.isFinite)).toBe(true); expect(Math.max(...z)).toBeGreaterThan(24); expect(Math.min(...z)).toBeLessThan(0); expect(Math.max(...x) - Math.min(...x)).toBeGreaterThan(3);
  const tiles = tilesOf('falls plunge'), carry = tiles.filter(t => t.drops); expect(carry).toHaveLength(1); expect(carry[0]!.drops).toHaveLength(1); expect(tilesOf('falls cascade').filter(t => t.drops)[0]!.drops).toHaveLength(9); console.log(tiles.length, 'tiles of', tiles[0]!.sideM.toFixed(1), 'm');
}, 120000);
