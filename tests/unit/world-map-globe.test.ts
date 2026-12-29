/** A map laid on the world itself: the shader finds the same place as the ball's own ground does, and links keep the map. */
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import { arrows, flat, placeAt, placeOf, pointAt, toward } from '../../src/photometric/body/maps/flat';
import type { WorldMap } from '../../src/photometric/body/maps/record';
import { LAID_BYTES, laidRow } from '../../src/photometric/gpu/world-map';
import { decodeStateFromHash, encodeStateToHash, snapshotViewportState } from '../../src/photometric/export';
import { defaultSessionState } from '../../src/session/renderer-session';

type V3 = [number, number, number];
const shader = readFileSync('src/shaders/photometric/world-map.wgsl', 'utf8'), turn = (a: number, b: number): V3[] => [[Math.cos(a), Math.sin(a), 0], [-Math.sin(a) * Math.cos(b), Math.cos(a) * Math.cos(b), Math.sin(b)], [Math.sin(a) * Math.sin(b), -Math.cos(a) * Math.sin(b), Math.cos(b)]];
it('finds the place under a pixel', () => {
  // A star needs no frames: its axes stand in its own record, here turned some way.
  const axes = turn(.7, 1.1), middle: V3 = [900, -400, -9000], R = 5000, frame = { order: [{ id: 'sun', radiusM: R * 1e3, star: { axes: axes.flat() } }], eyeKm: [middle], width: 800, height: 500, focal: 600, view: (v: readonly number[]) => [...v] as V3 };
  const row = laidRow(frame as never, { ball: 'sun', share: .7 }, null as never, null as never, [800, 500])!; expect(row.byteLength).toBe(LAID_BYTES); expect(laidRow(frame as never, { ball: 'other', share: 1 }, null as never, null as never, [800, 500])).toBeNull();
  const body = shader.slice(shader.indexOf('let p = normalize'), shader.indexOf('let m = vec2f')).replace('discard;', 'out[g.x] = vec4f(-1.0); return;').replaceAll('pos.xy', 'pos'), kinds = shader.slice(shader.indexOf('struct Laid'), shader.indexOf('@group'));
  const code = `${kinds}\n@group(0) @binding(0) var<uniform> laid: Laid;\n@group(0) @binding(1) var<storage, read> inp: array<vec4f>;\n@group(0) @binding(2) var<storage, read_write> out: array<vec4f>;\nconst PI_M = 3.14159265;\n@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) g: vec3<u32>) { let pos = inp[g.x].xy; let km = inp[g.x].z; ${body} out[g.x] = vec4f(u, r, 1.0); }`;
  // Places of the ball as the eye sees them: pixel, and km along the ray. The last ones: the sky, and something far before it.
  const seen = Array.from({ length: 40 }, (_, i) => { const d = toward(-80 + 4 * i, i * 53 % 360 - 180), p = [0, 1, 2].map(k => middle[k]! + R * axes.reduce((a, x, j) => a + x[k]! * d[j]!, 0)) as V3; return { d, p }; });
  const inp = new Float32Array([...seen.flatMap(({ p }) => [400 - 600 * p[0] / p[2], 250 - 600 * p[1] / p[2], Math.hypot(...p), 0]), 400, 250, 0, 0, 400, 250, 100, 0]), out = new Float32Array(inp.length);
  new WgslExec(new WgslParser().parse(code)).dispatchWorkgroups('main', [seen.length + 2, 1, 1], { 0: { 0: row, 1: inp, 2: out } });
  seen.forEach(({ d }, i) => { const q = placeOf(d), [x, y] = [(q.lon + 180) / 360, (90 - q.lat) / 180]; expect(Math.abs(((out[4 * i]! - x + 1.5) % 1) - .5) * Math.cos(q.lat * Math.PI / 180), String(i)).toBeLessThan(2e-4); expect(out[4 * i + 1]!).toBeCloseTo(y, 3); });
  expect([out[160], out[164]]).toEqual([-1, -1]);
});
it('lays both poles as discs of true areas', () => {
  for (const [lat, lon] of [[90, 0], [45, 90], [2, -170], [-1, 20], [-60, 135], [-89, -30]] as const) { const [x, y] = pointAt(lat, lon, 'poles'), p = placeAt(x, y, 'poles')!; expect(p.lat).toBeCloseTo(lat, 6); if (Math.abs(lat) < 90) expect(p.lon).toBeCloseTo(lon, 6); expect(x < .5).toBe(lat >= 0); }
  expect(placeAt(.5, .02, 'poles')).toBeNull();
  const m: WorldMap = { id: 'x', name: 'X', group: 'Ground', unit: '', scale: { of: 'kinds', names: ['cap', 'rest'] }, read: d => d[2] > .5 ? 0 : 1 }, px = flat(m, 400, 200, undefined, undefined, 'poles'), dots = [...px], cap = dots.filter(v => v === px[100 * 400 + 100]).length, all = dots.filter(v => v).length;
  // The cap over 30 degrees north is a quarter of the ball.
  expect(cap / all).toBeCloseTo(.25, 2); expect(px[0]).toBe(0);
  // East is anticlockwise about the north pole and clockwise about the south pole.
  const wind = arrows({ ...m, scale: { of: 'amount', low: 0, high: 10 }, way: () => [5, 0] }, 24, .04, undefined, 'poles'); expect(wind.length).toBeGreaterThan(100);
  for (const a of wind) { const north = a.from[0] < .5, X = (a.from[0] + a.to[0]) / 2 - (north ? .25 : .75), Y = ((a.from[1] + a.to[1]) / 2 - .5) / 2; expect(Math.sign(X * (a.to[1] - a.from[1]) / 2 - Y * (a.to[0] - a.from[0]))).toBe(north ? -1 : 1); }
});
it('goes with a link, without what a stranger adds', () => {
  const s = defaultSessionState(640, 480, 'spiral'), link = (worldMap: unknown) => { const o = { ...s.obs, worldMap } as never, own = { version: 'galaxy-jepa-s0-v4', params: s.params, camera: s.camera, obs: o }; return decodeStateFromHash(encodeStateToHash({ ...snapshotViewportState(own as never, null).scene, ...own } as never))!.obs.worldMap; };
  expect(link({ id: 'height', over: ['waters', 'No <b>', 3], at: 2, more: 'x' })).toEqual({ id: 'height', over: ['waters'], at: 2 }); expect(link({ id: '../x' })).toBeUndefined(); expect(link(undefined)).toBeUndefined();
});
