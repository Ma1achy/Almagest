// Views from lamps (src/engine/light/lamp-view.ts) and the lamps of the camera. lamp_share is run by the wgsl_reflect interpreter beside a wall drawn here; the two calls it cannot do are put in by hand. No graphics chip has run it.
import { describe, expect, it } from 'vitest';
import { WgslExec, WgslParser } from 'wgsl_reflect/wgsl_reflect.module.js';
import struct from '../../../src/engine/light/view-struct.wgsl?raw';
import view from '../../../src/engine/light/view.wgsl?raw';
import lampView from '../../../src/engine/light/lamp-view.wgsl?raw';
import { beam, candelaOf, carriedLamps, colourOf, flashFires, lampReachM } from '../../../src/engine/light/carried-lamps';
import { FLASH } from '../../../src/engine/light/flash';
import { FACE, LAMP_VIEW_BYTES, inLamp, lampWords, lookAxes, slotsOf, type LampView } from '../../../src/engine/light/lamp-view';
import { lampRows, lampsOf, viewed } from '../../../src/engine/surface/lamps';
import { lineIn } from '../../../src/core/lamp-line';
import type { Lamp } from '../../../src/core/lamp';
import type { V3 } from '../../../src/core/matter-types';

/** Shares of a lamp at the points; a wall fills the plane x = `wall` for z over 0. The lamp's picture is that wall itself, looked at through its texel. */
function shares(v: LampView, points: V3[], wall: number, wide: number, call = 'lamp_share(0u, points[id.x].xyz, vec3f(0.0, 1.0, 0.0), WIDE)'): number[] {
  const out = new Float32Array(points.length), spread = view.slice(view.indexOf('fn sun_spread'), view.indexOf('\n', view.indexOf('fn sun_spread')));
  const code = lampView.replace(/textureLoad\(sun_depth, vec2i\((.*) \* SUN_TEXELS\), s\.layer, 0\)/, 'at_wall($1)').replace(/textureSampleCompareLevel\(sun_depth, sun_near, (.*), s\.layer, s\.depth\)/g, 'compare($1, s.depth)');
  expect(code).not.toMatch(/sun_depth|sun_near/);
  new WgslExec(new WgslParser().parse(`${struct}
@group(0) @binding(0) var<storage, read> words: array<vec4f>;
@group(0) @binding(1) var<storage, read> points: array<vec4f>;
@group(0) @binding(2) var<storage, read_write> out: array<f32>;
var<private> sun_view: SunView;
const SUN_TEXELS = 1024.0;
const WIDE = ${wide.toFixed(4)};
${spread}
fn at_wall(uv: vec2f) -> f32 {
  let v = sun_view.lamps[0]; var l = vec3f(0.0); var along = vec3f(0.0);
  if (v.tan_half > 0.0) { let t = (uv * 2.0 - 1.0) * v.tan_half; l = vec3f(t, 1.0); }
  else {
    let q = uv * 1024.0 / 341.0; let c = floor(q); let t = fract(q) * 2.0 - 1.0; let f = u32(c.x + 3.0 * c.y); let s = select(1.0, -1.0, (f & 1u) == 1u);
    if (f < 2u) { l = vec3f(s, t.x, t.y); } else if (f < 4u) { l = vec3f(t.y, s, t.x); } else { l = vec3f(t.x, t.y, s); }
  }
  let w = v.x * l.x + v.y * l.y + v.z * l.z;
  let k = (${wall.toFixed(4)} - v.at.x) / w.x;
  return select(0.0, v.near / k, k > v.near && v.at.z + k * w.z > 0.0);
}
fn compare(uv: vec2f, depth: f32) -> f32 {
  let t = uv * SUN_TEXELS - 0.5; let o = floor(t); let f = t - o; var s = 0.0;
  for (var i = 0u; i < 4u; i++) { let c = vec2f(f32(i & 1u), f32(i >> 1u)); let w = mix(1.0 - f, f, c); s += w.x * w.y * select(0.0, 1.0, depth >= at_wall((o + c + 0.5) / SUN_TEXELS)); }
  return s;
}
${code}
@compute @workgroup_size(1) fn main(@builtin(global_invocation_id) id: vec3u) {
  sun_view.lamps[0] = LampView(words[0].xyz, words[0].w, words[1].xyz, words[1].w, words[2].xyz, words[2].w, words[3].xyz, words[3].w);
  sun_view.most = vec4f(0.0, 0.0, 0.0, 1.0);
  out[id.x] = ${call};
}`)).dispatchWorkgroups('main', [points.length, 1, 1], { 0: { 0: lampWords([v]), 1: new Float32Array(points.flatMap(p => [...p, 0])), 2: out } });
  return [...out];
}
const lamp = (tan: number): LampView => ({ key: 'a', at: [0, 1, 1], ...lookAxes([1, 0, 0]), tan, near: 0.05 });

