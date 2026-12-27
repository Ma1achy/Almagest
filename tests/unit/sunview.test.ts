import { describe, expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import sunviewWgsl from '../../src/engine/body/shaders/sunview.wgsl?raw';
import makeWgsl from '../../src/engine/body/shaders/sunview-make.wgsl?raw';
import { SHEET_FLOATS, SUN_CELLS, SUN_SHEETS, WIDER, laySheets, stale, withVeil } from '../../src/engine/body/sunview';
import { groundOpen } from '../../src/engine/body/ground-shadow';
import type { V3 } from '../../src/core/sunlight';

const unit = (v: V3): V3 => { const l = Math.hypot(...v); return [v[0] / l, v[1] / l, v[2] / l]; }, dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], add = (a: V3, b: V3, t = 1): V3 => [a[0] + b[0] * t, a[1] + b[1] * t, a[2] + b[2] * t];
const R = 3390, eye: V3 = [R + .5, 0, 0], way = unit([.12, 1, .1]), look: V3 = [0, .6, .8];

describe('views from the suns', () => {
  it('lie square to the light, mostly ahead of the eye, and hold still while it drifts', () => {
    const s = laySheets(way, [0, 0, 1], eye, look, R); expect(s).toHaveLength(SUN_SHEETS);
    s.forEach((x, i) => { for (const a of [x.right, x.down]) { expect(Math.abs(dot(a, way))).toBeLessThan(1e-12); expect(dot(a, a)).toBeCloseTo(1, 12); } if (i) expect(x.half).toBeGreaterThan(s[i - 1]!.half * WIDER / 2); const off = add(eye, x.at, -1); expect(Math.max(Math.abs(dot(off, x.right)), Math.abs(dot(off, x.down)))).toBeLessThan(.8 * x.half); });
    const near = laySheets(way, [0, 0, 1], add(eye, [0, .3, .1]), look, R); s.forEach((x, i) => { expect(stale(x, near[i]!)).toBe(false); expect(near[i]!.half).toBe(x.half); });
    expect(stale(s[0], laySheets(way, [0, 0, 1], add(eye, [0, 0, 5]), look, R)[0]!)).toBe(true); expect(stale(s[0], laySheets(unit([.16, 1, .1]), [0, 0, 1], eye, look, R)[0]!)).toBe(true); expect(stale(undefined, s[0]!)).toBe(true);
  });

  it('answer for every height on a line with one number, and let a veil through by its depth', () => {
    const m = 5, sheet = laySheets(way, [0, 0, 1], eye, look, R)[0]!, head = new Float32Array(6 * SHEET_FLOATS), n = SUN_CELLS; head.set([...sheet.way, sheet.half, ...sheet.right, 1, ...sheet.down, 0, ...sheet.at, 0]);
    // Everywhere the ground reaches to 2 km towards the sun; from 8 to 6 km lies a veil of depth 3.
    const places = [3, 1, 7, 9, 7].map((w, i) => ({ w, body: i === 4 ? 2 : 1 })), asked = new Float32Array(4 * m), got = new Float32Array(4 * m); places.forEach((p, i) => asked.set([...add(sheet.at, sheet.way, p.w), p.body], 4 * i));
    const text = sunviewWgsl.replace(/@group\(0\) @binding\(26\) var<uniform>/, '@group(0) @binding(0) var<storage, read>').replace('@group(0) @binding(27) var sun_sheet_view: texture_2d_array<f32>;', '').replace(/textureLoad\(sun_sheet_view, .*, layer, 0\)/, 'vec4f(2.0, 3.0, 8.0, 6.0)');
    new WgslExec(new WgslParser().parse(`${text}\n@group(0) @binding(1) var<storage, read> asked: array<vec4f>; @group(0) @binding(2) var<storage, read_write> got: array<vec4f>;
      @compute @workgroup_size(1) fn main() { for (var i = 0u; i < ${m}u; i++) { let o = sun_open(u32(asked[i].w), 0u, asked[i].xyz, false); got[i] = vec4f(o.ground, o.veil, 0.0, 0.0); } }`)).dispatchWorkgroups('main', 1, { 0: [head, asked, got] });
    const want = [[1, Math.exp(-3)], [0, Math.exp(-3)], [1, Math.exp(-1.5)], [1, 1], [1, 1]]; want.forEach((w, i) => { expect(got[4 * i]!).toBeCloseTo(w[0]!, 4); expect(got[4 * i + 1]!).toBeCloseTo(w[1]!, 2); }); void n;
  });

  it('is tested against a walk that finds a wall, and takes a world\'s own veil', () => {
    const wall = (d: V3) => { const y = Math.asin(d[1]) * R; return y > 5 && y < 5.4 ? 1 : 0; }, low = unit([.1, 1, 0]);
    expect(groundOpen([R + .1, 0, 0], low, R, 1, wall)).toBe(0); expect(groundOpen([R + .8, 0, 0], low, R, 1, wall)).toBe(1); expect(groundOpen([R + .1, 6, 0], low, R, 1, wall)).toBe(1);
    const put = withVeil(makeWgsl, 'fn veil_on(body: u32, o: vec3f, way: vec3f, w0: f32, w1: f32) -> vec3f { return vec3f(1.0, w0, w1); }'); expect(put).toContain('return vec3f(1.0, w0, w1)'); expect(put.match(/fn veil_on/g)).toHaveLength(1); expect(() => withVeil('', 'x')).toThrow();
  });
});