describe('the view of a lamp', () => {
  // The lamp is 1 m over the wall's foot line z = 0 and 5 m before it: behind it on y = 0 all that is under the line from the lamp over the edge at z = 0 sees the lamp, the rest does not.
  const points: V3[] = [[3, 0, 0.5], [10, 0, 1], [10, 0, -3], [10, 0, -1.3], [10, 0, -0.7]];
  for (const [name, tan] of [['one that points', 1.5], ['one that shines all round', 0]] as const) it(`${name}: shades what stands behind the wall and nothing before it`, () => {
    const s = shares(lamp(tan), points, 5, 0.001);
    expect(s[0]).toBeGreaterThan(0.98); expect(s[1]).toBeLessThan(0.02); expect(s[2]).toBeGreaterThan(0.98); expect(s[3]).toBeGreaterThan(0.95); expect(s[4]).toBeLessThan(0.05);
    const air = shares(lamp(tan), points, 5, 0.001, 'lamp_share_air(0u, points[id.x].xyz)'); expect(air[0]).toBe(1); expect(air[1]).toBe(0); expect(air[2]).toBe(1);
  });
  it('makes the edge of a shadow as soft as the lamp is wide', () => {
    const line: V3[] = Array.from({ length: 61 }, (_, i) => [10, 0, -2 + i / 30]), wide = (w: number) => shares(lamp(1.5), line, 5, w).filter(x => x > 0.03 && x < 0.97).length / 30;
    // Similar triangles: half the way behind the wall, so as wide as the lamp.
    expect(wide(0.001)).toBeLessThan(0.15); expect(wide(0.25)).toBeGreaterThan(0.25); expect(wide(0.25)).toBeLessThan(0.75);
  });
  it('lies in its own layer, with six faces that fit', () => { const f = lampWords([lamp(0), lamp(1)]); expect(f.byteLength).toBe(LAMP_VIEW_BYTES); expect(f[11]).toBe(3); expect(f[27]).toBe(4); expect(3 * FACE).toBeLessThanOrEqual(1024); });
  it('takes in what may stand in its light', () => { const v = lamp(0.3); expect(inLamp(v, [10, 1, 1], 1)).toBe(true); expect(inLamp(v, [-10, 1, 1], 1)).toBe(false); expect(inLamp(v, [10, 8, 1], 1)).toBe(false); expect(inLamp(v, [10, 8, 1], 6)).toBe(true); expect(inLamp(v, [90, 1, 1], 1)).toBe(false); expect(inLamp(lamp(0), [-10, 1, 1], 1)).toBe(true); });
  it('keeps its slot from picture to picture', () => { const v = (key: string) => ({ ...lamp(1), key }); expect(slotsOf([v('b'), v('a')], ['a', 'b'])).toEqual([1, 0]); expect(slotsOf([v('c'), v('a')], ['a', 'b'])).toEqual([1, 0]); expect(slotsOf([v('b')], ['a', 'b'])).toEqual([0]); });
});

const seen = (lamps: Lamp[], at: V3) => ({ entry: { key: 'thing', kind: { lamps: () => lamps }, item: { data: 0 } }, at, axes: [[1, 0, 0], [0, 1, 0], [0, 0, 1]] }) as never;
describe('the list of lamps', () => {
  it('gives a view to those that say so, first in the list, and to no other', () => {
    const one = (x: number, casts?: true): Lamp => ({ p: [x, 0, 0], r: 0.02, i: [1, 1, 1], ...casts && { casts } }), all = lampsOf([seen([one(0), one(30, true)], [2, 0, 0])]);
    expect(viewed(lampsOf([seen([one(0)], [2, 0, 0])]), []).views).toHaveLength(0);
    const { list, views } = viewed(all, []); expect(views).toHaveLength(1); expect(list[0]!.at[0]).toBeCloseTo(32, 6); expect(list).toHaveLength(2);
  });
  it('stands a group where its strongest is, not at the mean', () => { const [g] = lampsOf([seen([{ p: [0, 0, 0], r: 0.1, i: [9, 9, 9] }, { p: [1, 0, 0], r: 0.1, i: [1, 1, 1] }], [64, 0.5, 0.5])]); expect(g!.at[0]).toBe(64); expect(g!.i[0]).toBe(10); });
});

describe('a lamp of one wavelength', () => {
  const eye = { channels: [[[.61, .5], [.65, .5]], [[.55, 1]], [[.44, .3], [.465, .4], [.49, .3]]] as [number, number][][], z: 0 }, near = { channels: [[[.75, .2], [.85, .6], [.95, .2]], [[.85, 1]], [[1.6, 1]]] as [number, number][][], z: 0, widths: [null, .1, null] };
  it('gives nothing to an eye, and all of its watts to a channel that holds it', () => {
    expect([0, 1, 2].map(c => lineIn(eye, c, .85))).toEqual([0, 0, 0]); expect(lineIn(near, 2, .85)).toBe(0); expect(lineIn(near, 1, .85)).toBeCloseTo(1 / .085, 6);
    // Over all of a channel's wavelengths the shares add up to one.
    let sum = 0; for (let um = .6; um < 1.1; um += .001) sum += lineIn(near, 0, um) * .001; expect(sum).toBeCloseTo(1, 1);
  });
  it('is as strong beside the Sun as its watts are', () => {
    const rows = (l: Parameters<typeof carriedLamps>[0]) => { const f = new Float32Array(65536); lampRows(f, carriedLamps(l, null, ''), near); return f; }, infra = rows({ watts: .5, um: .85, degrees: 40 }), white = rows({ lumens: 50, degrees: 40, kelvin: 5772 });
    const at = infra.findIndex((v, i) => i > 3 && v !== 0), [a, b] = [infra[at + 5]!, white[at + 5]!]; expect(a).toBeGreaterThan(0);
    // 50 lumens of sunlight are half a watt of the eye's 97.8 lm/W light, of which 0.96 / 1361 W a nanometre lie at 850 nm; the lamp has all of its half watt in a channel 85 nm wide.
    expect(a / b).toBeGreaterThan(.5 / 85 / (50 / 97.8 * .96 / 1361) * .85); expect(a / b).toBeLessThan(.5 / 85 / (50 / 97.8 * .96 / 1361) * 1.15);
    expect(rows({ watts: .5, um: .85, degrees: 40 })[at + 6]).toBe(0);
  });
});

describe('the lamps of the camera', () => {
  it('send the lumens they are told', () => {
    const hot = 15 * Math.PI / 180, edge = 1.9 * hot + 0.09, cd = candelaOf(1000, hot, edge); let sum = 0; for (let i = 0; i < 4000; i++) { const a = (i + 0.5) / 4000 * edge; sum += cd * beam(a, hot, edge) * 2 * Math.PI * Math.sin(a) * edge / 4000; } expect(sum).toBeCloseTo(1000, 0);
    // A good hand lamp: some thousand candela.
    expect(cd).toBeGreaterThan(2000); expect(cd).toBeLessThan(8000);
  });
  it('are as white as they are hot', () => { const bulb = colourOf(1000, 2900), led = colourOf(1000, 5000), sun = colourOf(1000, 5772); expect(bulb[0] / bulb[2]).toBeGreaterThan(2.5); expect(led[0] / led[2]).toBeLessThan(1.3); expect(sun[0]).toBeCloseTo(sun[2], 9); for (const c of [bulb, led, sun]) expect(0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]).toBeCloseTo(1000 * 19.6 / 1.331e5, 6); });
  it('have a flash of guide number 12: at 2 m and f/6 as much light as a grey card wants at ISO 100', () => {
    // Light times time that a card of 18 % wants, lux seconds: N^2 C / ISO, with C = 250 (ISO 2720).
    const lux = FLASH.candelaS / 2 ** 2; expect(lux / (6 ** 2 * 250 / 100)).toBeGreaterThan(0.5); expect(lux / (6 ** 2 * 250 / 100)).toBeLessThan(1);
    const [short] = carriedLamps(undefined, 1 / 60, ''), [slow] = carriedLamps(undefined, 1, ''); expect(short!.w / slow!.w).toBeCloseTo(60, 6);
  });
  it('fires by its setting', () => { expect(flashFires(undefined, 0)).toBe(false); expect(flashFires('auto', 1e5)).toBe(false); expect(flashFires('auto', 5)).toBe(true); expect(flashFires('auto', null)).toBe(false); expect(flashFires('on', 1e5)).toBe(true); expect(flashFires('slow', null)).toBe(true); });
  it('reaches tens of metres and lights no mountain', () => { const t = { lumens: 1000, degrees: 30, kelvin: 5000 }; expect(lampReachM('torch', t, 1)).toBeGreaterThan(50); expect(lampReachM('torch', t, 1)).toBeLessThan(600); expect(lampReachM('torch', t, 1e5)).toBeLessThan(2); });
  it('go with the camera, a little beside the eye, each with a view', () => { const [t, f] = carriedLamps({ lumens: 1000, degrees: 30, kelvin: 5000 }, 1 / 60, 'here'); expect(t!.at[0]).toBeGreaterThan(0.1); expect(f!.at[1]).toBeGreaterThan(0.02); expect(viewed([t!, f!], []).views.map(v => Math.sign(v.z[2]))).toEqual([-1, -1]); expect(t!.view!().key).toContain('here'); });
});
